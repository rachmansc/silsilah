import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { isDatabaseConfigured } from '../db/index.js';
import { ensureSchemaReady } from '../db/ensureSchema.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import {
  AppError,
  addArisanMember,
  archiveArisanGroup,
  archiveFamilyTree,
  assignArisanWinner,
  bulkImportMembers,
  createArisanGroup,
  createArisanPeriod,
  createCashTransaction,
  createFamilyTree,
  createMember,
  createRelationship,
  createStory,
  deleteRelationship,
  deleteStory,
  getArisanGroupDetail,
  getOrCreateUser,
  getPublicSharedTree,
  getTreeDetail,
  importLocalSnapshot,
  inviteTreeCollaborator,
  listArisanGroups,
  listRecentActivity,
  listUserTrees,
  recordArisanPayment,
  reverseArisanPayment,
  seedSampleFamilyWorkspace,
  toggleArchiveMember,
  toggleStoryHighlight,
  updateCollaboratorRoleOrRevoke,
  updateFamilyTree,
  updateMember,
  updateUserProfile,
} from '../db/queries.js';

function handleError(res: Response, error: unknown) {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  console.error('[API] Unhandled route error:', error);
  res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
}

async function resolveCurrentUser(req: AuthRequest) {
  const tokenUser = req.user!;
  return getOrCreateUser(
    tokenUser.uid,
    tokenUser.email ?? '',
    tokenUser.name ?? null,
    tokenUser.picture ?? null,
  );
}

