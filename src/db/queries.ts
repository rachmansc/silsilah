import crypto from 'crypto';
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  arisanCashTransactions,
  arisanGroups,
  arisanMembers,
  arisanPayments,
  arisanPeriods,
  auditLogs,
  familyMembers,
  familyRelationships,
  familyStories,
  familyTreeMembers,
  familyTrees,
  users,
} from './schema.ts';
import type {
  ArisanGroupDetail,
  ArisanGroupSummary,
  ArisanRole,
  FamilyMember,
  FamilyRelationship,
  FamilyTreeSummary,
  PublicTreePayload,
  TreeDetailPayload,
  TreeRole,
} from '../types/domain.ts';

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const ROLE_RANK: Record<TreeRole, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
};

export function sanitizeSafeUrl(url: string | undefined | null): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 2000);
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length <= 1_500_000) return trimmed;
  }
  return '';
}

function wrapDbError(context: string, error: unknown): never {
  if (error instanceof AppError) throw error;
  console.error(`[DB] ${context}:`, error);
  throw new AppError(500, 'Terjadi kesalahan pada database. Silakan coba lagi beberapa saat.');
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  avatarUrl?: string | null,
) {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const fallbackName = displayName?.trim() || cleanEmail.split('@')[0] || 'Pengguna';
    const safeAvatar = sanitizeSafeUrl(avatarUrl) || null;

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    let userRow;
    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email: cleanEmail,
          avatarUrl: safeAvatar ?? existing[0].avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();
      userRow = updated[0];
    } else {
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: cleanEmail,
          name: fallbackName,
          avatarUrl: safeAvatar,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: cleanEmail, updatedAt: new Date() },
        })
        .returning();
      userRow = inserted[0];
    }

    // Automatically activate pending tree invitations sent to this user's email
    if (cleanEmail) {
      await db
        .update(familyTreeMembers)
        .set({
          userId: userRow.id,
          status: 'active',
          joinedAt: new Date(),
        })
        .where(
          and(
            eq(familyTreeMembers.invitedEmail, cleanEmail),
            eq(familyTreeMembers.status, 'invited'),
          ),
        );
    }

    return userRow;
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function updateUserProfile(userId: number, name: string, avatarUrl?: string) {
  try {
    const cleanName = name.trim();
    if (!cleanName) throw new AppError(400, 'Nama akun tidak boleh kosong.');
    const safeAvatar = avatarUrl !== undefined ? sanitizeSafeUrl(avatarUrl) || null : undefined;
    const rows = await db
      .update(users)
      .set({
        name: cleanName.slice(0, 100),
        ...(safeAvatar !== undefined ? { avatarUrl: safeAvatar } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return rows[0];
  } catch (error) {
    wrapDbError('updateUserProfile', error);
  }
}

export async function logAudit(params: {
  familyTreeId?: number | null;
  arisanGroupId?: number | null;
  actorUserId: number;
  actorName: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  summary: string;
}) {
  try {
    await db.insert(auditLogs).values({
      familyTreeId: params.familyTreeId ?? null,
      arisanGroupId: params.arisanGroupId ?? null,
      actorUserId: params.actorUserId,
      actorName: params.actorName,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      summary: params.summary,
    });
  } catch (error) {
    console.error('[DB] logAudit error:', error);
  }
}

export async function getTreeRole(userId: number, treeId: number): Promise<TreeRole | null> {
  try {
    const treeRows = await db
      .select()
      .from(familyTrees)
      .where(eq(familyTrees.id, treeId))
      .limit(1);
    if (treeRows.length === 0) return null;
    if (treeRows[0].ownerId === userId) return 'owner';

    const membership = await db
      .select()
      .from(familyTreeMembers)
      .where(
        and(
          eq(familyTreeMembers.familyTreeId, treeId),
          eq(familyTreeMembers.userId, userId),
          eq(familyTreeMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (membership.length === 0) return null;
    return membership[0].role as TreeRole;
  } catch (error) {
    wrapDbError('getTreeRole', error);
  }
}

export async function assertTreeRole(
  userId: number,
  treeId: number,
  minRole: TreeRole,
): Promise<TreeRole> {
  const role = await getTreeRole(userId, treeId);
  if (!role) {
    throw new AppError(403, 'Anda tidak memiliki akses ke pohon keluarga ini.');
  }
  if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
    throw new AppError(403, 'Peran Anda tidak diizinkan untuk melakukan perubahan ini.');
  }
  return role;
}

function calculateGenerationDepth(
  members: { id: number; archivedAt: Date | null }[],
  rels: { fromMemberId: number; toMemberId: number; relationshipType: string }[],
): number {
  const active = members.filter((m) => !m.archivedAt);
  if (active.length === 0) return 0;
  const lvl = new Map<number, number>();
  for (const m of active) lvl.set(m.id, 1);

  const maxPasses = Math.max(active.length + 1, 5);
  for (let i = 0; i < maxPasses; i++) {
    let changed = false;
    for (const r of rels) {
      if (r.relationshipType === 'parent_child') {
        const p = lvl.get(r.fromMemberId) ?? 1;
        const c = lvl.get(r.toMemberId) ?? 1;
        if (c < p + 1) {
          lvl.set(r.toMemberId, p + 1);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  let maxG = 1;
  for (const v of lvl.values()) {
    if (v > maxG) maxG = v;
  }
  return maxG;
}

export async function listUserTrees(userId: number): Promise<FamilyTreeSummary[]> {
  try {
    const owned = await db
      .select()
      .from(familyTrees)
      .where(and(eq(familyTrees.ownerId, userId), isNull(familyTrees.archivedAt)));

    const sharedLinks = await db
      .select()
      .from(familyTreeMembers)
      .where(and(eq(familyTreeMembers.userId, userId), eq(familyTreeMembers.status, 'active')));

    const roleByTree = new Map<number, TreeRole>();
    for (const t of owned) roleByTree.set(t.id, 'owner');
    for (const m of sharedLinks) {
      if (!roleByTree.has(m.familyTreeId)) {
        roleByTree.set(m.familyTreeId, m.role as TreeRole);
      }
    }

    const allTreeIds = Array.from(roleByTree.keys());
    if (allTreeIds.length === 0) return [];

    const trees = await db
      .select()
      .from(familyTrees)
      .where(and(inArray(familyTrees.id, allTreeIds), isNull(familyTrees.archivedAt)))
      .orderBy(desc(familyTrees.updatedAt));

    const members = await db
      .select()
      .from(familyMembers)
      .where(and(inArray(familyMembers.familyTreeId, allTreeIds), isNull(familyMembers.archivedAt)));

    const rels = await db
      .select()
      .from(familyRelationships)
      .where(inArray(familyRelationships.familyTreeId, allTreeIds));

    return trees.map((t) => {
      const tMembers = members.filter((m) => m.familyTreeId === t.id);
      const tRels = rels.filter((r) => r.familyTreeId === t.id);
      const livingCount = tMembers.filter((m) => m.isLiving).length;
      const completeCount = tMembers.filter(
        (m) => m.fullName && (m.birthDate || m.birthPlace) && m.dataStatus === 'confirmed',
      ).length;

      return {
        id: t.id,
        ownerId: t.ownerId,
        name: t.name,
        description: t.description,
        visibility: t.visibility as FamilyTreeSummary['visibility'],
        shareToken: t.shareToken,
        shareExpiresAt: t.shareExpiresAt ? t.shareExpiresAt.toISOString() : null,
        archivedAt: t.archivedAt ? t.archivedAt.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        role: roleByTree.get(t.id) ?? 'viewer',
        memberCount: tMembers.length,
        livingCount,
        completeCount,
        generationCount: calculateGenerationDepth(tMembers, tRels),
      };
    });
  } catch (error) {
    wrapDbError('listUserTrees', error);
  }
}

export async function createFamilyTree(
  userId: number,
  actorName: string,
  payload: { name: string; description?: string; visibility?: string },
) {
  try {
    const name = payload.name.trim();
    if (!name) throw new AppError(400, 'Nama pohon keluarga wajib diisi.');
    const visibility = ['private', 'members', 'public_limited'].includes(payload.visibility ?? '')
      ? payload.visibility!
      : 'private';

    const inserted = await db
      .insert(familyTrees)
      .values({
        ownerId: userId,
        name: name.slice(0, 120),
        description: (payload.description ?? '').trim().slice(0, 600),
        visibility,
      })
      .returning();

    const tree = inserted[0];

    await db.insert(familyTreeMembers).values({
      familyTreeId: tree.id,
      userId,
      role: 'owner',
      status: 'active',
      joinedAt: new Date(),
    });

    await logAudit({
      familyTreeId: tree.id,
      actorUserId: userId,
      actorName,
      action: 'CREATE_TREE',
      entityType: 'family_tree',
      entityId: tree.id,
      summary: `Membuat pohon keluarga "${tree.name}"`,
    });

    return tree;
  } catch (error) {
    wrapDbError('createFamilyTree', error);
  }
}

export async function updateFamilyTree(
  userId: number,
  actorName: string,
  treeId: number,
  payload: {
    name?: string;
    description?: string;
    visibility?: string;
    regenerateShareToken?: boolean;
    revokeShareToken?: boolean;
    shareExpiryDays?: number | null;
  },
) {
  try {
    await assertTreeRole(userId, treeId, 'admin');
    const existing = await db
      .select()
      .from(familyTrees)
      .where(eq(familyTrees.id, treeId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Pohon keluarga tidak ditemukan.');

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (payload.name !== undefined) {
      const trimmed = payload.name.trim();
      if (!trimmed) throw new AppError(400, 'Nama pohon keluarga tidak boleh kosong.');
      updates.name = trimmed.slice(0, 120);
    }
    if (payload.description !== undefined) {
      updates.description = payload.description.trim().slice(0, 600);
    }
    if (
      payload.visibility &&
      ['private', 'members', 'public_limited'].includes(payload.visibility)
    ) {
      updates.visibility = payload.visibility;
    }
    if (payload.revokeShareToken) {
      updates.shareToken = null;
      updates.shareExpiresAt = null;
    } else if (payload.regenerateShareToken || (payload.visibility === 'public_limited' && !existing[0].shareToken)) {
      updates.shareToken = crypto.randomBytes(16).toString('hex');
      if (payload.shareExpiryDays && payload.shareExpiryDays > 0) {
        updates.shareExpiresAt = new Date(Date.now() + payload.shareExpiryDays * 86400 * 1000);
      } else {
        updates.shareExpiresAt = null;
      }
    }

    const updated = await db
      .update(familyTrees)
      .set(updates)
      .where(eq(familyTrees.id, treeId))
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'UPDATE_TREE',
      entityType: 'family_tree',
      entityId: treeId,
      summary: `Memperbarui pengaturan pohon "${updated[0].name}"`,
    });

    return updated[0];
  } catch (error) {
    wrapDbError('updateFamilyTree', error);
  }
}

export async function archiveFamilyTree(userId: number, actorName: string, treeId: number) {
  try {
    await assertTreeRole(userId, treeId, 'owner');
    const updated = await db
      .update(familyTrees)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(familyTrees.id, treeId))
      .returning();
    if (updated.length === 0) throw new AppError(404, 'Pohon keluarga tidak ditemukan.');

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'ARCHIVE_TREE',
      entityType: 'family_tree',
      entityId: treeId,
      summary: `Mengarsipkan pohon keluarga "${updated[0].name}"`,
    });
    return { archived: true };
  } catch (error) {
    wrapDbError('archiveFamilyTree', error);
  }
}

export async function getTreeDetail(userId: number, treeId: number): Promise<TreeDetailPayload> {
  try {
    const role = await assertTreeRole(userId, treeId, 'viewer');

    const treeRows = await db
      .select()
      .from(familyTrees)
      .where(eq(familyTrees.id, treeId))
      .limit(1);
    if (treeRows.length === 0) throw new AppError(404, 'Pohon keluarga tidak ditemukan.');
    const t = treeRows[0];

    const [membersRows, relRows, storyRows, collabRows, logRows] = await Promise.all([
      db
        .select()
        .from(familyMembers)
        .where(eq(familyMembers.familyTreeId, treeId))
        .orderBy(familyMembers.id),
      db
        .select()
        .from(familyRelationships)
        .where(eq(familyRelationships.familyTreeId, treeId))
        .orderBy(familyRelationships.id),
      db
        .select()
        .from(familyStories)
        .where(eq(familyStories.familyTreeId, treeId))
        .orderBy(desc(familyStories.createdAt)),
      db
        .select({
          id: familyTreeMembers.id,
          familyTreeId: familyTreeMembers.familyTreeId,
          userId: familyTreeMembers.userId,
          userName: users.name,
          userEmail: users.email,
          invitedEmail: familyTreeMembers.invitedEmail,
          role: familyTreeMembers.role,
          status: familyTreeMembers.status,
          inviteToken: familyTreeMembers.inviteToken,
          createdAt: familyTreeMembers.createdAt,
          joinedAt: familyTreeMembers.joinedAt,
        })
        .from(familyTreeMembers)
        .leftJoin(users, eq(familyTreeMembers.userId, users.id))
        .where(eq(familyTreeMembers.familyTreeId, treeId))
        .orderBy(familyTreeMembers.id),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.familyTreeId, treeId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(60),
    ]);

    // Filter private member fields for viewer role
    const canSeePrivate = ROLE_RANK[role] >= ROLE_RANK.editor;
    const filteredMembers: FamilyMember[] = membersRows
      .filter((m) => canSeePrivate || m.privacyLevel !== 'private')
      .map((m) => ({
        id: m.id,
        familyTreeId: m.familyTreeId,
        fullName: m.fullName,
        nickname: m.nickname,
        gender: m.gender,
        birthDate: m.birthDate,
        birthDateIsEstimated: m.birthDateIsEstimated,
        deathDate: m.deathDate,
        deathDateIsEstimated: m.deathDateIsEstimated,
        isLiving: m.isLiving,
        birthPlace: m.birthPlace,
        residence: m.residence,
        occupation: m.occupation,
        education: m.education,
        biography: m.biography,
        profilePhotoUrl: m.profilePhotoUrl,
        privacyLevel: m.privacyLevel as FamilyMember['privacyLevel'],
        dataStatus: m.dataStatus as FamilyMember['dataStatus'],
        branchName: m.branchName,
        notes: canSeePrivate ? m.notes : '',
        archivedAt: m.archivedAt ? m.archivedAt.toISOString() : null,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      }));

    const allowedIds = new Set(filteredMembers.map((m) => m.id));
    const filteredRels: FamilyRelationship[] = relRows
      .filter((r) => allowedIds.has(r.fromMemberId) && allowedIds.has(r.toMemberId))
      .map((r) => ({
        id: r.id,
        familyTreeId: r.familyTreeId,
        fromMemberId: r.fromMemberId,
        toMemberId: r.toMemberId,
        relationshipType: r.relationshipType as FamilyRelationship['relationshipType'],
        subtype: r.subtype as FamilyRelationship['subtype'],
        startDate: r.startDate,
        endDate: r.endDate,
        verificationSource: r.verificationSource,
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
      }));

    const activeMembers = filteredMembers.filter((m) => !m.archivedAt);
    const livingCount = activeMembers.filter((m) => m.isLiving).length;
    const completeCount = activeMembers.filter(
      (m) => m.fullName && (m.birthDate || m.birthPlace) && m.dataStatus === 'confirmed',
    ).length;

    return {
      tree: {
        id: t.id,
        ownerId: t.ownerId,
        name: t.name,
        description: t.description,
        visibility: t.visibility as FamilyTreeSummary['visibility'],
        shareToken: t.shareToken,
        shareExpiresAt: t.shareExpiresAt ? t.shareExpiresAt.toISOString() : null,
        archivedAt: t.archivedAt ? t.archivedAt.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        role,
        memberCount: activeMembers.length,
        livingCount,
        completeCount,
        generationCount: calculateGenerationDepth(
          membersRows.filter((m) => !m.archivedAt),
          relRows,
        ),
      },
      members: filteredMembers,
      relationships: filteredRels,
      stories: storyRows
        .filter((s) => canSeePrivate || s.privacyLevel !== 'private')
        .map((s) => ({
          id: s.id,
          familyTreeId: s.familyTreeId,
          memberId: s.memberId,
          title: s.title,
          content: s.content,
          eventDate: s.eventDate,
          mediaUrl: s.mediaUrl,
          mediaCaption: s.mediaCaption,
          mediaType: s.mediaType as 'story' | 'photo' | 'document',
          privacyLevel: s.privacyLevel as FamilyMember['privacyLevel'],
          isHighlighted: Boolean(s.isHighlighted),
          createdAt: s.createdAt.toISOString(),
        })),
      collaborators: collabRows.map((c) => ({
        id: c.id,
        familyTreeId: c.familyTreeId,
        userId: c.userId,
        userName: c.userName,
        userEmail: c.userEmail,
        invitedEmail: c.invitedEmail,
        role: c.role as TreeRole,
        status: c.status as 'invited' | 'active' | 'revoked',
        inviteToken: c.inviteToken,
        createdAt: c.createdAt.toISOString(),
        joinedAt: c.joinedAt ? c.joinedAt.toISOString() : null,
      })),
      auditLogs: logRows.map((l) => ({
        id: l.id,
        familyTreeId: l.familyTreeId,
        arisanGroupId: l.arisanGroupId,
        actorName: l.actorName,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        summary: l.summary,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    wrapDbError('getTreeDetail', error);
  }
}

/**
 * Public limited view via shareToken (FR-ACL-05, FR-ACL-06, Rule 13):
 * - Rejects revoked or expired tokens.
 * - Never exposes private members.
 * - Masks sensitive personal details (exact birthDate, residence, notes) for living members.
 */
export async function getPublicSharedTree(shareToken: string): Promise<PublicTreePayload> {
  try {
    const cleanToken = shareToken.trim();
    if (!cleanToken) throw new AppError(404, 'Tautan berbagi tidak valid.');

    const rows = await db
      .select()
      .from(familyTrees)
      .where(
        and(
          eq(familyTrees.shareToken, cleanToken),
          eq(familyTrees.visibility, 'public_limited'),
          isNull(familyTrees.archivedAt),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new AppError(404, 'Tautan berbagi tidak ditemukan atau sudah dicabut.');
    }
    const tree = rows[0];
    if (tree.shareExpiresAt && tree.shareExpiresAt.getTime() < Date.now()) {
      throw new AppError(410, 'Tautan berbagi sudah kedaluwarsa.');
    }

    const [membersRows, relRows] = await Promise.all([
      db
        .select()
        .from(familyMembers)
        .where(and(eq(familyMembers.familyTreeId, tree.id), isNull(familyMembers.archivedAt)))
        .orderBy(familyMembers.id),
      db
        .select()
        .from(familyRelationships)
        .where(eq(familyRelationships.familyTreeId, tree.id)),
    ]);

    const safeMembers: FamilyMember[] = membersRows
      .filter((m) => m.privacyLevel !== 'private')
      .map((m) => ({
        id: m.id,
        familyTreeId: m.familyTreeId,
        fullName: m.fullName,
        nickname: m.nickname,
        gender: m.gender,
        // FR-ACL-06: Protect living member personal data on public links
        birthDate: m.isLiving ? '' : m.birthDate,
        birthDateIsEstimated: m.birthDateIsEstimated,
        deathDate: m.deathDate,
        deathDateIsEstimated: m.deathDateIsEstimated,
        isLiving: m.isLiving,
        birthPlace: m.isLiving ? '' : m.birthPlace,
        residence: '',
        occupation: m.isLiving ? '' : m.occupation,
        education: m.isLiving ? '' : m.education,
        biography: m.isLiving ? '' : m.biography,
        profilePhotoUrl: m.isLiving && m.privacyLevel !== 'public' ? '' : m.profilePhotoUrl,
        privacyLevel: m.privacyLevel as FamilyMember['privacyLevel'],
        dataStatus: m.dataStatus as FamilyMember['dataStatus'],
        branchName: m.branchName,
        notes: '',
        archivedAt: null,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      }));

    const safeIds = new Set(safeMembers.map((m) => m.id));
    const safeRels: FamilyRelationship[] = relRows
      .filter((r) => safeIds.has(r.fromMemberId) && safeIds.has(r.toMemberId))
      .map((r) => ({
        id: r.id,
        familyTreeId: r.familyTreeId,
        fromMemberId: r.fromMemberId,
        toMemberId: r.toMemberId,
        relationshipType: r.relationshipType as FamilyRelationship['relationshipType'],
        subtype: r.subtype as FamilyRelationship['subtype'],
        startDate: r.startDate,
        endDate: r.endDate,
        verificationSource: '',
        notes: '',
        createdAt: r.createdAt.toISOString(),
      }));

    return {
      tree: {
        id: tree.id,
        name: tree.name,
        description: tree.description,
        visibility: tree.visibility as PublicTreePayload['tree']['visibility'],
      },
      members: safeMembers,
      relationships: safeRels,
    };
  } catch (error) {
    wrapDbError('getPublicSharedTree', error);
  }
}

export async function createMember(
  userId: number,
  actorName: string,
  treeId: number,
  payload: Record<string, unknown>,
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');

    const fullName = String(payload.fullName ?? '').trim();
    if (!fullName) throw new AppError(400, 'Nama lengkap anggota wajib diisi.');

    const birthDate = String(payload.birthDate ?? '').trim();
    const deathDate = String(payload.deathDate ?? '').trim();
    const allowDateOverride = Boolean(payload.allowDateOverride);

    if (birthDate && deathDate && deathDate < birthDate && !allowDateOverride) {
      throw new AppError(
        400,
        'Tanggal wafat tidak boleh lebih awal dari tanggal lahir. Periksa kembali atau beri catatan koreksi.',
      );
    }

    const isLiving =
      payload.isLiving !== undefined ? Boolean(payload.isLiving) : deathDate.length === 0;

    const inserted = await db
      .insert(familyMembers)
      .values({
        familyTreeId: treeId,
        fullName: fullName.slice(0, 140),
        nickname: String(payload.nickname ?? '').trim().slice(0, 80),
        gender: ['male', 'female', 'other', ''].includes(String(payload.gender ?? ''))
          ? String(payload.gender ?? '')
          : '',
        birthDate: birthDate.slice(0, 32),
        birthDateIsEstimated: Boolean(payload.birthDateIsEstimated),
        deathDate: deathDate.slice(0, 32),
        deathDateIsEstimated: Boolean(payload.deathDateIsEstimated),
        isLiving,
        birthPlace: String(payload.birthPlace ?? '').trim().slice(0, 120),
        residence: String(payload.residence ?? '').trim().slice(0, 120),
        occupation: String(payload.occupation ?? '').trim().slice(0, 120),
        education: String(payload.education ?? '').trim().slice(0, 120),
        biography: String(payload.biography ?? '').trim().slice(0, 2500),
        profilePhotoUrl: sanitizeSafeUrl(String(payload.profilePhotoUrl ?? '')),
        privacyLevel: ['public', 'family', 'private'].includes(String(payload.privacyLevel ?? ''))
          ? String(payload.privacyLevel)
          : 'family',
        dataStatus: ['confirmed', 'estimated', 'unknown'].includes(String(payload.dataStatus ?? ''))
          ? String(payload.dataStatus)
          : 'confirmed',
        branchName: String(payload.branchName ?? '').trim().slice(0, 80),
        notes: String(payload.notes ?? '').trim().slice(0, 1000),
        createdBy: userId,
      })
      .returning();

    const member = inserted[0];

    await db
      .update(familyTrees)
      .set({ updatedAt: new Date() })
      .where(eq(familyTrees.id, treeId));

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'CREATE_MEMBER',
      entityType: 'family_member',
      entityId: member.id,
      summary: `Menambahkan anggota "${member.fullName}"`,
    });

    return member;
  } catch (error) {
    wrapDbError('createMember', error);
  }
}

export async function updateMember(
  userId: number,
  actorName: string,
  treeId: number,
  memberId: number,
  payload: Record<string, unknown>,
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');

    const existing = await db
      .select()
      .from(familyMembers)
      .where(and(eq(familyMembers.id, memberId), eq(familyMembers.familyTreeId, treeId)))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Profil anggota tidak ditemukan.');

    const birthDate =
      payload.birthDate !== undefined ? String(payload.birthDate).trim() : existing[0].birthDate;
    const deathDate =
      payload.deathDate !== undefined ? String(payload.deathDate).trim() : existing[0].deathDate;

    if (birthDate && deathDate && deathDate < birthDate && !payload.allowDateOverride) {
      throw new AppError(400, 'Tanggal wafat tidak boleh lebih awal dari tanggal lahir.');
    }

    const fullName =
      payload.fullName !== undefined ? String(payload.fullName).trim() : existing[0].fullName;
    if (!fullName) throw new AppError(400, 'Nama lengkap anggota tidak boleh kosong.');

    const updated = await db
      .update(familyMembers)
      .set({
        fullName: fullName.slice(0, 140),
        nickname:
          payload.nickname !== undefined
            ? String(payload.nickname).trim().slice(0, 80)
            : existing[0].nickname,
        gender:
          payload.gender !== undefined &&
          ['male', 'female', 'other', ''].includes(String(payload.gender))
            ? String(payload.gender)
            : existing[0].gender,
        birthDate: birthDate.slice(0, 32),
        birthDateIsEstimated:
          payload.birthDateIsEstimated !== undefined
            ? Boolean(payload.birthDateIsEstimated)
            : existing[0].birthDateIsEstimated,
        deathDate: deathDate.slice(0, 32),
        deathDateIsEstimated:
          payload.deathDateIsEstimated !== undefined
            ? Boolean(payload.deathDateIsEstimated)
            : existing[0].deathDateIsEstimated,
        isLiving:
          payload.isLiving !== undefined ? Boolean(payload.isLiving) : existing[0].isLiving,
        birthPlace:
          payload.birthPlace !== undefined
            ? String(payload.birthPlace).trim().slice(0, 120)
            : existing[0].birthPlace,
        residence:
          payload.residence !== undefined
            ? String(payload.residence).trim().slice(0, 120)
            : existing[0].residence,
        occupation:
          payload.occupation !== undefined
            ? String(payload.occupation).trim().slice(0, 120)
            : existing[0].occupation,
        education:
          payload.education !== undefined
            ? String(payload.education).trim().slice(0, 120)
            : existing[0].education,
        biography:
          payload.biography !== undefined
            ? String(payload.biography).trim().slice(0, 2500)
            : existing[0].biography,
        profilePhotoUrl:
          payload.profilePhotoUrl !== undefined
            ? sanitizeSafeUrl(String(payload.profilePhotoUrl))
            : existing[0].profilePhotoUrl,
        privacyLevel:
          payload.privacyLevel !== undefined &&
          ['public', 'family', 'private'].includes(String(payload.privacyLevel))
            ? String(payload.privacyLevel)
            : existing[0].privacyLevel,
        dataStatus:
          payload.dataStatus !== undefined &&
          ['confirmed', 'estimated', 'unknown'].includes(String(payload.dataStatus))
            ? String(payload.dataStatus)
            : existing[0].dataStatus,
        branchName:
          payload.branchName !== undefined
            ? String(payload.branchName).trim().slice(0, 80)
            : existing[0].branchName,
        notes:
          payload.notes !== undefined
            ? String(payload.notes).trim().slice(0, 1000)
            : existing[0].notes,
        updatedAt: new Date(),
      })
      .where(and(eq(familyMembers.id, memberId), eq(familyMembers.familyTreeId, treeId)))
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'UPDATE_MEMBER',
      entityType: 'family_member',
      entityId: memberId,
      summary: `Memperbarui profil "${updated[0].fullName}"`,
    });

    return updated[0];
  } catch (error) {
    wrapDbError('updateMember', error);
  }
}

export async function toggleArchiveMember(
  userId: number,
  actorName: string,
  treeId: number,
  memberId: number,
  archive: boolean,
) {
  try {
    await assertTreeRole(userId, treeId, 'admin');
    const updated = await db
      .update(familyMembers)
      .set({ archivedAt: archive ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(familyMembers.id, memberId), eq(familyMembers.familyTreeId, treeId)))
      .returning();
    if (updated.length === 0) throw new AppError(404, 'Anggota tidak ditemukan.');

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: archive ? 'ARCHIVE_MEMBER' : 'RESTORE_MEMBER',
      entityType: 'family_member',
      entityId: memberId,
      summary: `${archive ? 'Mengarsipkan' : 'Memulihkan'} profil "${updated[0].fullName}" (riwayat relasi tetap terjaga)`,
    });
    return updated[0];
  } catch (error) {
    wrapDbError('toggleArchiveMember', error);
  }
}

/**
 * Adds parent_child or partner relationship with strict cross-tree & ancestor cycle validation (FR-REL-06).
 */
export async function createRelationship(
  userId: number,
  actorName: string,
  treeId: number,
  payload: {
    fromMemberId: number;
    toMemberId: number;
    relationshipType: 'parent_child' | 'partner';
    subtype?: string;
    startDate?: string;
    endDate?: string;
    verificationSource?: string;
    notes?: string;
  },
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');

    const { fromMemberId, toMemberId, relationshipType } = payload;
    if (!Number.isInteger(fromMemberId) || !Number.isInteger(toMemberId)) {
      throw new AppError(400, 'Pilih dua anggota keluarga yang valid.');
    }
    if (fromMemberId === toMemberId) {
      throw new AppError(400, 'Seseorang tidak dapat dihubungkan dengan dirinya sendiri.');
    }
    if (!['parent_child', 'partner'].includes(relationshipType)) {
      throw new AppError(400, 'Jenis hubungan harus Orang Tua-Anak atau Pasangan.');
    }

    // Rule 2: Verify both members belong to the exact same family tree
    const membersInTree = await db
      .select()
      .from(familyMembers)
      .where(
        and(
          eq(familyMembers.familyTreeId, treeId),
          inArray(familyMembers.id, [fromMemberId, toMemberId]),
        ),
      );
    if (membersInTree.length !== 2) {
      throw new AppError(400, 'Relasi hanya dapat dibuat antaranggota di pohon keluarga yang sama.');
    }

    const fromName = membersInTree.find((m) => m.id === fromMemberId)!.fullName;
    const toName = membersInTree.find((m) => m.id === toMemberId)!.fullName;

    const existingRels = await db
      .select()
      .from(familyRelationships)
      .where(eq(familyRelationships.familyTreeId, treeId));

    // Check duplicates
    const dup = existingRels.find((r) => {
      if (relationshipType === 'parent_child') {
        return (
          r.relationshipType === 'parent_child' &&
          r.fromMemberId === fromMemberId &&
          r.toMemberId === toMemberId
        );
      }
      return (
        r.relationshipType === 'partner' &&
        ((r.fromMemberId === fromMemberId && r.toMemberId === toMemberId) ||
          (r.fromMemberId === toMemberId && r.toMemberId === fromMemberId))
      );
    });
    if (dup) {
      throw new AppError(400, 'Hubungan antara kedua anggota ini sudah tercatat.');
    }

    // Rule 4 & FR-REL-06: Cycle prevention for parent_child (fromMemberId = parent, toMemberId = child)
    // A cycle occurs if toMemberId is already an ancestor of fromMemberId.
    if (relationshipType === 'parent_child') {
      const parentsOf = new Map<number, number[]>();
      for (const r of existingRels) {
        if (r.relationshipType === 'parent_child') {
          const list = parentsOf.get(r.toMemberId) ?? [];
          list.push(r.fromMemberId);
          parentsOf.set(r.toMemberId, list);
        }
      }
      const visited = new Set<number>();
      const queue = [fromMemberId];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (curr === toMemberId) {
          throw new AppError(
            400,
            `Relasi ditolak: ${toName} sudah merupakan leluhur dari ${fromName}, sehingga akan membentuk siklus leluhur yang tidak valid.`,
          );
        }
        if (visited.has(curr)) continue;
        visited.add(curr);
        for (const p of parentsOf.get(curr) ?? []) {
          queue.push(p);
        }
      }
    }

    const defaultSubtype = relationshipType === 'parent_child' ? 'biological' : 'married';
    const allowedSubtypes = [
      'biological',
      'adoptive',
      'step',
      'guardian',
      'married',
      'divorced',
      'other',
    ];
    const subtype = allowedSubtypes.includes(payload.subtype ?? '')
      ? payload.subtype!
      : defaultSubtype;

    const inserted = await db
      .insert(familyRelationships)
      .values({
        familyTreeId: treeId,
        fromMemberId,
        toMemberId,
        relationshipType,
        subtype,
        startDate: (payload.startDate ?? '').trim().slice(0, 32),
        endDate: (payload.endDate ?? '').trim().slice(0, 32),
        verificationSource: (payload.verificationSource ?? '').trim().slice(0, 160),
        notes: (payload.notes ?? '').trim().slice(0, 500),
        createdBy: userId,
      })
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'CREATE_RELATIONSHIP',
      entityType: 'family_relationship',
      entityId: inserted[0].id,
      summary:
        relationshipType === 'parent_child'
          ? `Menghubungkan ${fromName} sebagai orang tua (${subtype}) dari ${toName}`
          : `Menghubungkan ${fromName} & ${toName} sebagai pasangan (${subtype})`,
    });

    return inserted[0];
  } catch (error) {
    wrapDbError('createRelationship', error);
  }
}

