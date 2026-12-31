import { firestoreStore, resetFirestoreStoreCache } from './firestoreStore.ts';
import type {
  ArisanGroupDetail,
  ArisanGroupSummary,
  AuditLogEntry,
  FamilyTreeSummary,
  PublicTreePayload,
  TreeDetailPayload,
  UserProfile,
} from '../types/domain.ts';

export { resetFirestoreStoreCache };

export interface BootstrapResponse {
  user: UserProfile;
  trees: FamilyTreeSummary[];
  arisanGroups: ArisanGroupSummary[];
  recentActivity: AuditLogEntry[];
}

export const api = {
  getPublicTree: async (shareToken: string): Promise<PublicTreePayload> => {
    const res = await fetch(`/api/public/trees/${encodeURIComponent(shareToken)}`);
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new Error('Tautan publik tidak tersedia pada lingkungan ini.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Gagal memuat tautan publik (${res.status})`);
    }
    return data as PublicTreePayload;
  },

  bootstrap: (): Promise<BootstrapResponse> => firestoreStore.bootstrap(),

  updateProfile: (name: string, avatarUrl?: string) =>
    firestoreStore.updateProfile(name, avatarUrl),

  seedDemoWorkspace: () => firestoreStore.seedDemoWorkspace(),

  createTree: (payload: { name: string; description?: string; visibility?: string }) =>
    firestoreStore.createTree(payload),

  getTreeDetail: (treeId: number): Promise<TreeDetailPayload> =>
    firestoreStore.getTreeDetail(treeId),

  updateTree: (
    treeId: number,
    payload: {
      name?: string;
      description?: string;
      visibility?: string;
      regenerateShareToken?: boolean;
      revokeShareToken?: boolean;
      shareExpiryDays?: number | null;
      bannerConfig?: import('../types/domain.ts').TreeBannerConfig | null;
    },
  ) => firestoreStore.updateTree(treeId, payload),

  archiveTree: (treeId: number) => firestoreStore.archiveTree(treeId),

  createMember: (treeId: number, payload: Record<string, unknown>) =>
    firestoreStore.createMember(treeId, payload),

  updateMember: (treeId: number, memberId: number, payload: Record<string, unknown>) =>
    firestoreStore.updateMember(treeId, memberId, payload),

  archiveMember: (treeId: number, memberId: number, archive: boolean) =>
    firestoreStore.archiveMember(treeId, memberId, archive),

  importMembersCsv: (treeId: number, rows: Array<Record<string, unknown>>) =>
    firestoreStore.importMembersCsv(treeId, rows),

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
  ) => firestoreStore.createRelationship(treeId, payload),

  deleteRelationship: (treeId: number, relId: number) =>
    firestoreStore.deleteRelationship(treeId, relId),

  createStory: (treeId: number, payload: Record<string, unknown>) =>
    firestoreStore.createStory(treeId, payload),

  toggleStoryHighlight: (treeId: number, storyId: number, isHighlighted: boolean) =>
    firestoreStore.toggleStoryHighlight(treeId, storyId, isHighlighted),

  deleteStory: (treeId: number, storyId: number) =>
    firestoreStore.deleteStory(treeId, storyId),

  inviteCollaborator: (
    treeId: number,
    email: string,
    role: string,
    options?: {
      userName?: string;
      requireApproval?: boolean;
      activateImmediately?: boolean;
      requestNote?: string;
    },
  ) => firestoreStore.inviteCollaborator(treeId, email, role, options),

  updateCollaborator: (
    treeId: number,
    collabId: number,
    payload: {
      role?: string;
      revoke?: boolean;
      action?: 'approve' | 'reject' | 'revoke' | 'restore';
      reviewNote?: string;
    },
  ) => firestoreStore.updateCollaborator(treeId, collabId, payload),

  submitAccessRequest: (payload: {
    targetOwnerUid: string;
    familyTreeId: number;
    treeName: string;
    requestedRole: 'admin' | 'editor' | 'viewer';
    requestNote?: string;
  }) => firestoreStore.submitAccessRequest(payload),

  listMyAccessRequests: () => firestoreStore.listMyAccessRequests(),

  reviewAccessRequest: (
    requestId: number,
    payload: {
      decision: 'approved' | 'rejected';
      approvedRole?: 'admin' | 'editor' | 'viewer';
      reviewNote?: string;
    },
  ) => firestoreStore.reviewAccessRequest(requestId, payload),

  createArisanGroup: (payload: Record<string, unknown>) =>
    firestoreStore.createArisanGroup(payload),

  getArisanDetail: (groupId: number): Promise<ArisanGroupDetail> =>
    firestoreStore.getArisanDetail(groupId),

  addArisanMember: (groupId: number, payload: Record<string, unknown>) =>
    firestoreStore.addArisanMember(groupId, payload),

  createArisanPeriod: (groupId: number, payload: Record<string, unknown>) =>
    firestoreStore.createArisanPeriod(groupId, payload),

  recordArisanPayment: (groupId: number, payload: Record<string, unknown>) =>
    firestoreStore.recordArisanPayment(groupId, payload),

  reverseArisanPayment: (groupId: number, paymentId: number, reason: string) =>
    firestoreStore.reverseArisanPayment(groupId, paymentId, reason),

  createCashTransaction: (groupId: number, payload: Record<string, unknown>) =>
    firestoreStore.createCashTransaction(groupId, payload),

  assignArisanWinner: (groupId: number, periodId: number, payload: Record<string, unknown>) =>
    firestoreStore.assignArisanWinner(groupId, periodId, payload),

  archiveArisanGroup: (groupId: number) => firestoreStore.archiveArisanGroup(groupId),
};
