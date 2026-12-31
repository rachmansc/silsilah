export type TreeRole = 'owner' | 'admin' | 'editor' | 'viewer';
export type TreeVisibility = 'private' | 'members' | 'public_limited';
export type PrivacyLevel = 'public' | 'family' | 'private';
export type DataStatus = 'confirmed' | 'estimated' | 'unknown';
export type RelationshipType = 'parent_child' | 'partner';
export type RelationshipSubtype =
  | 'biological'
  | 'adoptive'
  | 'step'
  | 'guardian'
  | 'married'
  | 'divorced'
  | 'other';

export type ArisanRole = 'ketua' | 'bendahara' | 'anggota';
export type ArisanFrequency = 'monthly' | 'biweekly' | 'weekly';
export type ArisanDrawMethod = 'lottery' | 'sequence' | 'consensus' | 'manual';

export interface UserProfile {
  id: number;
  uid: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

export type BannerCategory = 'pengumuman' | 'hari_raya' | 'ucapan' | 'acara' | 'lainnya';
export type BannerTheme = 'navy' | 'emerald' | 'amber' | 'rose' | 'indigo';
export type BannerCtaSection = 'tree' | 'members' | 'arisan' | 'stories' | 'access';

export interface TreeBannerConfig {
  category: BannerCategory;
  title: string;
  message: string;
  dateLabel?: string;
  theme: BannerTheme;
  ctaLabel?: string;
  ctaSection?: BannerCtaSection;
}

export interface FamilyTreeSummary {
  id: number;
  ownerId: number;
  ownerUid?: string;
  name: string;
  description: string;
  visibility: TreeVisibility;
  shareToken: string | null;
  shareExpiresAt: string | null;
  bannerConfig?: TreeBannerConfig | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  role: TreeRole;
  memberCount: number;
  livingCount: number;
  completeCount: number;
  generationCount: number;
}

export interface FamilyMember {
  id: number;
  familyTreeId: number;
  fullName: string;
  nickname: string;
  gender: string;
  birthDate: string;
  birthDateIsEstimated: boolean;
  deathDate: string;
  deathDateIsEstimated: boolean;
  isLiving: boolean;
  birthPlace: string;
  residence: string;
  occupation: string;
  education: string;
  biography: string;
  profilePhotoUrl: string;
  privacyLevel: PrivacyLevel;
  dataStatus: DataStatus;
  branchName: string;
  notes: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FamilyRelationship {
  id: number;
  familyTreeId: number;
  fromMemberId: number;
  toMemberId: number;
  relationshipType: RelationshipType;
  subtype: RelationshipSubtype;
  startDate: string;
  endDate: string;
  verificationSource: string;
  notes: string;
  createdAt: string;
}

export interface FamilyStory {
  id: number;
  familyTreeId: number;
  memberId: number | null;
  title: string;
  content: string;
  eventDate: string;
  mediaUrl: string;
  mediaCaption: string;
  mediaType: 'story' | 'photo' | 'document';
  privacyLevel: PrivacyLevel;
  isHighlighted: boolean;
  createdAt: string;
}

export type CollaboratorStatus =
  | 'pending_approval'
  | 'invited'
  | 'active'
  | 'rejected'
  | 'revoked';

export interface TreeCollaborator {
  id: number;
  familyTreeId: number;
  userId: number | null;
  memberUid?: string | null;
  userName: string | null;
  userEmail: string | null;
  invitedEmail: string | null;
  role: TreeRole;
  requestedRole?: TreeRole | null;
  status: CollaboratorStatus;
  inviteToken: string | null;
  requestNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  joinedAt: string | null;
}

export interface AccessRequest {
  id: number;
  targetOwnerUid: string;
  familyTreeId: number;
  treeName: string;
  requesterUid: string;
  requesterName: string;
  requesterEmail: string;
  requestedRole: 'admin' | 'editor' | 'viewer';
  approvedRole: 'admin' | 'editor' | 'viewer' | null;
  requestNote: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ArisanGroupSummary {
  id: number;
  familyTreeId: number | null;
  familyTreeName: string | null;
  ownerId: number;
  name: string;
  description: string;
  contributionAmount: number;
  currency: string;
  frequency: ArisanFrequency;
  dueDay: number;
  penaltyEnabled: boolean;
  penaltyAmount: number;
  drawMethod: ArisanDrawMethod;
  rules: string;
  status: 'active' | 'archived';
  createdAt: string;
  myRole: ArisanRole;
  participantCount: number;
  periodCount: number;
  paidRate: number;
  cashBalance: number;
}

export interface ArisanMember {
  id: number;
  groupId: number;
  familyMemberId: number | null;
  userId: number | null;
  displayName: string;
  contactNote: string;
  role: ArisanRole;
  sequenceNumber: number;
  status: 'active' | 'inactive';
  joinedAt: string;
}

export interface ArisanPeriod {
  id: number;
  groupId: number;
  periodNumber: number;
  title: string;
  dueDate: string;
  meetingDate: string;
  contributionAmount: number;
  status: 'open' | 'closed';
  winnerMemberId: number | null;
  payoutAmount: number;
  drawMethodUsed: string;
  drawExecutedBy: string;
  drawExecutedAt: string | null;
  drawNotes: string;
  createdAt: string;
}

export interface ArisanPayment {
  id: number;
  groupId: number;
  periodId: number;
  arisanMemberId: number;
  amount: number;
  penaltyPaid: number;
  paidAt: string;
  method: 'transfer' | 'tunai' | 'ewallet';
  status: 'paid' | 'partial' | 'unpaid' | 'late';
  isOverpayment: boolean;
  proofUrl: string;
  notes: string;
  verifiedBy: string;
  isReversed: boolean;
  reversalReason: string;
  createdAt: string;
}

export interface ArisanCashTransaction {
  id: number;
  groupId: number;
  type: 'income' | 'expense' | 'adjustment';
  category: string;
  amount: number;
  signedDelta: number;
  transactionDate: string;
  description: string;
  referencePaymentId: number | null;
  recordedBy: string;
  createdAt: string;
}

export interface ArisanGroupDetail {
  group: ArisanGroupSummary;
  members: ArisanMember[];
  periods: ArisanPeriod[];
  payments: ArisanPayment[];
  transactions: ArisanCashTransaction[];
  auditLogs: AuditLogEntry[];
}

export interface AuditLogEntry {
  id: number;
  familyTreeId: number | null;
  arisanGroupId: number | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface TreeDetailPayload {
  tree: FamilyTreeSummary;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  stories: FamilyStory[];
  collaborators: TreeCollaborator[];
  accessRequests?: AccessRequest[];
  auditLogs: AuditLogEntry[];
}

export interface PublicTreePayload {
  tree: {
    id: number;
    name: string;
    description: string;
    visibility: TreeVisibility;
  };
  members: FamilyMember[];
  relationships: FamilyRelationship[];
}