export async function deleteRelationship(
  userId: number,
  actorName: string,
  treeId: number,
  relId: number,
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');
    const deleted = await db
      .delete(familyRelationships)
      .where(
        and(eq(familyRelationships.id, relId), eq(familyRelationships.familyTreeId, treeId)),
      )
      .returning();
    if (deleted.length === 0) throw new AppError(404, 'Relasi tidak ditemukan.');

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'DELETE_RELATIONSHIP',
      entityType: 'family_relationship',
      entityId: relId,
      summary: `Menghapus relasi #${relId} (${deleted[0].relationshipType}) tanpa menghapus profil anggota`,
    });

    return { deleted: true };
  } catch (error) {
    wrapDbError('deleteRelationship', error);
  }
}

export async function createStory(
  userId: number,
  actorName: string,
  treeId: number,
  payload: {
    memberId?: number | null;
    title: string;
    content?: string;
    eventDate?: string;
    mediaUrl?: string;
    mediaCaption?: string;
    mediaType?: 'story' | 'photo' | 'document';
    privacyLevel?: string;
    isHighlighted?: boolean;
  },
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');
    const title = payload.title.trim();
    if (!title) throw new AppError(400, 'Judul cerita/media wajib diisi.');

    const safeMediaUrl = sanitizeSafeUrl(payload.mediaUrl);
    const inserted = await db
      .insert(familyStories)
      .values({
        familyTreeId: treeId,
        memberId: payload.memberId ?? null,
        title: title.slice(0, 160),
        content: (payload.content ?? '').trim().slice(0, 4000),
        eventDate: (payload.eventDate ?? '').trim().slice(0, 32),
        mediaUrl: safeMediaUrl,
        mediaCaption: (payload.mediaCaption ?? '').trim().slice(0, 240),
        mediaType: ['story', 'photo', 'document'].includes(payload.mediaType ?? '')
          ? payload.mediaType!
          : 'story',
        privacyLevel: ['public', 'family', 'private'].includes(payload.privacyLevel ?? '')
          ? payload.privacyLevel!
          : 'family',
        isHighlighted: Boolean(payload.isHighlighted && safeMediaUrl),
        createdBy: userId,
      })
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'CREATE_STORY',
      entityType: 'family_story',
      entityId: inserted[0].id,
      summary: `Menambahkan kenangan/media "${title}"`,
    });

    return inserted[0];
  } catch (error) {
    wrapDbError('createStory', error);
  }
}

