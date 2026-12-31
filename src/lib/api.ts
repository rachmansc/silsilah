import { authFetch } from './firebase.ts';
import type {
  ArisanGroupDetail,
  ArisanGroupSummary,
  AuditLogEntry,
  FamilyTreeSummary,
  PublicTreePayload,
  TreeDetailPayload,
  UserProfile,
} from '../types/domain.ts';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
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

  bootstrap: async (): Promise<BootstrapResponse> => {
    const res = await authFetch('/api/bootstrap');
    return parseJson<BootstrapResponse>(res);
  },

  updateProfile: async (name: string, avatarUrl?: string) => {
    const res = await authFetch('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({ name, avatarUrl }),
    });
    return parseJson<{ user: UserProfile }>(res);
  },

  seedDemoWorkspace: async () => {
    const res = await authFetch('/api/trees/seed-demo', { method: 'POST' });
    return parseJson<{ treeId: number; arisanGroupId: number }>(res);
  },

  createTree: async (payload: { name: string; description?: string; visibility?: string }) => {
    const res = await authFetch('/api/trees', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ tree: FamilyTreeSummary }>(res);
  },

  getTreeDetail: async (treeId: number): Promise<TreeDetailPayload> => {
    const res = await authFetch(`/api/trees/${treeId}`);
    return parseJson<TreeDetailPayload>(res);
  },

  updateTree: async (
    treeId: number,
    payload: {
      name?: string;
      description?: string;
      visibility?: string;
      regenerateShareToken?: boolean;
      revokeShareToken?: boolean;
      shareExpiryDays?: number | null;
    },
  ) => {
    const res = await authFetch(`/api/trees/${treeId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJson<{ tree: FamilyTreeSummary }>(res);
  },

  archiveTree: async (treeId: number) => {
    const res = await authFetch(`/api/trees/${treeId}`, { method: 'DELETE' });
    return parseJson<{ archived: boolean }>(res);
  },

  createMember: async (treeId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/trees/${treeId}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ member: unknown }>(res);
  },

  updateMember: async (treeId: number, memberId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/trees/${treeId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJson<{ member: unknown }>(res);
  },

  archiveMember: async (treeId: number, memberId: number, archive: boolean) => {
    const res = await authFetch(`/api/trees/${treeId}/members/${memberId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archive }),
    });
    return parseJson<{ member: unknown }>(res);
  },

  importMembersCsv: async (treeId: number, rows: Array<Record<string, unknown>>) => {
    const res = await authFetch(`/api/trees/${treeId}/members/import`, {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    return parseJson<{ importedCount: number }>(res);
  },

  createRelationship: async (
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
  ) => {
    const res = await authFetch(`/api/trees/${treeId}/relationships`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ relationship: unknown }>(res);
  },

  deleteRelationship: async (treeId: number, relId: number) => {
    const res = await authFetch(`/api/trees/${treeId}/relationships/${relId}`, {
      method: 'DELETE',
    });
    return parseJson<{ deleted: boolean }>(res);
  },

  createStory: async (treeId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/trees/${treeId}/stories`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ story: unknown }>(res);
  },

  deleteStory: async (treeId: number, storyId: number) => {
    const res = await authFetch(`/api/trees/${treeId}/stories/${storyId}`, {
      method: 'DELETE',
    });
    return parseJson<{ deleted: boolean }>(res);
  },

  inviteCollaborator: async (treeId: number, email: string, role: string) => {
    const res = await authFetch(`/api/trees/${treeId}/collaborators`, {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
    return parseJson<{ collaborator: unknown }>(res);
  },

  updateCollaborator: async (
    treeId: number,
    collabId: number,
    payload: { role?: string; revoke?: boolean },
  ) => {
    const res = await authFetch(`/api/trees/${treeId}/collaborators/${collabId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJson<{ collaborator: unknown }>(res);
  },

  // Arisan
  createArisanGroup: async (payload: Record<string, unknown>) => {
    const res = await authFetch('/api/arisan', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ group: { id: number } }>(res);
  },

  getArisanDetail: async (groupId: number): Promise<ArisanGroupDetail> => {
    const res = await authFetch(`/api/arisan/${groupId}`);
    return parseJson<ArisanGroupDetail>(res);
  },

  addArisanMember: async (groupId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/arisan/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ member: unknown }>(res);
  },

  createArisanPeriod: async (groupId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/arisan/${groupId}/periods`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ period: unknown }>(res);
  },

  recordArisanPayment: async (groupId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/arisan/${groupId}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ payment: unknown }>(res);
  },

  reverseArisanPayment: async (groupId: number, paymentId: number, reason: string) => {
    const res = await authFetch(`/api/arisan/${groupId}/payments/${paymentId}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return parseJson<{ reversed: boolean }>(res);
  },

  createCashTransaction: async (groupId: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/arisan/${groupId}/transactions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ transaction: unknown }>(res);
  },

  assignArisanWinner: async (
    groupId: number,
    periodId: number,
    payload: Record<string, unknown>,
  ) => {
    const res = await authFetch(`/api/arisan/${groupId}/periods/${periodId}/winner`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ period: unknown; winner: { displayName: string } }>(res);
  },

  archiveArisanGroup: async (groupId: number) => {
    const res = await authFetch(`/api/arisan/${groupId}`, { method: 'DELETE' });
    return parseJson<{ archived: boolean }>(res);
  },
};
