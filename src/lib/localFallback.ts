import { auth } from './firebase.ts';
import type {
  ArisanCashTransaction,
  ArisanGroupDetail,
  ArisanGroupSummary,
  ArisanMember,
  ArisanPayment,
  ArisanPeriod,
  ArisanRole,
  AuditLogEntry,
  FamilyMember,
  FamilyRelationship,
  FamilyStory,
  FamilyTreeSummary,
  TreeCollaborator,
  TreeDetailPayload,
  TreeRole,
  TreeVisibility,
  UserProfile,
} from '../types/domain.ts';
import { computeGenerations } from '../utils/kinship.ts';

interface LocalStore {
  nextId: number;
  profile: UserProfile;
  trees: Array<{
    id: number;
    ownerId: number;
    name: string;
    description: string;
    visibility: TreeVisibility;
    shareToken: string | null;
    shareExpiresAt: string | null;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  stories: FamilyStory[];
  collaborators: TreeCollaborator[];
  arisanGroups: Array<{
    id: number;
    familyTreeId: number | null;
    ownerId: number;
    name: string;
    description: string;
    contributionAmount: number;
    currency: string;
    frequency: 'monthly' | 'biweekly' | 'weekly';
    dueDay: number;
    penaltyEnabled: boolean;
    penaltyAmount: number;
    drawMethod: 'lottery' | 'sequence' | 'consensus' | 'manual';
    rules: string;
    status: 'active' | 'archived';
    createdAt: string;
  }>;
  arisanMembers: ArisanMember[];
  arisanPeriods: ArisanPeriod[];
  arisanPayments: ArisanPayment[];
  arisanTransactions: ArisanCashTransaction[];
  auditLogs: AuditLogEntry[];
}

function getStorageKey(): string {
  const uid = auth.currentUser?.uid ?? 'guest';
  return `akarkeluarga_store_v1_${uid}`;
}

function loadStore(): LocalStore {
  const fbUser = auth.currentUser;
  const fallbackProfile: UserProfile = {
    id: 1,
    uid: fbUser?.uid ?? 'local',
    name: fbUser?.displayName || fbUser?.email?.split('@')[0] || 'Pengguna',
    email: fbUser?.email ?? '',
    avatarUrl: fbUser?.photoURL ?? null,
  };

  try {
    const raw = window.localStorage.getItem(getStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStore;
      if (parsed && Array.isArray(parsed.trees)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted storage
  }

  const initial: LocalStore = {
    nextId: 100,
    profile: fallbackProfile,
    trees: [],
    members: [],
    relationships: [],
    stories: [],
    collaborators: [],
    arisanGroups: [],
    arisanMembers: [],
    arisanPeriods: [],
    arisanPayments: [],
    arisanTransactions: [],
    auditLogs: [],
  };
  saveStore(initial);
  return initial;
}

function saveStore(store: LocalStore): void {
  window.localStorage.setItem(getStorageKey(), JSON.stringify(store));
}

function allocId(store: LocalStore): number {
  store.nextId += 1;
  return store.nextId;
}

function pushAudit(
  store: LocalStore,
  entry: Omit<AuditLogEntry, 'id' | 'createdAt' | 'actorName'>,
) {
  store.auditLogs.unshift({
    id: allocId(store),
    actorName: store.profile.name,
    createdAt: new Date().toISOString(),
    ...entry,
  });
}

function buildTreeSummary(store: LocalStore, t: LocalStore['trees'][number]): FamilyTreeSummary {
  const activeMembers = store.members.filter((m) => m.familyTreeId === t.id && !m.archivedAt);
  const rels = store.relationships.filter((r) => r.familyTreeId === t.id);
  const genMap = computeGenerations(activeMembers, rels);
  let maxGen = activeMembers.length > 0 ? 1 : 0;
  for (const v of genMap.values()) if (v > maxGen) maxGen = v;

  const livingCount = activeMembers.filter((m) => m.isLiving).length;
  const completeCount = activeMembers.filter(
    (m) => m.fullName && (m.birthDate || m.birthPlace) && m.dataStatus === 'confirmed',
  ).length;

  return {
    ...t,
    role: 'owner',
    memberCount: activeMembers.length,
    livingCount,
    completeCount,
    generationCount: maxGen,
  };
}

function buildArisanSummary(
  store: LocalStore,
  g: LocalStore['arisanGroups'][number],
): ArisanGroupSummary {
  const gMembers = store.arisanMembers.filter((m) => m.groupId === g.id && m.status === 'active');
  const gPeriods = store.arisanPeriods
    .filter((p) => p.groupId === g.id)
    .sort((a, b) => b.periodNumber - a.periodNumber);
  const gPayments = store.arisanPayments.filter((p) => p.groupId === g.id && !p.isReversed);
  const gTx = store.arisanTransactions.filter((tx) => tx.groupId === g.id);

  const cashBalance = gTx.reduce((s, tx) => s + tx.signedDelta, 0);
  const latest = gPeriods[0];
  let paidRate = 0;
  if (latest && gMembers.length > 0) {
    const paidIds = new Set(
      gPayments.filter((p) => p.periodId === latest.id && p.status === 'paid').map((p) => p.arisanMemberId),
    );
    paidRate = Math.round((paidIds.size / gMembers.length) * 100);
  }
  const treeName = g.familyTreeId
    ? (store.trees.find((t) => t.id === g.familyTreeId)?.name ?? null)
    : null;

  return {
    ...g,
    familyTreeName: treeName,
    myRole: 'ketua',
    participantCount: gMembers.length,
    periodCount: gPeriods.length,
    paidRate,
    cashBalance,
  };
}

export const localFallback = {
  getUnsyncedSnapshot() {
    if (typeof window === 'undefined') return null;
    const uid = auth.currentUser?.uid;
    if (!uid) return null;
    const syncedKey = `akarkeluarga_synced_v1_${uid}`;
    if (window.localStorage.getItem(syncedKey)) return null;
    const raw = window.localStorage.getItem(`akarkeluarga_store_v1_${uid}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as LocalStore;
      const hasTrees = Array.isArray(parsed.trees) && parsed.trees.some((t) => !t.archivedAt);
      const hasArisan =
        Array.isArray(parsed.arisanGroups) && parsed.arisanGroups.some((g) => g.status !== 'archived');
      if (!hasTrees && !hasArisan) return null;
      return {
        trees: parsed.trees ?? [],
        members: parsed.members ?? [],
        relationships: parsed.relationships ?? [],
        stories: parsed.stories ?? [],
        arisanGroups: parsed.arisanGroups ?? [],
        arisanMembers: parsed.arisanMembers ?? [],
        arisanPeriods: parsed.arisanPeriods ?? [],
        arisanPayments: parsed.arisanPayments ?? [],
        arisanTransactions: parsed.arisanTransactions ?? [],
      };
    } catch {
      return null;
    }
  },

  markSyncedToDatabase() {
    if (typeof window === 'undefined') return;
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    window.localStorage.setItem(`akarkeluarga_synced_v1_${uid}`, new Date().toISOString());
  },

  bootstrap() {
    const store = loadStore();
    return {
      user: store.profile,
      trees: store.trees.filter((t) => !t.archivedAt).map((t) => buildTreeSummary(store, t)),
      arisanGroups: store.arisanGroups.map((g) => buildArisanSummary(store, g)),
      recentActivity: store.auditLogs.slice(0, 25),
    };
  },

  updateProfile(name: string) {
    const store = loadStore();
    const clean = name.trim();
    if (!clean) throw new Error('Nama akun tidak boleh kosong.');
    store.profile.name = clean.slice(0, 100);
    saveStore(store);
    return { user: store.profile };
  },

  createTree(payload: { name: string; description?: string; visibility?: string }) {
    const store = loadStore();
    const name = payload.name.trim();
    if (!name) throw new Error('Nama pohon keluarga wajib diisi.');
    const now = new Date().toISOString();
    const id = allocId(store);
    const tree = {
      id,
      ownerId: store.profile.id,
      name,
      description: (payload.description ?? '').trim(),
      visibility: (payload.visibility as TreeVisibility) || 'private',
      shareToken: null,
      shareExpiresAt: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    store.trees.unshift(tree);
    store.collaborators.push({
      id: allocId(store),
      familyTreeId: id,
      userId: store.profile.id,
      userName: store.profile.name,
      userEmail: store.profile.email,
      invitedEmail: store.profile.email,
      role: 'owner',
      status: 'active',
      inviteToken: null,
      createdAt: now,
      joinedAt: now,
    });
    pushAudit(store, {
      familyTreeId: id,
      arisanGroupId: null,
      action: 'CREATE_TREE',
      entityType: 'family_tree',
      entityId: String(id),
      summary: `Membuat pohon keluarga "${name}"`,
    });
    saveStore(store);
    return { tree: buildTreeSummary(store, tree) };
  },

  getTreeDetail(treeId: number): TreeDetailPayload {
    const store = loadStore();
    const t = store.trees.find((x) => x.id === treeId);
    if (!t) throw new Error('Pohon keluarga tidak ditemukan.');
    return {
      tree: buildTreeSummary(store, t),
      members: store.members.filter((m) => m.familyTreeId === treeId),
      relationships: store.relationships.filter((r) => r.familyTreeId === treeId),
      stories: store.stories
        .filter((s) => s.familyTreeId === treeId)
        .map((s) => ({ ...s, isHighlighted: Boolean(s.isHighlighted) })),
      collaborators: store.collaborators.filter((c) => c.familyTreeId === treeId),
      auditLogs: store.auditLogs.filter((l) => l.familyTreeId === treeId),
    };
  },

  updateTree(treeId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const t = store.trees.find((x) => x.id === treeId);
    if (!t) throw new Error('Pohon keluarga tidak ditemukan.');
    if (typeof payload.name === 'string' && payload.name.trim()) t.name = payload.name.trim();
    if (typeof payload.description === 'string') t.description = payload.description.trim();
    if (typeof payload.visibility === 'string') t.visibility = payload.visibility as TreeVisibility;
    if (payload.revokeShareToken) {
      t.shareToken = null;
      t.shareExpiresAt = null;
    } else if (t.visibility === 'public_limited' && !t.shareToken) {
      t.shareToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
    t.updatedAt = new Date().toISOString();
    pushAudit(store, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'UPDATE_TREE',
      entityType: 'family_tree',
      entityId: String(treeId),
      summary: `Memperbarui pengaturan pohon "${t.name}"`,
    });
    saveStore(store);
    return { tree: buildTreeSummary(store, t) };
  },

  archiveTree(treeId: number) {
    const store = loadStore();
    const t = store.trees.find((x) => x.id === treeId);
    if (t) t.archivedAt = new Date().toISOString();
    saveStore(store);
    return { archived: true };
  },

  createMember(treeId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const fullName = String(payload.fullName ?? '').trim();
    if (!fullName) throw new Error('Nama lengkap wajib diisi.');
    const birthDate = String(payload.birthDate ?? '').trim();
    const deathDate = String(payload.deathDate ?? '').trim();
    if (birthDate && deathDate && deathDate < birthDate) {
      throw new Error('Tanggal wafat tidak boleh lebih awal dari tanggal lahir.');
    }
    const now = new Date().toISOString();
    const member: FamilyMember = {
      id: allocId(store),
      familyTreeId: treeId,
      fullName,
      nickname: String(payload.nickname ?? ''),
      gender: String(payload.gender ?? ''),
      birthDate,
      birthDateIsEstimated: Boolean(payload.birthDateIsEstimated),
      deathDate,
      deathDateIsEstimated: Boolean(payload.deathDateIsEstimated),
      isLiving: payload.isLiving !== undefined ? Boolean(payload.isLiving) : !deathDate,
      birthPlace: String(payload.birthPlace ?? ''),
      residence: String(payload.residence ?? ''),
      occupation: String(payload.occupation ?? ''),
      education: String(payload.education ?? ''),
      biography: String(payload.biography ?? ''),
      profilePhotoUrl: String(payload.profilePhotoUrl ?? ''),
      privacyLevel: (payload.privacyLevel as FamilyMember['privacyLevel']) || 'family',
      dataStatus: (payload.dataStatus as FamilyMember['dataStatus']) || 'confirmed',
      branchName: String(payload.branchName ?? ''),
      notes: String(payload.notes ?? ''),
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    store.members.push(member);
    pushAudit(store, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'CREATE_MEMBER',
      entityType: 'family_member',
      entityId: String(member.id),
      summary: `Menambahkan anggota "${member.fullName}"`,
    });
    saveStore(store);
    return { member };
  },

  updateMember(treeId: number, memberId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const m = store.members.find((x) => x.id === memberId && x.familyTreeId === treeId);
    if (!m) throw new Error('Anggota tidak ditemukan.');
    Object.assign(m, payload, { updatedAt: new Date().toISOString() });
    pushAudit(store, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'UPDATE_MEMBER',
      entityType: 'family_member',
      entityId: String(memberId),
      summary: `Memperbarui profil "${m.fullName}"`,
    });
    saveStore(store);
    return { member: m };
  },

  archiveMember(treeId: number, memberId: number, archive: boolean) {
    const store = loadStore();
    const m = store.members.find((x) => x.id === memberId && x.familyTreeId === treeId);
    if (!m) throw new Error('Anggota tidak ditemukan.');
    m.archivedAt = archive ? new Date().toISOString() : null;
    pushAudit(store, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: archive ? 'ARCHIVE_MEMBER' : 'RESTORE_MEMBER',
      entityType: 'family_member',
      entityId: String(memberId),
      summary: `${archive ? 'Mengarsipkan' : 'Memulihkan'} profil "${m.fullName}"`,
    });
    saveStore(store);
    return { member: m };
  },

  importMembersCsv(treeId: number, rows: Array<Record<string, unknown>>) {
    let count = 0;
    for (const r of rows) {
      if (String(r.fullName ?? '').trim()) {
        localFallback.createMember(treeId, r);
        count++;
      }
    }
    return { importedCount: count };
  },

  createRelationship(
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
    const store = loadStore();
    const { fromMemberId, toMemberId, relationshipType } = payload;
    if (fromMemberId === toMemberId) {
      throw new Error('Seseorang tidak dapat dihubungkan dengan dirinya sendiri.');
    }
    const existing = store.relationships.filter((r) => r.familyTreeId === treeId);
    if (relationshipType === 'parent_child') {
      const parentsOf = new Map<number, number[]>();
      for (const r of existing) {
        if (r.relationshipType === 'parent_child') {
          parentsOf.set(r.toMemberId, [...(parentsOf.get(r.toMemberId) ?? []), r.fromMemberId]);
        }
      }
      const visited = new Set<number>();
      const queue = [fromMemberId];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (curr === toMemberId) {
          throw new Error('Relasi ditolak: akan membentuk siklus leluhur yang tidak valid.');
        }
        if (visited.has(curr)) continue;
        visited.add(curr);
        for (const p of parentsOf.get(curr) ?? []) queue.push(p);
      }
    }

    const rel: FamilyRelationship = {
      id: allocId(store),
      familyTreeId: treeId,
      fromMemberId,
      toMemberId,
      relationshipType,
      subtype: (payload.subtype as FamilyRelationship['subtype']) ||
        (relationshipType === 'parent_child' ? 'biological' : 'married'),
      startDate: payload.startDate ?? '',
      endDate: payload.endDate ?? '',
      verificationSource: payload.verificationSource ?? '',
      notes: payload.notes ?? '',
      createdAt: new Date().toISOString(),
    };
    store.relationships.push(rel);
    pushAudit(store, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'CREATE_RELATIONSHIP',
      entityType: 'family_relationship',
      entityId: String(rel.id),
      summary: `Menambahkan relasi ${relationshipType} (${rel.subtype})`,
    });
    saveStore(store);
    return { relationship: rel };
  },

  deleteRelationship(treeId: number, relId: number) {
    const store = loadStore();
    store.relationships = store.relationships.filter(
      (r) => !(r.familyTreeId === treeId && r.id === relId),
    );
    saveStore(store);
    return { deleted: true };
  },

  createStory(treeId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const story: FamilyStory = {
      id: allocId(store),
      familyTreeId: treeId,
      memberId: payload.memberId ? Number(payload.memberId) : null,
      title: String(payload.title ?? '').trim(),
      content: String(payload.content ?? ''),
      eventDate: String(payload.eventDate ?? ''),
      mediaUrl: String(payload.mediaUrl ?? ''),
      mediaCaption: String(payload.mediaCaption ?? ''),
      mediaType: (payload.mediaType as FamilyStory['mediaType']) || 'story',
      privacyLevel: (payload.privacyLevel as FamilyStory['privacyLevel']) || 'family',
      isHighlighted: Boolean(payload.isHighlighted && payload.mediaUrl),
      createdAt: new Date().toISOString(),
    };
    store.stories.unshift(story);
    saveStore(store);
    return { story };
  },

  toggleStoryHighlight(treeId: number, storyId: number, isHighlighted: boolean) {
    const store = loadStore();
    const story = store.stories.find((s) => s.familyTreeId === treeId && s.id === storyId);
    if (!story) throw new Error('Cerita/media tidak ditemukan.');
    if (isHighlighted && !story.mediaUrl) {
      throw new Error('Hanya item galeri yang memiliki gambar yang dapat dijadikan highlight.');
    }
    story.isHighlighted = isHighlighted;
    pushAudit(store, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: isHighlighted ? 'HIGHLIGHT_STORY' : 'UNHIGHLIGHT_STORY',
      entityType: 'family_story',
      entityId: String(storyId),
      summary: `${isHighlighted ? 'Memilih' : 'Menghapus'} "${story.title}" ${isHighlighted ? 'sebagai' : 'dari'} highlight galeri`,
    });
    saveStore(store);
    return { story };
  },

  deleteStory(treeId: number, storyId: number) {
    const store = loadStore();
    store.stories = store.stories.filter((s) => !(s.familyTreeId === treeId && s.id === storyId));
    saveStore(store);
    return { deleted: true };
  },

  inviteCollaborator(treeId: number, email: string, role: string) {
    const store = loadStore();
    const collab: TreeCollaborator = {
      id: allocId(store),
      familyTreeId: treeId,
      userId: null,
      userName: null,
      userEmail: null,
      invitedEmail: email.trim().toLowerCase(),
      role: (role as TreeRole) || 'viewer',
      status: 'invited',
      inviteToken: Math.random().toString(36).slice(2),
      createdAt: new Date().toISOString(),
      joinedAt: null,
    };
    store.collaborators.push(collab);
    saveStore(store);
    return { collaborator: collab };
  },

  updateCollaborator(treeId: number, collabId: number, payload: { role?: string; revoke?: boolean }) {
    const store = loadStore();
    const c = store.collaborators.find((x) => x.familyTreeId === treeId && x.id === collabId);
    if (c) {
      if (payload.revoke) c.status = 'revoked';
      if (payload.role) c.role = payload.role as TreeRole;
    }
    saveStore(store);
    return { collaborator: c };
  },

  createArisanGroup(payload: Record<string, unknown>) {
    const store = loadStore();
    const id = allocId(store);
    const amount = Math.round(Number(payload.contributionAmount) || 0);
    if (amount <= 0) throw new Error('Nominal iuran harus lebih besar dari Rp 0.');
    const now = new Date().toISOString();
    const dueDay = Math.min(28, Math.max(1, Number(payload.dueDay) || 10));
    const g = {
      id,
      familyTreeId: payload.familyTreeId ? Number(payload.familyTreeId) : null,
      ownerId: store.profile.id,
      name: String(payload.name ?? '').trim(),
      description: String(payload.description ?? ''),
      contributionAmount: amount,
      currency: 'IDR',
      frequency: (payload.frequency as 'monthly' | 'biweekly' | 'weekly') || 'monthly',
      dueDay,
      penaltyEnabled: Boolean(payload.penaltyEnabled),
      penaltyAmount: Number(payload.penaltyAmount) || 0,
      drawMethod: (payload.drawMethod as 'lottery' | 'sequence' | 'consensus' | 'manual') || 'lottery',
      rules: String(payload.rules ?? ''),
      status: 'active' as const,
      createdAt: now,
    };
    store.arisanGroups.unshift(g);
    store.arisanMembers.push({
      id: allocId(store),
      groupId: id,
      familyMemberId: null,
      userId: store.profile.id,
      displayName: store.profile.name,
      contactNote: '',
      role: 'ketua',
      sequenceNumber: 1,
      status: 'active',
      joinedAt: now,
    });
    const d = new Date();
    const dueStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
    store.arisanPeriods.push({
      id: allocId(store),
      groupId: id,
      periodNumber: 1,
      title: `Periode 1`,
      dueDate: dueStr,
      meetingDate: dueStr,
      contributionAmount: amount,
      status: 'open',
      winnerMemberId: null,
      payoutAmount: 0,
      drawMethodUsed: '',
      drawExecutedBy: '',
      drawExecutedAt: null,
      drawNotes: '',
      createdAt: now,
    });
    pushAudit(store, {
      familyTreeId: g.familyTreeId,
      arisanGroupId: id,
      action: 'CREATE_ARISAN_GROUP',
      entityType: 'arisan_group',
      entityId: String(id),
      summary: `Membuat kelompok arisan "${g.name}"`,
    });
    saveStore(store);
    return { group: { id } };
  },

  getArisanDetail(groupId: number): ArisanGroupDetail {
    const store = loadStore();
    const g = store.arisanGroups.find((x) => x.id === groupId);
    if (!g) throw new Error('Kelompok arisan tidak ditemukan.');
    return {
      group: buildArisanSummary(store, g),
      members: store.arisanMembers.filter((m) => m.groupId === groupId),
      periods: store.arisanPeriods
        .filter((p) => p.groupId === groupId)
        .sort((a, b) => b.periodNumber - a.periodNumber),
      payments: store.arisanPayments.filter((p) => p.groupId === groupId),
      transactions: store.arisanTransactions.filter((t) => t.groupId === groupId),
      auditLogs: store.auditLogs.filter((l) => l.arisanGroupId === groupId),
    };
  },

  addArisanMember(groupId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const seq = store.arisanMembers.filter((m) => m.groupId === groupId).length + 1;
    const member: ArisanMember = {
      id: allocId(store),
      groupId,
      familyMemberId: payload.familyMemberId ? Number(payload.familyMemberId) : null,
      userId: null,
      displayName: String(payload.displayName ?? '').trim(),
      contactNote: String(payload.contactNote ?? ''),
      role: (payload.role as ArisanRole) || 'anggota',
      sequenceNumber: seq,
      status: 'active',
      joinedAt: new Date().toISOString(),
    };
    store.arisanMembers.push(member);
    saveStore(store);
    return { member };
  },

  createArisanPeriod(groupId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const num = store.arisanPeriods.filter((p) => p.groupId === groupId).length + 1;
    const period: ArisanPeriod = {
      id: allocId(store),
      groupId,
      periodNumber: num,
      title: String(payload.title || `Periode ${num}`),
      dueDate: String(payload.dueDate || new Date().toISOString().slice(0, 10)),
      meetingDate: String(payload.meetingDate || ''),
      contributionAmount: Number(payload.contributionAmount) || 100000,
      status: 'open',
      winnerMemberId: null,
      payoutAmount: 0,
      drawMethodUsed: '',
      drawExecutedBy: '',
      drawExecutedAt: null,
      drawNotes: '',
      createdAt: new Date().toISOString(),
    };
    store.arisanPeriods.unshift(period);
    saveStore(store);
    return { period };
  },

  recordArisanPayment(groupId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const periodId = Number(payload.periodId);
    const arisanMemberId = Number(payload.arisanMemberId);
    const amount = Math.round(Number(payload.amount) || 0);
    const penaltyPaid = Math.round(Number(payload.penaltyPaid) || 0);
    const period = store.arisanPeriods.find((p) => p.id === periodId);
    const member = store.arisanMembers.find((m) => m.id === arisanMemberId);
    if (!period || !member) throw new Error('Periode atau peserta tidak valid.');
    const paidAt = String(payload.paidAt || new Date().toISOString().slice(0, 10));
    const prevSum = store.arisanPayments
      .filter((p) => !p.isReversed && p.periodId === periodId && p.arisanMemberId === arisanMemberId)
      .reduce((s, p) => s + p.amount, 0);
    const total = prevSum + amount;
    const status =
      total >= period.contributionAmount ? (paidAt > period.dueDate ? 'late' : 'paid') : 'partial';
    const payment: ArisanPayment = {
      id: allocId(store),
      groupId,
      periodId,
      arisanMemberId,
      amount,
      penaltyPaid,
      paidAt,
      method: (payload.method as ArisanPayment['method']) || 'transfer',
      status,
      isOverpayment: total > period.contributionAmount,
      proofUrl: String(payload.proofUrl ?? ''),
      notes: String(payload.notes ?? ''),
      verifiedBy: store.profile.name,
      isReversed: false,
      reversalReason: '',
      createdAt: new Date().toISOString(),
    };
    store.arisanPayments.unshift(payment);
    store.arisanTransactions.unshift({
      id: allocId(store),
      groupId,
      type: 'income',
      category: penaltyPaid > 0 ? 'Iuran + Denda' : 'Iuran Arisan',
      amount: amount + penaltyPaid,
      signedDelta: amount + penaltyPaid,
      transactionDate: paidAt,
      description: `Pembayaran ${member.displayName} (${period.title})`,
      referencePaymentId: payment.id,
      recordedBy: store.profile.name,
      createdAt: new Date().toISOString(),
    });
    pushAudit(store, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'RECORD_PAYMENT',
      entityType: 'arisan_payment',
      entityId: String(payment.id),
      summary: `Mencatat iuran ${member.displayName} Rp ${amount.toLocaleString('id-ID')}`,
    });
    saveStore(store);
    return { payment };
  },

  reverseArisanPayment(groupId: number, paymentId: number, reason: string) {
    const store = loadStore();
    const p = store.arisanPayments.find((x) => x.groupId === groupId && x.id === paymentId);
    if (!p || p.isReversed) throw new Error('Pembayaran tidak valid.');
    p.isReversed = true;
    p.reversalReason = reason.trim();
    const delta = p.amount + p.penaltyPaid;
    store.arisanTransactions.unshift({
      id: allocId(store),
      groupId,
      type: 'adjustment',
      category: 'Koreksi Pembayaran',
      amount: delta,
      signedDelta: -delta,
      transactionDate: new Date().toISOString().slice(0, 10),
      description: `Pembatalan pembayaran #${p.id}: ${reason}`,
      referencePaymentId: p.id,
      recordedBy: store.profile.name,
      createdAt: new Date().toISOString(),
    });
    pushAudit(store, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'REVERSE_PAYMENT',
      entityType: 'arisan_payment',
      entityId: String(paymentId),
      summary: `Koreksi pembayaran #${paymentId}: ${reason}`,
    });
    saveStore(store);
    return { reversed: true };
  },

  createCashTransaction(groupId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const amount = Math.round(Number(payload.amount) || 0);
    const type = payload.type as 'income' | 'expense' | 'adjustment';
    const signedDelta =
      type === 'income'
        ? amount
        : type === 'expense'
          ? -amount
          : payload.adjustmentDirection === 'subtract'
            ? -amount
            : amount;
    const tx: ArisanCashTransaction = {
      id: allocId(store),
      groupId,
      type,
      category: String(payload.category ?? ''),
      amount,
      signedDelta,
      transactionDate: String(payload.transactionDate || new Date().toISOString().slice(0, 10)),
      description: String(payload.description ?? ''),
      referencePaymentId: null,
      recordedBy: store.profile.name,
      createdAt: new Date().toISOString(),
    };
    store.arisanTransactions.unshift(tx);
    saveStore(store);
    return { transaction: tx };
  },

  assignArisanWinner(groupId: number, periodId: number, payload: Record<string, unknown>) {
    const store = loadStore();
    const period = store.arisanPeriods.find((p) => p.groupId === groupId && p.id === periodId);
    const members = store.arisanMembers.filter((m) => m.groupId === groupId && m.status === 'active');
    if (!period || members.length === 0) throw new Error('Periode atau peserta belum tersedia.');
    const prior = new Set(
      store.arisanPeriods
        .filter((p) => p.groupId === groupId && p.id !== periodId && p.winnerMemberId !== null)
        .map((p) => p.winnerMemberId!),
    );
    const eligible = members.filter((m) => !prior.has(m.id));
    const method = String(payload.method || 'lottery');
    let chosen: ArisanMember | undefined;
    if (method === 'lottery') {
      const pool = eligible.length > 0 ? eligible : members;
      chosen = pool[Math.floor(Math.random() * pool.length)];
    } else if (method === 'sequence') {
      chosen = eligible[0] ?? members[0];
    } else {
      chosen = members.find((m) => m.id === Number(payload.winnerMemberId));
    }
    if (!chosen) throw new Error('Pilih penerima arisan.');
    if (prior.has(chosen.id) && !payload.confirmDuplicateWinner) {
      throw new Error(`${chosen.displayName} sudah pernah menang. Centang konfirmasi jika ingin mengulang.`);
    }
    const payout = Math.round(
      Number(payload.payoutAmount ?? period.contributionAmount * members.length),
    );
    period.winnerMemberId = chosen.id;
    period.payoutAmount = payout;
    period.drawMethodUsed = method;
    period.drawExecutedBy = store.profile.name;
    period.drawExecutedAt = new Date().toISOString();
    period.drawNotes = String(payload.drawNotes ?? '');
    period.status = 'closed';
    if (payload.recordCashPayout !== false && payout > 0) {
      store.arisanTransactions.unshift({
        id: allocId(store),
        groupId,
        type: 'expense',
        category: 'Penyaluran Arisan',
        amount: payout,
        signedDelta: -payout,
        transactionDate: new Date().toISOString().slice(0, 10),
        description: `Penyaluran ${period.title} kepada ${chosen.displayName}`,
        referencePaymentId: null,
        recordedBy: store.profile.name,
        createdAt: new Date().toISOString(),
      });
    }
    saveStore(store);
    return { period, winner: chosen };
  },

  archiveArisanGroup(groupId: number) {
    const store = loadStore();
    const g = store.arisanGroups.find((x) => x.id === groupId);
    if (g) g.status = 'archived';
    saveStore(store);
    return { archived: true };
  },

  seedDemoWorkspace() {
    const { tree } = localFallback.createTree({
      name: 'Keluarga Besar Santoso',
      description: 'Arsip silsilah lintas generasi Trah R. Bambang Santoso & Hj. Rahmawati.',
      visibility: 'members',
    });
    const m1 = localFallback.createMember(tree.id, {
      fullName: 'R. Bambang Santoso',
      nickname: 'Eyang Kakung',
      gender: 'male',
      birthDate: '1942-05-14',
      deathDate: '2016-11-03',
      isLiving: false,
      birthPlace: 'Yogyakarta',
      branchName: 'Cabang Utama',
    }).member;
    const m2 = localFallback.createMember(tree.id, {
      fullName: 'Hj. Rahmawati Putri',
      nickname: 'Eyang Putri',
      gender: 'female',
      birthDate: '1946-09-21',
      isLiving: true,
      birthPlace: 'Solo',
      branchName: 'Cabang Utama',
    }).member;
    const m3 = localFallback.createMember(tree.id, {
      fullName: 'Hendra Santoso',
      nickname: 'Pak Hendra',
      gender: 'male',
      birthDate: '1970-02-11',
      isLiving: true,
      birthPlace: 'Yogyakarta',
      residence: 'Jakarta Selatan',
      branchName: 'Cabang Jakarta',
    }).member;
    const m4 = localFallback.createMember(tree.id, {
      fullName: 'Dewi Lestari',
      nickname: 'Bu Dewi',
      gender: 'female',
      birthDate: '1973-07-08',
      isLiving: true,
      birthPlace: 'Bandung',
      residence: 'Jakarta Selatan',
      branchName: 'Cabang Jakarta',
    }).member;
    const m5 = localFallback.createMember(tree.id, {
      fullName: 'Rizki Pratama Santoso',
      nickname: 'Rizki',
      gender: 'male',
      birthDate: '1997-08-19',
      isLiving: true,
      birthPlace: 'Jakarta',
      residence: 'Jakarta Selatan',
      branchName: 'Cabang Jakarta',
    }).member;

    localFallback.createRelationship(tree.id, {
      fromMemberId: m1.id,
      toMemberId: m2.id,
      relationshipType: 'partner',
      subtype: 'married',
      startDate: '1968-06-15',
    });
    localFallback.createRelationship(tree.id, {
      fromMemberId: m1.id,
      toMemberId: m3.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });
    localFallback.createRelationship(tree.id, {
      fromMemberId: m2.id,
      toMemberId: m3.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });
    localFallback.createRelationship(tree.id, {
      fromMemberId: m3.id,
      toMemberId: m4.id,
      relationshipType: 'partner',
      subtype: 'married',
      startDate: '1996-04-20',
    });
    localFallback.createRelationship(tree.id, {
      fromMemberId: m3.id,
      toMemberId: m5.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });
    localFallback.createRelationship(tree.id, {
      fromMemberId: m4.id,
      toMemberId: m5.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });

    const arisan = localFallback.createArisanGroup({
      familyTreeId: tree.id,
      name: 'Arisan Trah Santoso',
      description: 'Arisan bulanan silaturahmi Keluarga Besar Santoso.',
      contributionAmount: 200000,
      frequency: 'monthly',
      dueDay: 10,
      penaltyEnabled: true,
      penaltyAmount: 10000,
      drawMethod: 'lottery',
    });
    localFallback.addArisanMember(arisan.group.id, {
      displayName: 'Dewi Lestari',
      familyMemberId: m4.id,
      role: 'bendahara',
    });
    localFallback.addArisanMember(arisan.group.id, {
      displayName: 'Rizki Pratama Santoso',
      familyMemberId: m5.id,
      role: 'anggota',
    });

    return { treeId: tree.id, arisanGroupId: arisan.group.id };
  },
};