export async function toggleStoryHighlight(
  userId: number,
  actorName: string,
  treeId: number,
  storyId: number,
  isHighlighted: boolean,
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');
    const existing = await db
      .select()
      .from(familyStories)
      .where(and(eq(familyStories.id, storyId), eq(familyStories.familyTreeId, treeId)))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Cerita/media tidak ditemukan.');
    if (isHighlighted && !existing[0].mediaUrl) {
      throw new AppError(400, 'Hanya item galeri yang memiliki gambar yang dapat dijadikan highlight.');
    }

    const updated = await db
      .update(familyStories)
      .set({ isHighlighted })
      .where(and(eq(familyStories.id, storyId), eq(familyStories.familyTreeId, treeId)))
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: isHighlighted ? 'HIGHLIGHT_STORY' : 'UNHIGHLIGHT_STORY',
      entityType: 'family_story',
      entityId: storyId,
      summary: `${isHighlighted ? 'Memilih' : 'Menghapus'} "${existing[0].title}" ${isHighlighted ? 'sebagai' : 'dari'} highlight galeri`,
    });

    return updated[0];
  } catch (error) {
    wrapDbError('toggleStoryHighlight', error);
  }
}

export async function deleteStory(
  userId: number,
  actorName: string,
  treeId: number,
  storyId: number,
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');
    const deleted = await db
      .delete(familyStories)
      .where(and(eq(familyStories.id, storyId), eq(familyStories.familyTreeId, treeId)))
      .returning();
    if (deleted.length === 0) throw new AppError(404, 'Cerita/media tidak ditemukan.');

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'DELETE_STORY',
      entityType: 'family_story',
      entityId: storyId,
      summary: `Menghapus cerita/media "${deleted[0].title}"`,
    });
    return { deleted: true };
  } catch (error) {
    wrapDbError('deleteStory', error);
  }
}

export async function inviteTreeCollaborator(
  userId: number,
  actorName: string,
  treeId: number,
  payload: { email: string; role: TreeRole },
) {
  try {
    await assertTreeRole(userId, treeId, 'admin');
    const email = payload.email.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new AppError(400, 'Alamat email tidak valid.');
    }
    const role: TreeRole = ['admin', 'editor', 'viewer'].includes(payload.role)
      ? payload.role
      : 'viewer';

    const existingUser = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const matchedUser = existingUser[0] ?? null;

    const existingEntry = await db
      .select()
      .from(familyTreeMembers)
      .where(
        and(
          eq(familyTreeMembers.familyTreeId, treeId),
          matchedUser
            ? or(
                eq(familyTreeMembers.userId, matchedUser.id),
                eq(familyTreeMembers.invitedEmail, email),
              )
            : eq(familyTreeMembers.invitedEmail, email),
        ),
      )
      .limit(1);

    if (existingEntry.length > 0) {
      if (existingEntry[0].role === 'owner') {
        throw new AppError(400, 'Pemilik pohon tidak dapat diubah perannya di sini.');
      }
      const updated = await db
        .update(familyTreeMembers)
        .set({
          role,
          status: matchedUser ? 'active' : 'invited',
          userId: matchedUser?.id ?? existingEntry[0].userId,
          joinedAt: matchedUser ? new Date() : existingEntry[0].joinedAt,
        })
        .where(eq(familyTreeMembers.id, existingEntry[0].id))
        .returning();

      await logAudit({
        familyTreeId: treeId,
        actorUserId: userId,
        actorName,
        action: 'UPDATE_COLLABORATOR',
        entityType: 'family_tree_member',
        entityId: updated[0].id,
        summary: `Memperbarui peran ${email} menjadi ${role}`,
      });
      return updated[0];
    }

    const inviteToken = crypto.randomBytes(12).toString('hex');
    const inserted = await db
      .insert(familyTreeMembers)
      .values({
        familyTreeId: treeId,
        userId: matchedUser?.id ?? null,
        invitedEmail: email,
        role,
        status: matchedUser ? 'active' : 'invited',
        inviteToken,
        joinedAt: matchedUser ? new Date() : null,
      })
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'INVITE_COLLABORATOR',
      entityType: 'family_tree_member',
      entityId: inserted[0].id,
      summary: `Mengundang ${email} sebagai ${role}`,
    });

    return inserted[0];
  } catch (error) {
    wrapDbError('inviteTreeCollaborator', error);
  }
}

