import { authFetch } from './firebase.ts';
import { localFallback } from './localFallback.ts';
import type {
  ArisanGroupDetail,
  ArisanGroupSummary,
  AuditLogEntry,
  FamilyTreeSummary,
  PublicTreePayload,
  TreeDetailPayload,
  UserProfile,
} from '../types/domain.ts';

let staticHostFallback = false;

class StaticHostError extends Error {
  constructor() {
    super('STATIC_HOST');
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') ?? '';
  if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
    staticHostFallback = true;
    throw new StaticHostError();
  }
  if (res.ok && !contentType.includes('application/json')) {
    staticHostFallback = true;
    throw new StaticHostError();
  }
  if (!contentType.includes('application/json')) {
    const rawText = await res.text().catch(() => '');
    const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
    throw new Error(
      snippet
        ? `Server API mengembalikan kesalahan (${res.status}): ${snippet}`
        : `Server API tidak merespons dengan benar (${res.status}). Pastikan database PostgreSQL dan deployment API aktif.`,
    );
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 503 && data?.code === 'DB_NOT_CONFIGURED') {
    staticHostFallback = true;
    throw new StaticHostError();
  }
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

async function withFallback<T>(remoteCall: () => Promise<T>, localCall: () => T): Promise<T> {
  if (staticHostFallback) {
    return localCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    if (err instanceof StaticHostError) {
      return localCall();
    }
    throw err;
  }
}

export interface BootstrapResponse {
  user: UserProfile;
  trees: FamilyTreeSummary[];
  arisanGroups: ArisanGroupSummary[];
  recentActivity: AuditLogEntry[];
}

export const api = {
  getPublicTree: async (shareToken: string): Promise<PublicTreePayload> => {
    const res = await fetch(`/api/public/trees/${encodeURIComponent(shareToken)}`);
    return parseJson<PublicTreePayload>(res);
  },

  bootstrap: () =>
    withFallback<BootstrapResponse>(
      async () => {
        const initial = parseJson<BootstrapResponse>(await authFetch('/api/bootstrap'));
        const data = await initial;

        // If the user previously created data in local browser storage before PostgreSQL was connected,
        // automatically migrate it into PostgreSQL once so no existing data is lost.
        const unsynced = localFallback.getUnsyncedSnapshot();
        if (unsynced) {
          try {
            const syncRes = await authFetch('/api/sync-local', {
              method: 'POST',
              body: JSON.stringify(unsynced),
            });
            if (syncRes.ok) {
              localFallback.markSyncedToDatabase();
              const syncResult = (await syncRes.json()) as {
                migratedTrees?: number;
                migratedArisanGroups?: number;
              };
              if ((syncResult.migratedTrees ?? 0) > 0 || (syncResult.migratedArisanGroups ?? 0) > 0) {
                return parseJson<BootstrapResponse>(await authFetch('/api/bootstrap'));
              }
            }
          } catch {
            // Non-blocking: retry on next bootstrap if transient error occurs
          }
        }

        return data;
      },
      () => localFallback.bootstrap(),
    ),

  updateProfile: (name: string, avatarUrl?: string) =>
    withFallback(
      async () =>
        parseJson<{ user: UserProfile }>(
          await authFetch('/api/me', {
            method: 'PATCH',
            body: JSON.stringify({ name, avatarUrl }),
          }),
        ),
      () => localFallback.updateProfile(name),
    ),

  seedDemoWorkspace: () =>
    withFallback(
      async () =>
        parseJson<{ treeId: number; arisanGroupId: number }>(
          await authFetch('/api/trees/seed-demo', { method: 'POST' }),
        ),
      () => localFallback.seedDemoWorkspace(),
    ),

  createTree: (payload: { name: string; description?: string; visibility?: string }) =>
    withFallback(
      async () =>
        parseJson<{ tree: FamilyTreeSummary }>(
          await authFetch('/api/trees', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createTree(payload),
    ),

  getTreeDetail: (treeId: number) =>
    withFallback<TreeDetailPayload>(
      async () => parseJson<TreeDetailPayload>(await authFetch(`/api/trees/${treeId}`)),
      () => localFallback.getTreeDetail(treeId),
    ),

  updateTree: (
    treeId: number,
    payload: {
      name?: string;
      description?: string;
      visibility?: string;
      regenerateShareToken?: boolean;
      revokeShareToken?: boolean;
      shareExpiryDays?: number | null;
    },
  ) =>
    withFallback(
      async () =>
        parseJson<{ tree: FamilyTreeSummary }>(
          await authFetch(`/api/trees/${treeId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.updateTree(treeId, payload),
    ),

  archiveTree: (treeId: number) =>
    withFallback(
      async () =>
        parseJson<{ archived: boolean }>(await authFetch(`/api/trees/${treeId}`, { method: 'DELETE' })),
      () => localFallback.archiveTree(treeId),
    ),

  createMember: (treeId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ member: unknown }>(
          await authFetch(`/api/trees/${treeId}/members`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createMember(treeId, payload),
    ),

  updateMember: (treeId: number, memberId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ member: unknown }>(
          await authFetch(`/api/trees/${treeId}/members/${memberId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.updateMember(treeId, memberId, payload),
    ),

  archiveMember: (treeId: number, memberId: number, archive: boolean) =>
    withFallback(
      async () =>
        parseJson<{ member: unknown }>(
          await authFetch(`/api/trees/${treeId}/members/${memberId}/archive`, {
            method: 'POST',
            body: JSON.stringify({ archive }),
          }),
        ),
      () => localFallback.archiveMember(treeId, memberId, archive),
    ),

  importMembersCsv: (treeId: number, rows: Array<Record<string, unknown>>) =>
    withFallback(
      async () =>
        parseJson<{ importedCount: number }>(
          await authFetch(`/api/trees/${treeId}/members/import`, {
            method: 'POST',
            body: JSON.stringify({ rows }),
          }),
        ),
      () => localFallback.importMembersCsv(treeId, rows),
    ),

  createRelationship: (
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
  ) =>
    withFallback(
      async () =>
        parseJson<{ relationship: unknown }>(
          await authFetch(`/api/trees/${treeId}/relationships`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createRelationship(treeId, payload),
    ),

  deleteRelationship: (treeId: number, relId: number) =>
    withFallback(
      async () =>
        parseJson<{ deleted: boolean }>(
          await authFetch(`/api/trees/${treeId}/relationships/${relId}`, { method: 'DELETE' }),
        ),
      () => localFallback.deleteRelationship(treeId, relId),
    ),

  createStory: (treeId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ story: unknown }>(
          await authFetch(`/api/trees/${treeId}/stories`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createStory(treeId, payload),
    ),

  toggleStoryHighlight: (treeId: number, storyId: number, isHighlighted: boolean) =>
    withFallback(
      async () =>
        parseJson<{ story: unknown }>(
          await authFetch(`/api/trees/${treeId}/stories/${storyId}/highlight`, {
            method: 'PATCH',
            body: JSON.stringify({ isHighlighted }),
          }),
        ),
      () => localFallback.toggleStoryHighlight(treeId, storyId, isHighlighted),
    ),

  deleteStory: (treeId: number, storyId: number) =>
    withFallback(
      async () =>
        parseJson<{ deleted: boolean }>(
          await authFetch(`/api/trees/${treeId}/stories/${storyId}`, { method: 'DELETE' }),
        ),
      () => localFallback.deleteStory(treeId, storyId),
    ),

  inviteCollaborator: (treeId: number, email: string, role: string) =>
    withFallback(
      async () =>
        parseJson<{ collaborator: unknown }>(
          await authFetch(`/api/trees/${treeId}/collaborators`, {
            method: 'POST',
            body: JSON.stringify({ email, role }),
          }),
        ),
      () => localFallback.inviteCollaborator(treeId, email, role),
    ),

  updateCollaborator: (
    treeId: number,
    collabId: number,
    payload: { role?: string; revoke?: boolean },
  ) =>
    withFallback(
      async () =>
        parseJson<{ collaborator: unknown }>(
          await authFetch(`/api/trees/${treeId}/collaborators/${collabId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.updateCollaborator(treeId, collabId, payload),
    ),

  createArisanGroup: (payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ group: { id: number } }>(
          await authFetch('/api/arisan', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createArisanGroup(payload),
    ),

  getArisanDetail: (groupId: number) =>
    withFallback<ArisanGroupDetail>(
      async () => parseJson<ArisanGroupDetail>(await authFetch(`/api/arisan/${groupId}`)),
      () => localFallback.getArisanDetail(groupId),
    ),

  addArisanMember: (groupId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ member: unknown }>(
          await authFetch(`/api/arisan/${groupId}/members`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.addArisanMember(groupId, payload),
    ),

  createArisanPeriod: (groupId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ period: unknown }>(
          await authFetch(`/api/arisan/${groupId}/periods`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createArisanPeriod(groupId, payload),
    ),

  recordArisanPayment: (groupId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ payment: unknown }>(
          await authFetch(`/api/arisan/${groupId}/payments`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.recordArisanPayment(groupId, payload),
    ),

  reverseArisanPayment: (groupId: number, paymentId: number, reason: string) =>
    withFallback(
      async () =>
        parseJson<{ reversed: boolean }>(
          await authFetch(`/api/arisan/${groupId}/payments/${paymentId}/reverse`, {
            method: 'POST',
            body: JSON.stringify({ reason }),
          }),
        ),
      () => localFallback.reverseArisanPayment(groupId, paymentId, reason),
    ),

  createCashTransaction: (groupId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ transaction: unknown }>(
          await authFetch(`/api/arisan/${groupId}/transactions`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.createCashTransaction(groupId, payload),
    ),

  assignArisanWinner: (groupId: number, periodId: number, payload: Record<string, unknown>) =>
    withFallback(
      async () =>
        parseJson<{ period: unknown; winner: { displayName: string } }>(
          await authFetch(`/api/arisan/${groupId}/periods/${periodId}/winner`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        ),
      () => localFallback.assignArisanWinner(groupId, periodId, payload),
    ),

  archiveArisanGroup: (groupId: number) =>
    withFallback(
      async () =>
        parseJson<{ archived: boolean }>(
          await authFetch(`/api/arisan/${groupId}`, { method: 'DELETE' }),
        ),
      () => localFallback.archiveArisanGroup(groupId),
    ),
};