async function ensureDatabaseMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/health') {
    next();
    return;
  }
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      code: 'DB_NOT_CONFIGURED',
      error:
        'Database PostgreSQL belum dihubungkan pada lingkungan hosting ini. Atur variabel DATABASE_URL agar data tersimpan permanen di database.',
    });
    return;
  }
  try {
    await ensureSchemaReady();
    next();
  } catch (error) {
    handleError(res, error);
  }
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  app.use('/api', ensureDatabaseMiddleware);

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, databaseConfigured: isDatabaseConfigured() });
  });

  // Public limited share view (no auth required, strictly privacy-filtered)
  app.get('/api/public/trees/:shareToken', async (req: Request, res: Response) => {
    try {
      const data = await getPublicSharedTree(String(req.params.shareToken ?? ''));
      res.json(data);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Authenticated user profile & bootstrap dashboard data
  app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const [trees, arisanGroups, recentActivity] = await Promise.all([
        listUserTrees(user.id),
        listArisanGroups(user.id),
        listRecentActivity(user.id),
      ]);
      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          name: user.name,
          email: user.email,
          avatarUrl: user.avatarUrl,
        },
        trees,
        arisanGroups,
        recentActivity,
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  // One-time safe migration of pre-existing browser local data into PostgreSQL
  app.post('/api/sync-local', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const result = await importLocalSnapshot(user.id, user.name, req.body ?? {});
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const updated = await updateUserProfile(
        user.id,
        String(req.body?.name ?? ''),
        req.body?.avatarUrl,
      );
      res.json({ user: updated });
    } catch (error) {
      handleError(res, error);
    }
  });

  // Seed sample Indonesian family tree & arisan workspace
  app.post('/api/trees/seed-demo', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const result = await seedSampleFamilyWorkspace(user.id, user.name);
      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Family Trees CRUD
  app.get('/api/trees', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const trees = await listUserTrees(user.id);
      res.json({ trees });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post('/api/trees', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const tree = await createFamilyTree(user.id, user.name, req.body ?? {});
      res.status(201).json({ tree });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get('/api/trees/:treeId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const treeId = Number(req.params.treeId);
      if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
      const detail = await getTreeDetail(user.id, treeId);
      res.json(detail);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.patch('/api/trees/:treeId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const treeId = Number(req.params.treeId);
      if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
      const tree = await updateFamilyTree(user.id, user.name, treeId, req.body ?? {});
      res.json({ tree });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.delete('/api/trees/:treeId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const treeId = Number(req.params.treeId);
      if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
      const result = await archiveFamilyTree(user.id, user.name, treeId);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Family Members CRUD & CSV Import
  app.post('/api/trees/:treeId/members', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const treeId = Number(req.params.treeId);
      if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
      const member = await createMember(user.id, user.name, treeId, req.body ?? {});
      res.status(201).json({ member });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post(
    '/api/trees/:treeId/members/import',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
        const result = await bulkImportMembers(user.id, user.name, treeId, req.body?.rows ?? []);
        res.status(201).json(result);
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.patch(
    '/api/trees/:treeId/members/:memberId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        const memberId = Number(req.params.memberId);
        if (!Number.isInteger(treeId) || !Number.isInteger(memberId)) {
          throw new AppError(400, 'ID tidak valid.');
        }
        const member = await updateMember(user.id, user.name, treeId, memberId, req.body ?? {});
        res.json({ member });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.post(
    '/api/trees/:treeId/members/:memberId/archive',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        const memberId = Number(req.params.memberId);
        if (!Number.isInteger(treeId) || !Number.isInteger(memberId)) {
          throw new AppError(400, 'ID tidak valid.');
        }
        const archive = req.body?.archive !== false;
        const member = await toggleArchiveMember(user.id, user.name, treeId, memberId, archive);
        res.json({ member });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  // Relationships CRUD (with cycle & cross-tree validation)
  app.post(
    '/api/trees/:treeId/relationships',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
        const relationship = await createRelationship(user.id, user.name, treeId, {
          fromMemberId: Number(req.body?.fromMemberId),
          toMemberId: Number(req.body?.toMemberId),
          relationshipType: req.body?.relationshipType,
          subtype: req.body?.subtype,
          startDate: req.body?.startDate,
          endDate: req.body?.endDate,
          verificationSource: req.body?.verificationSource,
          notes: req.body?.notes,
        });
        res.status(201).json({ relationship });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.delete(
    '/api/trees/:treeId/relationships/:relId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        const relId = Number(req.params.relId);
        if (!Number.isInteger(treeId) || !Number.isInteger(relId)) {
          throw new AppError(400, 'ID relasi tidak valid.');
        }
        const result = await deleteRelationship(user.id, user.name, treeId, relId);
        res.json(result);
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  // Stories & Media Gallery
  app.post('/api/trees/:treeId/stories', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const treeId = Number(req.params.treeId);
      if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
      const story = await createStory(user.id, user.name, treeId, req.body ?? {});
      res.status(201).json({ story });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.patch(
    '/api/trees/:treeId/stories/:storyId/highlight',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        const storyId = Number(req.params.storyId);
        if (!Number.isInteger(treeId) || !Number.isInteger(storyId)) {
          throw new AppError(400, 'ID cerita tidak valid.');
        }
        const story = await toggleStoryHighlight(
          user.id,
          user.name,
          treeId,
          storyId,
          Boolean(req.body?.isHighlighted),
        );
        res.json({ story });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.delete(
    '/api/trees/:treeId/stories/:storyId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        const storyId = Number(req.params.storyId);
        if (!Number.isInteger(treeId) || !Number.isInteger(storyId)) {
          throw new AppError(400, 'ID cerita tidak valid.');
        }
        const result = await deleteStory(user.id, user.name, treeId, storyId);
        res.json(result);
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  // Collaborators & Access Management
  app.post(
    '/api/trees/:treeId/collaborators',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        if (!Number.isInteger(treeId)) throw new AppError(400, 'ID pohon tidak valid.');
        const collaborator = await inviteTreeCollaborator(user.id, user.name, treeId, {
          email: String(req.body?.email ?? ''),
          role: req.body?.role ?? 'viewer',
        });
        res.status(201).json({ collaborator });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.patch(
    '/api/trees/:treeId/collaborators/:collabId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const treeId = Number(req.params.treeId);
        const collabId = Number(req.params.collabId);
        if (!Number.isInteger(treeId) || !Number.isInteger(collabId)) {
          throw new AppError(400, 'ID kolaborator tidak valid.');
        }
        const collaborator = await updateCollaboratorRoleOrRevoke(
          user.id,
          user.name,
          treeId,
          collabId,
          req.body ?? {},
        );
        res.json({ collaborator });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  // ============================================================================
  // ARISAN KELUARGA ROUTES
  // ============================================================================

  app.get('/api/arisan', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const groups = await listArisanGroups(user.id);
      res.json({ groups });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post('/api/arisan', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const group = await createArisanGroup(user.id, user.name, req.body ?? {});
      res.status(201).json({ group });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.get('/api/arisan/:groupId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const groupId = Number(req.params.groupId);
      if (!Number.isInteger(groupId)) throw new AppError(400, 'ID kelompok arisan tidak valid.');
      const detail = await getArisanGroupDetail(user.id, groupId);
      res.json(detail);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post('/api/arisan/:groupId/members', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const groupId = Number(req.params.groupId);
      if (!Number.isInteger(groupId)) throw new AppError(400, 'ID kelompok arisan tidak valid.');
      const member = await addArisanMember(user.id, user.name, groupId, req.body ?? {});
      res.status(201).json({ member });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post('/api/arisan/:groupId/periods', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const groupId = Number(req.params.groupId);
      if (!Number.isInteger(groupId)) throw new AppError(400, 'ID kelompok arisan tidak valid.');
      const period = await createArisanPeriod(user.id, user.name, groupId, req.body ?? {});
      res.status(201).json({ period });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post('/api/arisan/:groupId/payments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const groupId = Number(req.params.groupId);
      if (!Number.isInteger(groupId)) throw new AppError(400, 'ID kelompok arisan tidak valid.');
      const payment = await recordArisanPayment(user.id, user.name, groupId, {
        periodId: Number(req.body?.periodId),
        arisanMemberId: Number(req.body?.arisanMemberId),
        amount: Number(req.body?.amount),
        penaltyPaid: Number(req.body?.penaltyPaid ?? 0),
        paidAt: String(req.body?.paidAt ?? ''),
        method: req.body?.method ?? 'transfer',
        proofUrl: req.body?.proofUrl,
        notes: req.body?.notes,
      });
      res.status(201).json({ payment });
    } catch (error) {
      handleError(res, error);
    }
  });

  app.post(
    '/api/arisan/:groupId/payments/:paymentId/reverse',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const groupId = Number(req.params.groupId);
        const paymentId = Number(req.params.paymentId);
        if (!Number.isInteger(groupId) || !Number.isInteger(paymentId)) {
          throw new AppError(400, 'ID tidak valid.');
        }
        const result = await reverseArisanPayment(
          user.id,
          user.name,
          groupId,
          paymentId,
          String(req.body?.reason ?? ''),
        );
        res.json(result);
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.post(
    '/api/arisan/:groupId/transactions',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const groupId = Number(req.params.groupId);
        if (!Number.isInteger(groupId)) throw new AppError(400, 'ID kelompok arisan tidak valid.');
        const transaction = await createCashTransaction(user.id, user.name, groupId, req.body ?? {});
        res.status(201).json({ transaction });
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.post(
    '/api/arisan/:groupId/periods/:periodId/winner',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const user = await resolveCurrentUser(req);
        const groupId = Number(req.params.groupId);
        const periodId = Number(req.params.periodId);
        if (!Number.isInteger(groupId) || !Number.isInteger(periodId)) {
          throw new AppError(400, 'ID tidak valid.');
        }
        const result = await assignArisanWinner(user.id, user.name, groupId, periodId, req.body ?? {});
        res.json(result);
      } catch (error) {
        handleError(res, error);
      }
    },
  );

  app.delete('/api/arisan/:groupId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = await resolveCurrentUser(req);
      const groupId = Number(req.params.groupId);
      if (!Number.isInteger(groupId)) throw new AppError(400, 'ID kelompok arisan tidak valid.');
      const result = await archiveArisanGroup(user.id, user.name, groupId);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({ error: 'Ukuran data atau gambar terlalu besar (maksimal 8 MB).' });
      return;
    }
    handleError(res, err);
  });

  return app;
}

export const app = createApp();