export async function updateCollaboratorRoleOrRevoke(
  userId: number,
  actorName: string,
  treeId: number,
  collabId: number,
  payload: { role?: TreeRole; revoke?: boolean },
) {
  try {
    await assertTreeRole(userId, treeId, 'admin');
    const existing = await db
      .select()
      .from(familyTreeMembers)
      .where(and(eq(familyTreeMembers.id, collabId), eq(familyTreeMembers.familyTreeId, treeId)))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Kontributor tidak ditemukan.');
    if (existing[0].role === 'owner') {
      throw new AppError(400, 'Akses Owner tidak dapat dicabut.');
    }

    const updates: Record<string, unknown> = {};
    if (payload.revoke) {
      updates.status = 'revoked';
    } else if (payload.role && ['admin', 'editor', 'viewer'].includes(payload.role)) {
      updates.role = payload.role;
      if (existing[0].status === 'revoked') {
        updates.status = existing[0].userId ? 'active' : 'invited';
      }
    }

    const updated = await db
      .update(familyTreeMembers)
      .set(updates)
      .where(eq(familyTreeMembers.id, collabId))
      .returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: payload.revoke ? 'REVOKE_ACCESS' : 'UPDATE_ROLE',
      entityType: 'family_tree_member',
      entityId: collabId,
      summary: payload.revoke
        ? `Mencabut akses kontributor #${collabId}`
        : `Mengubah peran kontributor #${collabId} menjadi ${payload.role}`,
    });
    return updated[0];
  } catch (error) {
    wrapDbError('updateCollaboratorRoleOrRevoke', error);
  }
}

export async function bulkImportMembers(
  userId: number,
  actorName: string,
  treeId: number,
  rows: Array<Record<string, unknown>>,
) {
  try {
    await assertTreeRole(userId, treeId, 'editor');
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new AppError(400, 'Tidak ada data anggota untuk diimpor.');
    }
    if (rows.length > 200) {
      throw new AppError(400, 'Maksimal 200 anggota per impor CSV.');
    }

    const toInsert = [];
    for (const r of rows) {
      const fullName = String(r.fullName ?? '').trim();
      if (!fullName) continue;
      const birthDate = String(r.birthDate ?? '').trim();
      const deathDate = String(r.deathDate ?? '').trim();
      if (birthDate && deathDate && deathDate < birthDate) continue;
      toInsert.push({
        familyTreeId: treeId,
        fullName: fullName.slice(0, 140),
        nickname: String(r.nickname ?? '').trim().slice(0, 80),
        gender: ['male', 'female', 'other', ''].includes(String(r.gender ?? ''))
          ? String(r.gender ?? '')
          : '',
        birthDate: birthDate.slice(0, 32),
        birthDateIsEstimated: Boolean(r.birthDateIsEstimated),
        deathDate: deathDate.slice(0, 32),
        deathDateIsEstimated: false,
        isLiving: deathDate ? false : r.isLiving !== false,
        birthPlace: String(r.birthPlace ?? '').trim().slice(0, 120),
        residence: String(r.residence ?? '').trim().slice(0, 120),
        occupation: String(r.occupation ?? '').trim().slice(0, 120),
        education: String(r.education ?? '').trim().slice(0, 120),
        biography: String(r.biography ?? '').trim().slice(0, 2500),
        profilePhotoUrl: '',
        privacyLevel: ['public', 'family', 'private'].includes(String(r.privacyLevel ?? ''))
          ? String(r.privacyLevel)
          : 'family',
        dataStatus: 'confirmed',
        branchName: String(r.branchName ?? '').trim().slice(0, 80),
        notes: 'Diimpor melalui CSV',
        createdBy: userId,
      });
    }

    if (toInsert.length === 0) {
      throw new AppError(400, 'Tidak ada baris valid untuk diimpor.');
    }

    const inserted = await db.insert(familyMembers).values(toInsert).returning();

    await logAudit({
      familyTreeId: treeId,
      actorUserId: userId,
      actorName,
      action: 'IMPORT_CSV',
      entityType: 'family_member',
      entityId: String(inserted.length),
      summary: `Mengimpor ${inserted.length} anggota keluarga dari file CSV`,
    });

    return { importedCount: inserted.length };
  } catch (error) {
    wrapDbError('bulkImportMembers', error);
  }
}

// ============================================================================
// ARISAN KELUARGA MODULE QUERIES & BUSINESS LOGIC (PRD 5.9 & Rules 14-20)
// ============================================================================

async function getArisanRole(userId: number, groupId: number): Promise<ArisanRole | null> {
  const gRows = await db.select().from(arisanGroups).where(eq(arisanGroups.id, groupId)).limit(1);
  if (gRows.length === 0) return null;
  if (gRows[0].ownerId === userId) return 'ketua';

  const mRows = await db
    .select()
    .from(arisanMembers)
    .where(and(eq(arisanMembers.groupId, groupId), eq(arisanMembers.userId, userId)))
    .limit(1);
  if (mRows.length > 0) return mRows[0].role as ArisanRole;

  if (gRows[0].familyTreeId) {
    const treeRole = await getTreeRole(userId, gRows[0].familyTreeId);
    if (treeRole === 'owner' || treeRole === 'admin') return 'ketua';
    if (treeRole) return 'anggota';
  }
  return null;
}

async function assertArisanManager(userId: number, groupId: number): Promise<ArisanRole> {
  const role = await getArisanRole(userId, groupId);
  if (!role) throw new AppError(403, 'Anda tidak memiliki akses ke kelompok arisan ini.');
  if (role === 'anggota') {
    throw new AppError(
      403,
      'Hanya Ketua atau Bendahara yang berwenang mencatat transaksi dan mengubah pengaturan arisan.',
    );
  }
  return role;
}

export async function listArisanGroups(userId: number): Promise<ArisanGroupSummary[]> {
  try {
    const userTrees = await listUserTrees(userId);
    const accessibleTreeIds = userTrees.map((t) => t.id);
    const treeNameById = new Map(userTrees.map((t) => [t.id, t.name]));

    const memberGroupIdsRows = await db
      .select({ groupId: arisanMembers.groupId })
      .from(arisanMembers)
      .where(eq(arisanMembers.userId, userId));
    const memberGroupIds = memberGroupIdsRows.map((r) => r.groupId);

    const conditions = [eq(arisanGroups.ownerId, userId)];
    if (accessibleTreeIds.length > 0) {
      conditions.push(inArray(arisanGroups.familyTreeId, accessibleTreeIds));
    }
    if (memberGroupIds.length > 0) {
      conditions.push(inArray(arisanGroups.id, memberGroupIds));
    }

    const groups = await db
      .select()
      .from(arisanGroups)
      .where(or(...conditions))
      .orderBy(desc(arisanGroups.createdAt));

    if (groups.length === 0) return [];
    const groupIds = groups.map((g) => g.id);

    const [allMembers, allPeriods, allPayments, allCash] = await Promise.all([
      db.select().from(arisanMembers).where(inArray(arisanMembers.groupId, groupIds)),
      db.select().from(arisanPeriods).where(inArray(arisanPeriods.groupId, groupIds)),
      db
        .select()
        .from(arisanPayments)
        .where(and(inArray(arisanPayments.groupId, groupIds), eq(arisanPayments.isReversed, false))),
      db
        .select()
        .from(arisanCashTransactions)
        .where(inArray(arisanCashTransactions.groupId, groupIds)),
    ]);

    const summaries: ArisanGroupSummary[] = [];
    for (const g of groups) {
      const gMembers = allMembers.filter((m) => m.groupId === g.id && m.status === 'active');
      const gPeriods = allPeriods.filter((p) => p.groupId === g.id);
      const gPayments = allPayments.filter((p) => p.groupId === g.id);
      const gCash = allCash.filter((c) => c.groupId === g.id);

      const cashBalance = gCash.reduce((sum, tx) => sum + tx.signedDelta, 0);
      const latestPeriod = gPeriods.sort((a, b) => b.periodNumber - a.periodNumber)[0];
      let paidRate = 0;
      if (latestPeriod && gMembers.length > 0) {
        const paidMemberIds = new Set(
          gPayments
            .filter((p) => p.periodId === latestPeriod.id && p.status === 'paid')
            .map((p) => p.arisanMemberId),
        );
        paidRate = Math.round((paidMemberIds.size / gMembers.length) * 100);
      }

      const myRole = (await getArisanRole(userId, g.id)) ?? 'anggota';

      summaries.push({
        id: g.id,
        familyTreeId: g.familyTreeId,
        familyTreeName: g.familyTreeId ? (treeNameById.get(g.familyTreeId) ?? null) : null,
        ownerId: g.ownerId,
        name: g.name,
        description: g.description,
        contributionAmount: g.contributionAmount,
        currency: g.currency,
        frequency: g.frequency as ArisanGroupSummary['frequency'],
        dueDay: g.dueDay,
        penaltyEnabled: g.penaltyEnabled,
        penaltyAmount: g.penaltyAmount,
        drawMethod: g.drawMethod as ArisanGroupSummary['drawMethod'],
        rules: g.rules,
        status: g.status as 'active' | 'archived',
        createdAt: g.createdAt.toISOString(),
        myRole,
        participantCount: gMembers.length,
        periodCount: gPeriods.length,
        paidRate,
        cashBalance,
      });
    }

    return summaries;
  } catch (error) {
    wrapDbError('listArisanGroups', error);
  }
}

export async function createArisanGroup(
  userId: number,
  actorName: string,
  payload: {
    familyTreeId?: number | null;
    name: string;
    description?: string;
    contributionAmount: number;
    frequency?: string;
    dueDay?: number;
    penaltyEnabled?: boolean;
    penaltyAmount?: number;
    drawMethod?: string;
    rules?: string;
  },
) {
  try {
    const name = payload.name.trim();
    if (!name) throw new AppError(400, 'Nama kelompok arisan wajib diisi.');
    const contributionAmount = Number(payload.contributionAmount);
    if (!Number.isFinite(contributionAmount) || contributionAmount <= 0) {
      throw new AppError(400, 'Nominal iuran harus lebih besar dari Rp 0.');
    }

    let familyTreeId: number | null = null;
    if (payload.familyTreeId) {
      await assertTreeRole(userId, Number(payload.familyTreeId), 'admin');
      familyTreeId = Number(payload.familyTreeId);
    }

    const frequency = ['monthly', 'biweekly', 'weekly'].includes(payload.frequency ?? '')
      ? payload.frequency!
      : 'monthly';
    const drawMethod = ['lottery', 'sequence', 'consensus', 'manual'].includes(
      payload.drawMethod ?? '',
    )
      ? payload.drawMethod!
      : 'lottery';
    const dueDay = Math.min(28, Math.max(1, Number(payload.dueDay) || 10));
    const penaltyEnabled = Boolean(payload.penaltyEnabled);
    const penaltyAmount = penaltyEnabled ? Math.max(0, Number(payload.penaltyAmount) || 0) : 0;

    const inserted = await db
      .insert(arisanGroups)
      .values({
        familyTreeId,
        ownerId: userId,
        name: name.slice(0, 140),
        description: (payload.description ?? '').trim().slice(0, 500),
        contributionAmount: Math.round(contributionAmount),
        currency: 'IDR',
        frequency,
        dueDay,
        penaltyEnabled,
        penaltyAmount: Math.round(penaltyAmount),
        drawMethod,
        rules: (payload.rules ?? '').trim().slice(0, 1500),
        status: 'active',
      })
      .returning();

    const group = inserted[0];

    // Add creator as Ketua automatically
    await db.insert(arisanMembers).values({
      groupId: group.id,
      userId,
      displayName: actorName,
      role: 'ketua',
      sequenceNumber: 1,
      status: 'active',
    });

    // Create initial Period 1 automatically
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(dueDay).padStart(2, '0');
    await db.insert(arisanPeriods).values({
      groupId: group.id,
      periodNumber: 1,
      title: `Periode 1 (${mm}/${yyyy})`,
      dueDate: `${yyyy}-${mm}-${dd}`,
      meetingDate: `${yyyy}-${mm}-${dd}`,
      contributionAmount: group.contributionAmount,
      status: 'open',
    });

    await logAudit({
      familyTreeId,
      arisanGroupId: group.id,
      actorUserId: userId,
      actorName,
      action: 'CREATE_ARISAN_GROUP',
      entityType: 'arisan_group',
      entityId: group.id,
      summary: `Membuat kelompok arisan "${group.name}" dengan iuran Rp ${group.contributionAmount.toLocaleString('id-ID')}`,
    });

    return group;
  } catch (error) {
    wrapDbError('createArisanGroup', error);
  }
}

export async function getArisanGroupDetail(
  userId: number,
  groupId: number,
): Promise<ArisanGroupDetail> {
  try {
    const role = await getArisanRole(userId, groupId);
    if (!role) throw new AppError(403, 'Anda tidak memiliki akses ke kelompok arisan ini.');

    const gRows = await db.select().from(arisanGroups).where(eq(arisanGroups.id, groupId)).limit(1);
    if (gRows.length === 0) throw new AppError(404, 'Kelompok arisan tidak ditemukan.');
    const g = gRows[0];

    let familyTreeName: string | null = null;
    if (g.familyTreeId) {
      const tRows = await db
        .select({ name: familyTrees.name })
        .from(familyTrees)
        .where(eq(familyTrees.id, g.familyTreeId))
        .limit(1);
      familyTreeName = tRows[0]?.name ?? null;
    }

    const [membersRows, periodsRows, paymentsRows, txRows, logsRows] = await Promise.all([
      db
        .select()
        .from(arisanMembers)
        .where(eq(arisanMembers.groupId, groupId))
        .orderBy(arisanMembers.sequenceNumber, arisanMembers.id),
      db
        .select()
        .from(arisanPeriods)
        .where(eq(arisanPeriods.groupId, groupId))
        .orderBy(desc(arisanPeriods.periodNumber)),
      db
        .select()
        .from(arisanPayments)
        .where(eq(arisanPayments.groupId, groupId))
        .orderBy(desc(arisanPayments.createdAt)),
      db
        .select()
        .from(arisanCashTransactions)
        .where(eq(arisanCashTransactions.groupId, groupId))
        .orderBy(desc(arisanCashTransactions.transactionDate), desc(arisanCashTransactions.id)),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.arisanGroupId, groupId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50),
    ]);

    const cashBalance = txRows.reduce((acc, tx) => acc + tx.signedDelta, 0);
    const activeMembers = membersRows.filter((m) => m.status === 'active');
    const latestPeriod = periodsRows[0];
    let paidRate = 0;
    if (latestPeriod && activeMembers.length > 0) {
      const paidSet = new Set(
        paymentsRows
          .filter((p) => !p.isReversed && p.periodId === latestPeriod.id && p.status === 'paid')
          .map((p) => p.arisanMemberId),
      );
      paidRate = Math.round((paidSet.size / activeMembers.length) * 100);
    }

    return {
      group: {
        id: g.id,
        familyTreeId: g.familyTreeId,
        familyTreeName,
        ownerId: g.ownerId,
        name: g.name,
        description: g.description,
        contributionAmount: g.contributionAmount,
        currency: g.currency,
        frequency: g.frequency as ArisanGroupSummary['frequency'],
        dueDay: g.dueDay,
        penaltyEnabled: g.penaltyEnabled,
        penaltyAmount: g.penaltyAmount,
        drawMethod: g.drawMethod as ArisanGroupSummary['drawMethod'],
        rules: g.rules,
        status: g.status as 'active' | 'archived',
        createdAt: g.createdAt.toISOString(),
        myRole: role,
        participantCount: activeMembers.length,
        periodCount: periodsRows.length,
        paidRate,
        cashBalance,
      },
      members: membersRows.map((m) => ({
        id: m.id,
        groupId: m.groupId,
        familyMemberId: m.familyMemberId,
        userId: m.userId,
        displayName: m.displayName,
        contactNote: m.contactNote,
        role: m.role as ArisanRole,
        sequenceNumber: m.sequenceNumber,
        status: m.status as 'active' | 'inactive',
        joinedAt: m.joinedAt.toISOString(),
      })),
      periods: periodsRows.map((p) => ({
        id: p.id,
        groupId: p.groupId,
        periodNumber: p.periodNumber,
        title: p.title,
        dueDate: p.dueDate,
        meetingDate: p.meetingDate,
        contributionAmount: p.contributionAmount,
        status: p.status as 'open' | 'closed',
        winnerMemberId: p.winnerMemberId,
        payoutAmount: p.payoutAmount,
        drawMethodUsed: p.drawMethodUsed,
        drawExecutedBy: p.drawExecutedBy,
        drawExecutedAt: p.drawExecutedAt ? p.drawExecutedAt.toISOString() : null,
        drawNotes: p.drawNotes,
        createdAt: p.createdAt.toISOString(),
      })),
      payments: paymentsRows.map((p) => ({
        id: p.id,
        groupId: p.groupId,
        periodId: p.periodId,
        arisanMemberId: p.arisanMemberId,
        amount: p.amount,
        penaltyPaid: p.penaltyPaid,
        paidAt: p.paidAt,
        method: p.method as 'transfer' | 'tunai' | 'ewallet',
        status: p.status as 'paid' | 'partial' | 'unpaid' | 'late',
        isOverpayment: p.isOverpayment,
        proofUrl: p.proofUrl,
        notes: p.notes,
        verifiedBy: p.verifiedBy,
        isReversed: p.isReversed,
        reversalReason: p.reversalReason,
        createdAt: p.createdAt.toISOString(),
      })),
      transactions: txRows.map((t) => ({
        id: t.id,
        groupId: t.groupId,
        type: t.type as 'income' | 'expense' | 'adjustment',
        category: t.category,
        amount: t.amount,
        signedDelta: t.signedDelta,
        transactionDate: t.transactionDate,
        description: t.description,
        referencePaymentId: t.referencePaymentId,
        recordedBy: t.recordedBy,
        createdAt: t.createdAt.toISOString(),
      })),
      auditLogs: logsRows.map((l) => ({
        id: l.id,
        familyTreeId: l.familyTreeId,
        arisanGroupId: l.arisanGroupId,
        actorName: l.actorName,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        summary: l.summary,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    wrapDbError('getArisanGroupDetail', error);
  }
}

export async function addArisanMember(
  userId: number,
  actorName: string,
  groupId: number,
  payload: {
    displayName: string;
    familyMemberId?: number | null;
    role?: ArisanRole;
    contactNote?: string;
  },
) {
  try {
    await assertArisanManager(userId, groupId);
    const displayName = payload.displayName.trim();
    if (!displayName) throw new AppError(400, 'Nama peserta arisan wajib diisi.');

    const currentMembers = await db
      .select()
      .from(arisanMembers)
      .where(eq(arisanMembers.groupId, groupId));
    const nextSeq = currentMembers.reduce((max, m) => Math.max(max, m.sequenceNumber), 0) + 1;

    const role: ArisanRole = ['ketua', 'bendahara', 'anggota'].includes(payload.role ?? '')
      ? payload.role!
      : 'anggota';

    const inserted = await db
      .insert(arisanMembers)
      .values({
        groupId,
        familyMemberId: payload.familyMemberId ?? null,
        displayName: displayName.slice(0, 120),
        contactNote: (payload.contactNote ?? '').trim().slice(0, 160),
        role,
        sequenceNumber: nextSeq,
        status: 'active',
      })
      .returning();

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'ADD_ARISAN_MEMBER',
      entityType: 'arisan_member',
      entityId: inserted[0].id,
      summary: `Menambahkan peserta "${displayName}" (${role}, nomor urut ${nextSeq})`,
    });

    return inserted[0];
  } catch (error) {
    wrapDbError('addArisanMember', error);
  }
}

export async function createArisanPeriod(
  userId: number,
  actorName: string,
  groupId: number,
  payload: { title: string; dueDate: string; meetingDate?: string; contributionAmount?: number },
) {
  try {
    await assertArisanManager(userId, groupId);
    const gRows = await db.select().from(arisanGroups).where(eq(arisanGroups.id, groupId)).limit(1);
    if (gRows.length === 0) throw new AppError(404, 'Kelompok arisan tidak ditemukan.');

    const existingPeriods = await db
      .select()
      .from(arisanPeriods)
      .where(eq(arisanPeriods.groupId, groupId));
    const nextNum = existingPeriods.reduce((m, p) => Math.max(m, p.periodNumber), 0) + 1;

    const amount = Number(payload.contributionAmount ?? gRows[0].contributionAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, 'Nominal iuran periode harus lebih besar dari Rp 0.');
    }

    const title = payload.title.trim() || `Periode ${nextNum}`;
    const dueDate = payload.dueDate.trim();
    if (!dueDate) throw new AppError(400, 'Tanggal jatuh tempo periode wajib diisi.');

    const inserted = await db
      .insert(arisanPeriods)
      .values({
        groupId,
        periodNumber: nextNum,
        title: title.slice(0, 120),
        dueDate: dueDate.slice(0, 32),
        meetingDate: (payload.meetingDate ?? dueDate).trim().slice(0, 32),
        contributionAmount: Math.round(amount),
        status: 'open',
      })
      .returning();

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'CREATE_ARISAN_PERIOD',
      entityType: 'arisan_period',
      entityId: inserted[0].id,
      summary: `Membuka periode baru "${title}" (jatuh tempo ${dueDate})`,
    });

    return inserted[0];
  } catch (error) {
    wrapDbError('createArisanPeriod', error);
  }
}

export async function recordArisanPayment(
  userId: number,
  actorName: string,
  groupId: number,
  payload: {
    periodId: number;
    arisanMemberId: number;
    amount: number;
    penaltyPaid?: number;
    paidAt: string;
    method: 'transfer' | 'tunai' | 'ewallet';
    proofUrl?: string;
    notes?: string;
  },
) {
  try {
    await assertArisanManager(userId, groupId);

    const amount = Math.round(Number(payload.amount));
    const penaltyPaid = Math.max(0, Math.round(Number(payload.penaltyPaid ?? 0)));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, 'Nominal pembayaran harus lebih besar dari Rp 0.');
    }

    const [periodRows, memberRows] = await Promise.all([
      db
        .select()
        .from(arisanPeriods)
        .where(and(eq(arisanPeriods.id, payload.periodId), eq(arisanPeriods.groupId, groupId)))
        .limit(1),
      db
        .select()
        .from(arisanMembers)
        .where(
          and(eq(arisanMembers.id, payload.arisanMemberId), eq(arisanMembers.groupId, groupId)),
        )
        .limit(1),
    ]);
    if (periodRows.length === 0) throw new AppError(404, 'Periode arisan tidak ditemukan.');
    if (memberRows.length === 0) throw new AppError(404, 'Peserta arisan tidak ditemukan.');

    const period = periodRows[0];
    const member = memberRows[0];

    const existingActivePayments = await db
      .select()
      .from(arisanPayments)
      .where(
        and(
          eq(arisanPayments.groupId, groupId),
          eq(arisanPayments.periodId, period.id),
          eq(arisanPayments.arisanMemberId, member.id),
          eq(arisanPayments.isReversed, false),
        ),
      );
    const prevSum = existingActivePayments.reduce((s, p) => s + p.amount, 0);
    const newTotal = prevSum + amount;

    const isOverpayment = newTotal > period.contributionAmount;
    const paidAt = (payload.paidAt || new Date().toISOString().slice(0, 10)).slice(0, 32);
    const isLate = paidAt > period.dueDate;
    const status =
      newTotal >= period.contributionAmount ? (isLate ? 'late' : 'paid') : 'partial';

    const method = ['transfer', 'tunai', 'ewallet'].includes(payload.method)
      ? payload.method
      : 'transfer';

    const inserted = await db
      .insert(arisanPayments)
      .values({
        groupId,
        periodId: period.id,
        arisanMemberId: member.id,
        amount,
        penaltyPaid,
        paidAt,
        method,
        status,
        isOverpayment,
        proofUrl: sanitizeSafeUrl(payload.proofUrl),
        notes: (payload.notes ?? '').trim().slice(0, 500),
        verifiedBy: actorName,
      })
      .returning();

    const payment = inserted[0];

    // Record automatic income entry in cash ledger (Rule 17 & 18)
    const totalCashIn = amount + penaltyPaid;
    await db.insert(arisanCashTransactions).values({
      groupId,
      type: 'income',
      category: penaltyPaid > 0 ? 'Iuran + Denda' : 'Iuran Arisan',
      amount: totalCashIn,
      signedDelta: totalCashIn,
      transactionDate: paidAt,
      description: `Pembayaran ${member.displayName} (${period.title})${isOverpayment ? ' [Kelebihan Bayar/Titipan]' : ''}`,
      referencePaymentId: payment.id,
      recordedBy: actorName,
    });

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'RECORD_PAYMENT',
      entityType: 'arisan_payment',
      entityId: payment.id,
      summary: `Mencatat iuran ${member.displayName} sebesar Rp ${amount.toLocaleString('id-ID')} (${period.title}, status: ${status})`,
    });

    return payment;
  } catch (error) {
    wrapDbError('recordArisanPayment', error);
  }
}

/**
 * Reverses a verified payment with audit trail & offsetting ledger transaction (Rule 20 & PRD 5.9).
 */
export async function reverseArisanPayment(
  userId: number,
  actorName: string,
  groupId: number,
  paymentId: number,
  reason: string,
) {
  try {
    await assertArisanManager(userId, groupId);
    const cleanReason = reason.trim();
    if (!cleanReason) {
      throw new AppError(400, 'Alasan koreksi/pembatalan pembayaran wajib diisi.');
    }

    const rows = await db
      .select()
      .from(arisanPayments)
      .where(and(eq(arisanPayments.id, paymentId), eq(arisanPayments.groupId, groupId)))
      .limit(1);
    if (rows.length === 0) throw new AppError(404, 'Catatan pembayaran tidak ditemukan.');
    const payment = rows[0];
    if (payment.isReversed) {
      throw new AppError(400, 'Pembayaran ini sudah dibatalkan sebelumnya.');
    }

    await db
      .update(arisanPayments)
      .set({ isReversed: true, reversalReason: cleanReason.slice(0, 300) })
      .where(eq(arisanPayments.id, paymentId));

    const totalOffset = payment.amount + payment.penaltyPaid;
    await db.insert(arisanCashTransactions).values({
      groupId,
      type: 'adjustment',
      category: 'Koreksi Pembayaran',
      amount: totalOffset,
      signedDelta: -totalOffset,
      transactionDate: new Date().toISOString().slice(0, 10),
      description: `Pembatalan pembayaran #${payment.id}: ${cleanReason}`,
      referencePaymentId: payment.id,
      recordedBy: actorName,
    });

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'REVERSE_PAYMENT',
      entityType: 'arisan_payment',
      entityId: paymentId,
      summary: `Membatalkan/koreksi pembayaran #${paymentId} (Rp ${totalOffset.toLocaleString('id-ID')}) — Alasan: ${cleanReason}`,
    });

    return { reversed: true };
  } catch (error) {
    wrapDbError('reverseArisanPayment', error);
  }
}

export async function createCashTransaction(
  userId: number,
  actorName: string,
  groupId: number,
  payload: {
    type: 'income' | 'expense' | 'adjustment';
    category: string;
    amount: number;
    adjustmentDirection?: 'add' | 'subtract';
    transactionDate: string;
    description: string;
  },
) {
  try {
    await assertArisanManager(userId, groupId);
    const amount = Math.round(Number(payload.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, 'Nominal transaksi harus lebih besar dari Rp 0.');
    }
    if (!['income', 'expense', 'adjustment'].includes(payload.type)) {
      throw new AppError(400, 'Jenis transaksi tidak valid.');
    }
    const category = payload.category.trim();
    const description = payload.description.trim();
    if (!category || !description) {
      throw new AppError(400, 'Kategori dan keterangan/alasan transaksi wajib diisi.');
    }

    const signedDelta =
      payload.type === 'income'
        ? amount
        : payload.type === 'expense'
          ? -amount
          : payload.adjustmentDirection === 'subtract'
            ? -amount
            : amount;

    const inserted = await db
      .insert(arisanCashTransactions)
      .values({
        groupId,
        type: payload.type,
        category: category.slice(0, 80),
        amount,
        signedDelta,
        transactionDate: (payload.transactionDate || new Date().toISOString().slice(0, 10)).slice(
          0,
          32,
        ),
        description: description.slice(0, 400),
        recordedBy: actorName,
      })
      .returning();

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'CREATE_CASH_TRANSACTION',
      entityType: 'arisan_cash_transaction',
      entityId: inserted[0].id,
      summary: `Mencatat kas (${payload.type}) ${category} Rp ${amount.toLocaleString('id-ID')}: ${description}`,
    });

    return inserted[0];
  } catch (error) {
    wrapDbError('createCashTransaction', error);
  }
}

export async function assignArisanWinner(
  userId: number,
  actorName: string,
  groupId: number,
  periodId: number,
  payload: {
    method: 'lottery' | 'sequence' | 'consensus' | 'manual';
    winnerMemberId?: number;
    payoutAmount?: number;
    confirmDuplicateWinner?: boolean;
    recordCashPayout?: boolean;
    drawNotes?: string;
  },
) {
  try {
    await assertArisanManager(userId, groupId);

    const [periodRows, membersRows, allPeriods] = await Promise.all([
      db
        .select()
        .from(arisanPeriods)
        .where(and(eq(arisanPeriods.id, periodId), eq(arisanPeriods.groupId, groupId)))
        .limit(1),
      db
        .select()
        .from(arisanMembers)
        .where(and(eq(arisanMembers.groupId, groupId), eq(arisanMembers.status, 'active')))
        .orderBy(arisanMembers.sequenceNumber),
      db.select().from(arisanPeriods).where(eq(arisanPeriods.groupId, groupId)),
    ]);

    if (periodRows.length === 0) throw new AppError(404, 'Periode arisan tidak ditemukan.');
    if (membersRows.length === 0) throw new AppError(400, 'Belum ada peserta aktif di kelompok ini.');

    const period = periodRows[0];
    const priorWinnerIds = new Set(
      allPeriods
        .filter((p) => p.id !== periodId && p.winnerMemberId !== null)
        .map((p) => p.winnerMemberId!),
    );

    const eligibleMembers = membersRows.filter((m) => !priorWinnerIds.has(m.id));
    let selectedMember;

    if (payload.method === 'lottery') {
      const pool = eligibleMembers.length > 0 ? eligibleMembers : membersRows;
      if (eligibleMembers.length === 0 && !payload.confirmDuplicateWinner) {
        throw new AppError(
          409,
          'Seluruh peserta aktif sudah pernah menerima arisan. Konfirmasi jika ingin mengundi ulang semua peserta.',
        );
      }
      const randomIndex = crypto.randomInt(0, pool.length);
      selectedMember = pool[randomIndex];
    } else if (payload.method === 'sequence') {
      selectedMember = eligibleMembers[0] ?? membersRows[0];
      if (priorWinnerIds.has(selectedMember.id) && !payload.confirmDuplicateWinner) {
        throw new AppError(
          409,
          'Seluruh peserta pada daftar urut sudah pernah menerima arisan. Konfirmasi untuk siklus baru.',
        );
      }
    } else {
      selectedMember = membersRows.find((m) => m.id === Number(payload.winnerMemberId));
      if (!selectedMember) {
        throw new AppError(400, 'Pilih peserta penerima arisan yang valid.');
      }
      if (priorWinnerIds.has(selectedMember.id) && !payload.confirmDuplicateWinner) {
        throw new AppError(
          409,
          `${selectedMember.displayName} sudah pernah menjadi penerima pada periode sebelumnya. Centang konfirmasi penerima berulang jika sesuai aturan kelompok.`,
        );
      }
    }

    const defaultPayout = period.contributionAmount * membersRows.length;
    const payoutAmount = Math.max(0, Math.round(Number(payload.payoutAmount ?? defaultPayout)));

    const updated = await db
      .update(arisanPeriods)
      .set({
        winnerMemberId: selectedMember.id,
        payoutAmount,
        drawMethodUsed: payload.method,
        drawExecutedBy: actorName,
        drawExecutedAt: new Date(),
        drawNotes: (payload.drawNotes ?? '').trim().slice(0, 400),
        status: 'closed',
      })
      .where(eq(arisanPeriods.id, periodId))
      .returning();

    if (payload.recordCashPayout !== false && payoutAmount > 0) {
      await db.insert(arisanCashTransactions).values({
        groupId,
        type: 'expense',
        category: 'Penyaluran Arisan',
        amount: payoutAmount,
        signedDelta: -payoutAmount,
        transactionDate: new Date().toISOString().slice(0, 10),
        description: `Penyaluran arisan ${period.title} kepada ${selectedMember.displayName} (metode: ${payload.method})`,
        recordedBy: actorName,
      });
    }

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'ASSIGN_WINNER',
      entityType: 'arisan_period',
      entityId: periodId,
      summary: `Menetapkan penerima ${period.title}: ${selectedMember.displayName} (Rp ${payoutAmount.toLocaleString('id-ID')}, metode ${payload.method})`,
    });

    return { period: updated[0], winner: selectedMember };
  } catch (error) {
    wrapDbError('assignArisanWinner', error);
  }
}

export async function archiveArisanGroup(userId: number, actorName: string, groupId: number) {
  try {
    await assertArisanManager(userId, groupId);
    const updated = await db
      .update(arisanGroups)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(arisanGroups.id, groupId))
      .returning();
    if (updated.length === 0) throw new AppError(404, 'Kelompok arisan tidak ditemukan.');

    await logAudit({
      arisanGroupId: groupId,
      actorUserId: userId,
      actorName,
      action: 'ARCHIVE_ARISAN_GROUP',
      entityType: 'arisan_group',
      entityId: groupId,
      summary: `Menutup/mengarsipkan kelompok arisan "${updated[0].name}"`,
    });
    return { archived: true };
  } catch (error) {
    wrapDbError('archiveArisanGroup', error);
  }
}

export async function listRecentActivity(userId: number) {
  try {
    const trees = await listUserTrees(userId);
    const groups = await listArisanGroups(userId);
    const treeIds = trees.map((t) => t.id);
    const groupIds = groups.map((g) => g.id);

    if (treeIds.length === 0 && groupIds.length === 0) return [];
    const conditions = [];
    if (treeIds.length > 0) conditions.push(inArray(auditLogs.familyTreeId, treeIds));
    if (groupIds.length > 0) conditions.push(inArray(auditLogs.arisanGroupId, groupIds));

    const rows = await db
      .select()
      .from(auditLogs)
      .where(or(...conditions))
      .orderBy(desc(auditLogs.createdAt))
      .limit(25);

    return rows.map((l) => ({
      id: l.id,
      familyTreeId: l.familyTreeId,
      arisanGroupId: l.arisanGroupId,
      actorName: l.actorName,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      summary: l.summary,
      createdAt: l.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listRecentActivity', error);
  }
}

/**
 * One-click realistic 3-generation Indonesian family tree + Arisan Trah starter workspace
 * stored in real PostgreSQL for immediate exploration.
 */
export async function seedSampleFamilyWorkspace(userId: number, actorName: string) {
  try {
    const tree = await createFamilyTree(userId, actorName, {
      name: 'Keluarga Besar Santoso',
      description:
        'Arsip silsilah lintas generasi Trah R. Bambang Santoso & Ibu Hj. Rahmawati dari Yogyakarta hingga Jakarta dan Bandung.',
      visibility: 'members',
    });

    const sampleMembers = [
      {
        fullName: 'R. Bambang Santoso',
        nickname: 'Eyang Kakung',
        gender: 'male',
        birthDate: '1942-05-14',
        deathDate: '2016-11-03',
        isLiving: false,
        birthPlace: 'Yogyakarta',
        residence: 'Sleman',
        occupation: 'Kepala Sekolah SMP',
        education: 'IKIP Yogyakarta',
        branchName: 'Cabang Utama',
        biography:
          'Pendiri keluarga besar Santoso. Dikenal ramah, gemar menulis catatan keluarga, dan rutin mengadakan pertemuan Syawalan setiap tahun.',
      },
      {
        fullName: 'Hj. Rahmawati Putri',
        nickname: 'Eyang Putri',
        gender: 'female',
        birthDate: '1946-09-21',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Solo',
        residence: 'Yogyakarta',
        occupation: 'Pensiunan Bidan',
        education: 'Sekolah Kebidanan Solo',
        branchName: 'Cabang Utama',
        biography:
          'Menjaga resep masakan tradisional keluarga dan menjadi pusat berkumpul anak cucu setiap Lebaran.',
      },
      {
        fullName: 'Hendra Santoso',
        nickname: 'Pak Hendra',
        gender: 'male',
        birthDate: '1970-02-11',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Yogyakarta',
        residence: 'Jakarta Selatan',
        occupation: 'Arsitek Sipil',
        education: 'S1 Teknik Arsitektur UGM',
        branchName: 'Cabang Jakarta',
        biography: 'Anak pertama dari keluarga besar Santoso, aktif mengoordinasikan arisan keluarga.',
      },
      {
        fullName: 'Dewi Lestari',
        nickname: 'Bu Dewi',
        gender: 'female',
        birthDate: '1973-07-08',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Bandung',
        residence: 'Jakarta Selatan',
        occupation: 'Dosen Akuntansi',
        education: 'S2 Manajemen UI',
        branchName: 'Cabang Jakarta',
        biography: 'Bendahara Arisan Trah Santoso sejak 2021.',
      },
      {
        fullName: 'Siti Nurhaliza Santoso',
        nickname: 'Tante Nuri',
        gender: 'female',
        birthDate: '1974-11-29',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Yogyakarta',
        residence: 'Bandung',
        occupation: 'Apoteker',
        education: 'S1 Farmasi ITB',
        branchName: 'Cabang Bandung',
        biography: 'Anak kedua Eyang Bambang, mengelola apotek keluarga di Bandung.',
      },
      {
        fullName: 'Agus Setiawan',
        nickname: 'Om Agus',
        gender: 'male',
        birthDate: '1972-04-18',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Semarang',
        residence: 'Bandung',
        occupation: 'Wiraswasta Kuliner',
        education: 'S1 Ekonomi Undip',
        branchName: 'Cabang Bandung',
        biography: 'Pasangan dari Tante Nuri.',
      },
      {
        fullName: 'Rizki Pratama Santoso',
        nickname: 'Rizki',
        gender: 'male',
        birthDate: '1997-08-19',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Jakarta',
        residence: 'Jakarta Selatan',
        occupation: 'Software Engineer',
        education: 'S1 Informatika',
        branchName: 'Cabang Jakarta',
        biography: 'Inisiator digitalisasi silsilah dan arsip foto keluarga besar Santoso.',
      },
      {
        fullName: 'Nadia Aulia Santoso',
        nickname: 'Nadia',
        gender: 'female',
        birthDate: '2001-03-12',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Jakarta',
        residence: 'Jakarta Selatan',
        occupation: 'Desainer Produk',
        education: 'S1 DKV',
        branchName: 'Cabang Jakarta',
        biography: 'Adik kandung Rizki, bertanggung jawab mendokumentasikan album foto keluarga.',
      },
      {
        fullName: 'Fajar Ramadhan Setiawan',
        nickname: 'Fajar',
        gender: 'male',
        birthDate: '2000-12-05',
        deathDate: '',
        isLiving: true,
        birthPlace: 'Bandung',
        residence: 'Bandung',
        occupation: 'Dokter Umum',
        education: 'Profesi Dokter Unpad',
        branchName: 'Cabang Bandung',
        biography: 'Anak pertama dari keluarga Bandung.',
      },
    ];

    const insertedMembers = await db
      .insert(familyMembers)
      .values(
        sampleMembers.map((m) => ({
          familyTreeId: tree.id,
          ...m,
          birthDateIsEstimated: false,
          deathDateIsEstimated: false,
          profilePhotoUrl: '',
          privacyLevel: 'family',
          dataStatus: 'confirmed',
          notes: '',
          createdBy: userId,
        })),
      )
      .returning();

    const byName = new Map(insertedMembers.map((m) => [m.fullName, m.id]));
    const bambang = byName.get('R. Bambang Santoso')!;
    const rahma = byName.get('Hj. Rahmawati Putri')!;
    const hendra = byName.get('Hendra Santoso')!;
    const dewi = byName.get('Dewi Lestari')!;
    const nuri = byName.get('Siti Nurhaliza Santoso')!;
    const agus = byName.get('Agus Setiawan')!;
    const rizki = byName.get('Rizki Pratama Santoso')!;
    const nadia = byName.get('Nadia Aulia Santoso')!;
    const fajar = byName.get('Fajar Ramadhan Setiawan')!;

    await db.insert(familyRelationships).values([
      {
        familyTreeId: tree.id,
        fromMemberId: bambang,
        toMemberId: rahma,
        relationshipType: 'partner',
        subtype: 'married',
        startDate: '1968-06-15',
        verificationSource: 'Buku Nikah Keluarga',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: bambang,
        toMemberId: hendra,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: rahma,
        toMemberId: hendra,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: bambang,
        toMemberId: nuri,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: rahma,
        toMemberId: nuri,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: hendra,
        toMemberId: dewi,
        relationshipType: 'partner',
        subtype: 'married',
        startDate: '1996-04-20',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: nuri,
        toMemberId: agus,
        relationshipType: 'partner',
        subtype: 'married',
        startDate: '1999-09-10',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: hendra,
        toMemberId: rizki,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: dewi,
        toMemberId: rizki,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: hendra,
        toMemberId: nadia,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: dewi,
        toMemberId: nadia,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: nuri,
        toMemberId: fajar,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        fromMemberId: agus,
        toMemberId: fajar,
        relationshipType: 'parent_child',
        subtype: 'biological',
        createdBy: userId,
      },
    ]);

    await db.insert(familyStories).values([
      {
        familyTreeId: tree.id,
        memberId: bambang,
        title: 'Reuni Syawalan Pertama di Rumah Sleman',
        content:
          'Pada tahun 2008, seluruh cabang keluarga dari Jakarta, Bandung, dan Yogyakarta berkumpul bersama di pendopo rumah Eyang Bambang untuk pertama kalinya menuliskan silsilah di atas kertas besar.',
        eventDate: '2008-10-04',
        mediaType: 'story',
        privacyLevel: 'family',
        createdBy: userId,
      },
      {
        familyTreeId: tree.id,
        memberId: rahma,
        title: 'Resep Gudeg & Opor Warisan Eyang Putri',
        content:
          'Catatan lengkap bumbu rahasia opor kuning dan sambal goreng krecek yang selalu dimasak menjelang malam takbiran oleh Eyang Putri bersama para menantu.',
        eventDate: '2024-04-09',
        mediaType: 'document',
        privacyLevel: 'family',
        createdBy: userId,
      },
    ]);

    // Seed matching Arisan Keluarga linked to the tree
    const groupInserted = await db
      .insert(arisanGroups)
      .values({
        familyTreeId: tree.id,
        ownerId: userId,
        name: 'Arisan Trah Santoso',
        description:
          'Arisan bulanan silaturahmi Keluarga Besar Santoso. Pengundian dilakukan tiap minggu kedua sekaligus kumpul keluarga.',
        contributionAmount: 200000,
        currency: 'IDR',
        frequency: 'monthly',
        dueDay: 10,
        penaltyEnabled: true,
        penaltyAmount: 10000,
        drawMethod: 'lottery',
        rules:
          '1. Iuran Rp 200.000/bulan jatuh tempo tanggal 10.\n2. Keterlambatan dikenakan kas denda Rp 10.000.\n3. Undian dilakukan transparan dan dicatat di buku kas.',
        status: 'active',
      })
      .returning();
    const arisanGroup = groupInserted[0];

    const participants = await db
      .insert(arisanMembers)
      .values([
        {
          groupId: arisanGroup.id,
          familyMemberId: hendra,
          userId,
          displayName: 'Hendra Santoso',
          role: 'ketua',
          sequenceNumber: 1,
          status: 'active',
        },
        {
          groupId: arisanGroup.id,
          familyMemberId: dewi,
          displayName: 'Dewi Lestari',
          role: 'bendahara',
          sequenceNumber: 2,
          status: 'active',
        },
        {
          groupId: arisanGroup.id,
          familyMemberId: nuri,
          displayName: 'Siti Nurhaliza Santoso',
          role: 'anggota',
          sequenceNumber: 3,
          status: 'active',
        },
        {
          groupId: arisanGroup.id,
          familyMemberId: agus,
          displayName: 'Agus Setiawan',
          role: 'anggota',
          sequenceNumber: 4,
          status: 'active',
        },
        {
          groupId: arisanGroup.id,
          familyMemberId: rizki,
          displayName: 'Rizki Pratama Santoso',
          role: 'anggota',
          sequenceNumber: 5,
          status: 'active',
        },
        {
          groupId: arisanGroup.id,
          familyMemberId: fajar,
          displayName: 'Fajar Ramadhan Setiawan',
          role: 'anggota',
          sequenceNumber: 6,
          status: 'active',
        },
      ])
      .returning();

    const p1Rows = await db
      .insert(arisanPeriods)
      .values([
        {
          groupId: arisanGroup.id,
          periodNumber: 1,
          title: 'Periode 1 — November 2026',
          dueDate: '2026-11-10',
          meetingDate: '2026-11-15',
          contributionAmount: 200000,
          status: 'closed',
          winnerMemberId: participants[2].id,
          payoutAmount: 1200000,
          drawMethodUsed: 'lottery',
          drawExecutedBy: actorName,
          drawExecutedAt: new Date('2026-11-15T10:00:00Z'),
          drawNotes: 'Undian pertemuan keluarga di Bandung',
        },
        {
          groupId: arisanGroup.id,
          periodNumber: 2,
          title: 'Periode 2 — Desember 2026',
          dueDate: '2026-12-10',
          meetingDate: '2026-12-20',
          contributionAmount: 200000,
          status: 'open',
        },
      ])
      .returning();

    const period1 = p1Rows[0];
    const period2 = p1Rows[1];

    // Period 1 all paid + payout
    for (const part of participants) {
      await db.insert(arisanPayments).values({
        groupId: arisanGroup.id,
        periodId: period1.id,
        arisanMemberId: part.id,
        amount: 200000,
        penaltyPaid: 0,
        paidAt: '2026-11-08',
        method: 'transfer',
        status: 'paid',
        verifiedBy: actorName,
        notes: 'Lunas tepat waktu',
      });
    }

    // Period 2: 4 paid, 2 pending
    for (const part of participants.slice(0, 4)) {
      await db.insert(arisanPayments).values({
        groupId: arisanGroup.id,
        periodId: period2.id,
        arisanMemberId: part.id,
        amount: 200000,
        penaltyPaid: 0,
        paidAt: '2026-12-09',
        method: 'transfer',
        status: 'paid',
        verifiedBy: actorName,
        notes: 'Transfer BCA terverifikasi',
      });
    }

    // Cash ledger matching transactions
    await db.insert(arisanCashTransactions).values([
      {
        groupId: arisanGroup.id,
        type: 'income',
        category: 'Kas Awal Silaturahmi',
        amount: 500000,
        signedDelta: 500000,
        transactionDate: '2026-11-01',
        description: 'Saldo kas awal dari sisa pertemuan Syawalan',
        recordedBy: actorName,
      },
      {
        groupId: arisanGroup.id,
        type: 'income',
        category: 'Iuran Periode 1',
        amount: 1200000,
        signedDelta: 1200000,
        transactionDate: '2026-11-08',
        description: 'Akumulasi iuran 6 peserta Periode 1 (Lunas)',
        recordedBy: actorName,
      },
      {
        groupId: arisanGroup.id,
        type: 'expense',
        category: 'Penyaluran Arisan',
        amount: 1200000,
        signedDelta: -1200000,
        transactionDate: '2026-11-15',
        description: 'Penyaluran arisan Periode 1 kepada Siti Nurhaliza Santoso',
        recordedBy: actorName,
      },
      {
        groupId: arisanGroup.id,
        type: 'expense',
        category: 'Konsumsi Pertemuan',
        amount: 150000,
        signedDelta: -150000,
        transactionDate: '2026-11-15',
        description: 'Konsumsi kumpul keluarga Periode 1',
        recordedBy: actorName,
      },
      {
        groupId: arisanGroup.id,
        type: 'income',
        category: 'Iuran Periode 2',
        amount: 800000,
        signedDelta: 800000,
        transactionDate: '2026-12-09',
        description: 'Iuran 4 dari 6 peserta Periode 2',
        recordedBy: actorName,
      },
    ]);

    await logAudit({
      familyTreeId: tree.id,
      arisanGroupId: arisanGroup.id,
      actorUserId: userId,
      actorName,
      action: 'SEED_SAMPLE',
      entityType: 'family_tree',
      entityId: tree.id,
      summary: 'Memuat contoh silsilah 3 generasi & Arisan Trah Santoso',
    });

    return { treeId: tree.id, arisanGroupId: arisanGroup.id };
  } catch (error) {
    wrapDbError('seedSampleFamilyWorkspace', error);
  }
}

export interface LocalSnapshotPayload {
  trees?: Array<{
    id: number;
    name: string;
    description?: string;
    visibility?: string;
    archivedAt?: string | null;
  }>;
  members?: Array<{
    id: number;
    familyTreeId: number;
    fullName: string;
    nickname?: string;
    gender?: string;
    birthDate?: string;
    birthDateIsEstimated?: boolean;
    deathDate?: string;
    deathDateIsEstimated?: boolean;
    isLiving?: boolean;
    birthPlace?: string;
    residence?: string;
    occupation?: string;
    education?: string;
    biography?: string;
    profilePhotoUrl?: string;
    privacyLevel?: string;
    dataStatus?: string;
    branchName?: string;
    notes?: string;
    archivedAt?: string | null;
  }>;
  relationships?: Array<{
    familyTreeId: number;
    fromMemberId: number;
    toMemberId: number;
    relationshipType: string;
    subtype?: string;
    startDate?: string;
    endDate?: string;
    verificationSource?: string;
    notes?: string;
  }>;
  stories?: Array<{
    familyTreeId: number;
    memberId?: number | null;
    title: string;
    content?: string;
    eventDate?: string;
    mediaUrl?: string;
    mediaCaption?: string;
    mediaType?: string;
    privacyLevel?: string;
    isHighlighted?: boolean;
  }>;
  arisanGroups?: Array<{
    id: number;
    familyTreeId?: number | null;
    name: string;
    description?: string;
    contributionAmount: number;
    currency?: string;
    frequency?: string;
    dueDay?: number;
    penaltyEnabled?: boolean;
    penaltyAmount?: number;
    drawMethod?: string;
    rules?: string;
    status?: string;
  }>;
  arisanMembers?: Array<{
    id: number;
    groupId: number;
    familyMemberId?: number | null;
    displayName: string;
    contactNote?: string;
    role?: string;
    sequenceNumber?: number;
    status?: string;
  }>;
  arisanPeriods?: Array<{
    id: number;
    groupId: number;
    periodNumber: number;
    title: string;
    dueDate: string;
    meetingDate?: string;
    contributionAmount: number;
    status?: string;
    winnerMemberId?: number | null;
    payoutAmount?: number;
    drawMethodUsed?: string;
    drawExecutedBy?: string;
    drawNotes?: string;
  }>;
  arisanPayments?: Array<{
    id: number;
    groupId: number;
    periodId: number;
    arisanMemberId: number;
    amount: number;
    penaltyPaid?: number;
    paidAt: string;
    method?: string;
    status?: string;
    isOverpayment?: boolean;
    proofUrl?: string;
    notes?: string;
    verifiedBy?: string;
    isReversed?: boolean;
    reversalReason?: string;
  }>;
  arisanTransactions?: Array<{
    groupId: number;
    type: string;
    category: string;
    amount: number;
    signedDelta: number;
    transactionDate: string;
    description?: string;
    referencePaymentId?: number | null;
    recordedBy?: string;
  }>;
}

export async function importLocalSnapshot(
  userId: number,
  actorName: string,
  payload: LocalSnapshotPayload,
) {
  try {
    const existingTrees = await listUserTrees(userId);
    const existingTreeNames = new Set(existingTrees.map((t) => t.name.trim().toLowerCase()));
    const existingGroups = await listArisanGroups(userId);
    const existingGroupNames = new Set(existingGroups.map((g) => g.name.trim().toLowerCase()));

    const treeIdMap = new Map<number, number>();
    const memberIdMap = new Map<number, number>();
    const groupIdMap = new Map<number, number>();
    const arisanMemberIdMap = new Map<number, number>();
    const periodIdMap = new Map<number, number>();
    const paymentIdMap = new Map<number, number>();

    let migratedTrees = 0;
    let migratedArisanGroups = 0;

    for (const t of payload.trees ?? []) {
      const cleanName = String(t.name ?? '').trim();
      if (!cleanName || t.archivedAt) continue;
      if (existingTreeNames.has(cleanName.toLowerCase())) continue;

      const [insertedTree] = await db
        .insert(familyTrees)
        .values({
          ownerId: userId,
          name: cleanName.slice(0, 120),
          description: String(t.description ?? '').trim().slice(0, 1000),
          visibility: ['private', 'members', 'public_limited'].includes(t.visibility ?? '')
            ? t.visibility!
            : 'private',
        })
        .returning();

      await db.insert(familyTreeMembers).values({
        familyTreeId: insertedTree.id,
        userId,
        role: 'owner',
        status: 'active',
        joinedAt: new Date(),
      });

      treeIdMap.set(t.id, insertedTree.id);
      existingTreeNames.add(cleanName.toLowerCase());
      migratedTrees++;

      const treeMembers = (payload.members ?? []).filter((m) => m.familyTreeId === t.id);
      for (const m of treeMembers) {
        const fullName = String(m.fullName ?? '').trim();
        if (!fullName) continue;
        const [insertedMember] = await db
          .insert(familyMembers)
          .values({
            familyTreeId: insertedTree.id,
            fullName: fullName.slice(0, 160),
            nickname: String(m.nickname ?? '').slice(0, 80),
            gender: String(m.gender ?? '').slice(0, 20),
            birthDate: String(m.birthDate ?? '').slice(0, 32),
            birthDateIsEstimated: Boolean(m.birthDateIsEstimated),
            deathDate: String(m.deathDate ?? '').slice(0, 32),
            deathDateIsEstimated: Boolean(m.deathDateIsEstimated),
            isLiving: m.isLiving !== undefined ? Boolean(m.isLiving) : true,
            birthPlace: String(m.birthPlace ?? '').slice(0, 120),
            residence: String(m.residence ?? '').slice(0, 160),
            occupation: String(m.occupation ?? '').slice(0, 120),
            education: String(m.education ?? '').slice(0, 120),
            biography: String(m.biography ?? '').slice(0, 4000),
            profilePhotoUrl: sanitizeSafeUrl(m.profilePhotoUrl),
            privacyLevel: ['public', 'family', 'private'].includes(m.privacyLevel ?? '')
              ? m.privacyLevel!
              : 'family',
            dataStatus: ['confirmed', 'estimated', 'unknown'].includes(m.dataStatus ?? '')
              ? m.dataStatus!
              : 'confirmed',
            branchName: String(m.branchName ?? '').slice(0, 100),
            notes: String(m.notes ?? '').slice(0, 2000),
            createdBy: userId,
            archivedAt: m.archivedAt ? new Date(m.archivedAt) : null,
          })
          .returning();
        memberIdMap.set(m.id, insertedMember.id);
      }

      const treeRels = (payload.relationships ?? []).filter((r) => r.familyTreeId === t.id);
      for (const r of treeRels) {
        const fromId = memberIdMap.get(r.fromMemberId);
        const toId = memberIdMap.get(r.toMemberId);
        if (!fromId || !toId || fromId === toId) continue;
        await db.insert(familyRelationships).values({
          familyTreeId: insertedTree.id,
          fromMemberId: fromId,
          toMemberId: toId,
          relationshipType: r.relationshipType === 'partner' ? 'partner' : 'parent_child',
          subtype: String(r.subtype ?? 'biological').slice(0, 32),
          startDate: String(r.startDate ?? '').slice(0, 32),
          endDate: String(r.endDate ?? '').slice(0, 32),
          verificationSource: String(r.verificationSource ?? '').slice(0, 160),
          notes: String(r.notes ?? '').slice(0, 500),
          createdBy: userId,
        });
      }

      const treeStories = (payload.stories ?? []).filter((s) => s.familyTreeId === t.id);
      for (const s of treeStories) {
        const title = String(s.title ?? '').trim();
        if (!title) continue;
        const safeMedia = sanitizeSafeUrl(s.mediaUrl);
        await db.insert(familyStories).values({
          familyTreeId: insertedTree.id,
          memberId: s.memberId ? (memberIdMap.get(s.memberId) ?? null) : null,
          title: title.slice(0, 160),
          content: String(s.content ?? '').slice(0, 4000),
          eventDate: String(s.eventDate ?? '').slice(0, 32),
          mediaUrl: safeMedia,
          mediaCaption: String(s.mediaCaption ?? '').slice(0, 240),
          mediaType: ['story', 'photo', 'document'].includes(s.mediaType ?? '')
            ? s.mediaType!
            : 'story',
          privacyLevel: ['public', 'family', 'private'].includes(s.privacyLevel ?? '')
            ? s.privacyLevel!
            : 'family',
          isHighlighted: Boolean(s.isHighlighted && safeMedia),
          createdBy: userId,
        });
      }
    }

    for (const g of payload.arisanGroups ?? []) {
      const cleanName = String(g.name ?? '').trim();
      if (!cleanName || g.status === 'archived') continue;
      if (existingGroupNames.has(cleanName.toLowerCase())) continue;

      const [insertedGroup] = await db
        .insert(arisanGroups)
        .values({
          familyTreeId: g.familyTreeId ? (treeIdMap.get(g.familyTreeId) ?? null) : null,
          ownerId: userId,
          name: cleanName.slice(0, 120),
          description: String(g.description ?? '').slice(0, 1000),
          contributionAmount: Math.max(1, Math.round(Number(g.contributionAmount) || 100000)),
          currency: 'IDR',
          frequency: ['monthly', 'biweekly', 'weekly'].includes(g.frequency ?? '')
            ? g.frequency!
            : 'monthly',
          dueDay: Math.min(28, Math.max(1, Number(g.dueDay) || 10)),
          penaltyEnabled: Boolean(g.penaltyEnabled),
          penaltyAmount: Math.max(0, Math.round(Number(g.penaltyAmount) || 0)),
          drawMethod: ['lottery', 'sequence', 'consensus', 'manual'].includes(g.drawMethod ?? '')
            ? g.drawMethod!
            : 'lottery',
          rules: String(g.rules ?? '').slice(0, 2000),
          status: 'active',
        })
        .returning();

      groupIdMap.set(g.id, insertedGroup.id);
      existingGroupNames.add(cleanName.toLowerCase());
      migratedArisanGroups++;

      const gMembers = (payload.arisanMembers ?? []).filter((m) => m.groupId === g.id);
      for (const m of gMembers) {
        const [insertedAM] = await db
          .insert(arisanMembers)
          .values({
            groupId: insertedGroup.id,
            familyMemberId: m.familyMemberId ? (memberIdMap.get(m.familyMemberId) ?? null) : null,
            userId: m.role === 'ketua' ? userId : null,
            displayName: String(m.displayName ?? 'Peserta').slice(0, 120),
            contactNote: String(m.contactNote ?? '').slice(0, 160),
            role: ['ketua', 'bendahara', 'anggota'].includes(m.role ?? '') ? m.role! : 'anggota',
            sequenceNumber: Math.max(1, Number(m.sequenceNumber) || 1),
            status: m.status === 'inactive' ? 'inactive' : 'active',
          })
          .returning();
        arisanMemberIdMap.set(m.id, insertedAM.id);
      }

      const gPeriods = (payload.arisanPeriods ?? []).filter((p) => p.groupId === g.id);
      for (const p of gPeriods) {
        const [insertedPeriod] = await db
          .insert(arisanPeriods)
          .values({
            groupId: insertedGroup.id,
            periodNumber: Math.max(1, Number(p.periodNumber) || 1),
            title: String(p.title ?? 'Periode').slice(0, 120),
            dueDate: String(p.dueDate ?? new Date().toISOString().slice(0, 10)).slice(0, 32),
            meetingDate: String(p.meetingDate ?? '').slice(0, 32),
            contributionAmount: Math.max(1, Math.round(Number(p.contributionAmount) || 100000)),
            status: p.status === 'closed' ? 'closed' : 'open',
            winnerMemberId: p.winnerMemberId
              ? (arisanMemberIdMap.get(p.winnerMemberId) ?? null)
              : null,
            payoutAmount: Math.max(0, Math.round(Number(p.payoutAmount) || 0)),
            drawMethodUsed: String(p.drawMethodUsed ?? '').slice(0, 40),
            drawExecutedBy: String(p.drawExecutedBy ?? '').slice(0, 120),
            drawNotes: String(p.drawNotes ?? '').slice(0, 500),
          })
          .returning();
        periodIdMap.set(p.id, insertedPeriod.id);
      }

      const gPayments = (payload.arisanPayments ?? []).filter((pay) => pay.groupId === g.id);
      for (const pay of gPayments) {
        const newPeriodId = periodIdMap.get(pay.periodId);
        const newMemberId = arisanMemberIdMap.get(pay.arisanMemberId);
        if (!newPeriodId || !newMemberId) continue;
        const [insertedPay] = await db
          .insert(arisanPayments)
          .values({
            groupId: insertedGroup.id,
            periodId: newPeriodId,
            arisanMemberId: newMemberId,
            amount: Math.max(0, Math.round(Number(pay.amount) || 0)),
            penaltyPaid: Math.max(0, Math.round(Number(pay.penaltyPaid) || 0)),
            paidAt: String(pay.paidAt ?? new Date().toISOString().slice(0, 10)).slice(0, 32),
            method: ['transfer', 'tunai', 'ewallet'].includes(pay.method ?? '')
              ? pay.method!
              : 'transfer',
            status: ['paid', 'partial', 'unpaid', 'late'].includes(pay.status ?? '')
              ? pay.status!
              : 'paid',
            isOverpayment: Boolean(pay.isOverpayment),
            proofUrl: sanitizeSafeUrl(pay.proofUrl),
            notes: String(pay.notes ?? '').slice(0, 500),
            verifiedBy: String(pay.verifiedBy ?? actorName).slice(0, 120),
            isReversed: Boolean(pay.isReversed),
            reversalReason: String(pay.reversalReason ?? '').slice(0, 300),
          })
          .returning();
        paymentIdMap.set(pay.id, insertedPay.id);
      }

      const gTx = (payload.arisanTransactions ?? []).filter((tx) => tx.groupId === g.id);
      for (const tx of gTx) {
        await db.insert(arisanCashTransactions).values({
          groupId: insertedGroup.id,
          type: ['income', 'expense', 'adjustment'].includes(tx.type) ? tx.type : 'income',
          category: String(tx.category ?? 'Kas').slice(0, 120),
          amount: Math.max(0, Math.round(Number(tx.amount) || 0)),
          signedDelta: Math.round(Number(tx.signedDelta) || 0),
          transactionDate: String(tx.transactionDate ?? new Date().toISOString().slice(0, 10)).slice(
            0,
            32,
          ),
          description: String(tx.description ?? '').slice(0, 500),
          referencePaymentId: tx.referencePaymentId
            ? (paymentIdMap.get(tx.referencePaymentId) ?? null)
            : null,
          recordedBy: String(tx.recordedBy ?? actorName).slice(0, 120),
        });
      }
    }

    if (migratedTrees > 0 || migratedArisanGroups > 0) {
      await logAudit({
        actorUserId: userId,
        actorName,
        action: 'SYNC_LOCAL_DATA',
        entityType: 'workspace',
        summary: `Menyinkronkan ${migratedTrees} pohon keluarga dan ${migratedArisanGroups} grup arisan ke database`,
      });
    }

    return { migratedTrees, migratedArisanGroups };
  } catch (error) {
    wrapDbError('importLocalSnapshot', error);
  }
}
