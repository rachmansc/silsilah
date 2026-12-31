import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import { localFallback } from './localFallback.ts';
import type {
  AccessRequest,
  ArisanCashTransaction,
  ArisanDrawMethod,
  ArisanFrequency,
  ArisanGroupDetail,
  ArisanGroupSummary,
  ArisanMember,
  ArisanPayment,
  ArisanPeriod,
  ArisanRole,
  AuditLogEntry,
  CollaboratorStatus,
  DataStatus,
  FamilyMember,
  FamilyRelationship,
  FamilyStory,
  FamilyTreeSummary,
  PrivacyLevel,
  RelationshipSubtype,
  RelationshipType,
  TreeBannerConfig,
  TreeCollaborator,
  TreeDetailPayload,
  TreeRole,
  TreeVisibility,
  UserProfile,
} from '../types/domain.ts';
import { computeGenerations } from '../utils/kinship.ts';

const QUERY_LIMIT = 500;
const MAX_MEDIA_LENGTH = 950000;

let idSeq = 0;
function nextNumericId(): number {
  idSeq = (idSeq + 1) % 1000;
  return Date.now() * 1000 + idSeq;
}

interface TreeAccessContext {
  ownerUid: string;
  role: TreeRole;
}

let cachedEnsuredUid: string | null = null;
let cachedProfile: UserProfile | null = null;
const treeContextCache = new Map<number, TreeAccessContext>();

export function resetFirestoreStoreCache(): void {
  cachedEnsuredUid = null;
  cachedProfile = null;
  treeContextCache.clear();
}

function clamp(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampRaw(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
    return ((val as { toDate: () => Date }).toDate()).toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function toNullableStr(val: unknown): string | null {
  if (typeof val === 'string' && val.length > 0) return val;
  return null;
}

function toNullableNum(val: unknown): number | null {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function assertMediaSize(url: string, label: string): void {
  if (url.length > MAX_MEDIA_LENGTH) {
    throw new Error(`${label} terlalu besar untuk disimpan di database. Unggah ulang gambar (maks. 3 MB) agar otomatis dioptimalkan.`);
  }
}

async function requireUser() {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }
  return user;
}

async function ensureUserDoc(): Promise<{ uid: string; profile: UserProfile }> {
  const user = await requireUser();
  const uid = user.uid;
  const path = `users/${uid}`;

  if (cachedEnsuredUid === uid && cachedProfile) {
    return { uid, profile: cachedProfile };
  }

  const userRef = doc(db, 'users', uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (snap.exists()) {
    const d = snap.data();
    const profile: UserProfile = {
      id: 1,
      uid,
      name: clamp(d.name, 120) || user.displayName || user.email?.split('@')[0] || 'Pengguna',
      email: clamp(d.email, 200) || user.email || '',
      avatarUrl: toNullableStr(d.avatarUrl) ?? user.photoURL ?? null,
    };
    cachedEnsuredUid = uid;
    cachedProfile = profile;
    return { uid, profile };
  }

  const name = clamp(user.displayName || user.email?.split('@')[0] || 'Pengguna', 120) || 'Pengguna';
  const email = clamp(user.email || '', 200);
  const avatarUrl = clamp(user.photoURL || '', 2000);

  const payload: Record<string, unknown> = {
    uid,
    name,
    email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (avatarUrl) {
    payload.avatarUrl = avatarUrl;
  }

  try {
    await setDoc(userRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const profile: UserProfile = {
    id: 1,
    uid,
    name,
    email,
    avatarUrl: avatarUrl || null,
  };
  cachedEnsuredUid = uid;
  cachedProfile = profile;
  return { uid, profile };
}

async function listSubcollection<T>(
  uid: string,
  subcollection: string,
  mapper: (data: Record<string, unknown>) => T,
): Promise<T[]> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', uid, subcollection),
      where('ownerUid', '==', uid),
      limit(QUERY_LIMIT),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapper(d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function listTreeSubcollection<T>(
  ownerUid: string,
  treeId: number,
  subcollection: string,
  mapper: (data: Record<string, unknown>) => T,
): Promise<T[]> {
  const path = `users/${ownerUid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', ownerUid, subcollection),
      where('familyTreeId', '==', treeId),
      limit(QUERY_LIMIT),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapper(d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

interface WorkspaceAccessRecord {
  id: string;
  ownerUid: string;
  memberUid: string;
  memberEmail: string;
  memberName: string;
  status: 'active' | 'revoked';
  allowedTreeIds: number[];
  editorTreeIds: number[];
  adminTreeIds: number[];
}

interface TreeEmailGrantRecord {
  docId: string;
  id: number;
  ownerUid: string;
  familyTreeId: number;
  memberEmail: string;
  role: 'admin' | 'editor' | 'viewer';
  status: 'active' | 'revoked';
}

function hashEmailKey(emailLower: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < emailLower.length; i++) {
    const c = emailLower.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function emailGrantDocId(ownerUid: string, familyTreeId: number, emailLower: string): string {
  return `${ownerUid}_${familyTreeId}_${hashEmailKey(emailLower)}`;
}

function toNumberList(val: unknown): number[] {
  if (!Array.isArray(val)) return [];
  return Array.from(
    new Set(val.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)),
  ).slice(0, 50);
}

function mapWorkspaceAccessDoc(docId: string, d: Record<string, unknown>): WorkspaceAccessRecord {
  return {
    id: docId,
    ownerUid: String(d.ownerUid ?? ''),
    memberUid: String(d.memberUid ?? ''),
    memberEmail: String(d.memberEmail ?? '').toLowerCase(),
    memberName: String(d.memberName ?? ''),
    status: d.status === 'revoked' ? 'revoked' : 'active',
    allowedTreeIds: toNumberList(d.allowedTreeIds),
    editorTreeIds: toNumberList(d.editorTreeIds),
    adminTreeIds: toNumberList(d.adminTreeIds),
  };
}

function mapTreeEmailGrantDoc(docId: string, d: Record<string, unknown>): TreeEmailGrantRecord {
  return {
    docId,
    id: Number(d.id) || 0,
    ownerUid: String(d.ownerUid ?? ''),
    familyTreeId: Number(d.familyTreeId) || 0,
    memberEmail: String(d.memberEmail ?? '').toLowerCase(),
    role: d.role === 'admin' || d.role === 'editor' ? d.role : 'viewer',
    status: d.status === 'revoked' ? 'revoked' : 'active',
  };
}

function deriveRoleFromAccess(access: WorkspaceAccessRecord, treeId: number): TreeRole | null {
  if (access.status !== 'active' || !access.allowedTreeIds.includes(treeId)) return null;
  if (access.adminTreeIds.includes(treeId)) return 'admin';
  if (access.editorTreeIds.includes(treeId)) return 'editor';
  return 'viewer';
}

function roleRank(role: TreeRole | null): number {
  if (role === 'owner') return 4;
  if (role === 'admin') return 3;
  if (role === 'editor') return 2;
  if (role === 'viewer') return 1;
  return 0;
}

function applyRoleToLists(
  prev: { allowedTreeIds: number[]; editorTreeIds: number[]; adminTreeIds: number[] },
  treeId: number,
  role: 'admin' | 'editor' | 'viewer' | null,
): {
  allowedTreeIds: number[];
  editorTreeIds: number[];
  adminTreeIds: number[];
  status: 'active' | 'revoked';
} {
  const allowed = prev.allowedTreeIds.filter((id) => id !== treeId);
  const editor = prev.editorTreeIds.filter((id) => id !== treeId);
  const admin = prev.adminTreeIds.filter((id) => id !== treeId);

  if (role) {
    allowed.push(treeId);
    if (role === 'editor' || role === 'admin') editor.push(treeId);
    if (role === 'admin') admin.push(treeId);
  }

  const dedupe = (arr: number[]) => Array.from(new Set(arr)).slice(0, 50);
  const nextAllowed = dedupe(allowed);
  const nextEditor = dedupe(editor).filter((id) => nextAllowed.includes(id));
  const nextAdmin = dedupe(admin).filter((id) => nextEditor.includes(id));

  return {
    allowedTreeIds: nextAllowed,
    editorTreeIds: nextEditor,
    adminTreeIds: nextAdmin,
    status: nextAllowed.length > 0 ? 'active' : 'revoked',
  };
}

async function upsertOwnerWorkspaceAccess(
  ownerUid: string,
  memberUid: string,
  memberEmail: string,
  memberName: string,
  treeId: number,
  role: 'admin' | 'editor' | 'viewer' | null,
): Promise<void> {
  if (!memberUid || memberUid === ownerUid) return;
  const accessId = `${ownerUid}_${memberUid}`;
  const ref = doc(db, 'workspaceAccess', accessId);
  const cleanEmail = clamp(memberEmail, 200).toLowerCase();
  const cleanName = clamp(memberName, 120) || cleanEmail || 'Anggota Keluarga';

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = mapWorkspaceAccessDoc(accessId, snap.data() as Record<string, unknown>);
      const next = applyRoleToLists(existing, treeId, role);
      await updateDoc(ref, {
        memberName: cleanName,
        status: next.status,
        allowedTreeIds: next.allowedTreeIds,
        editorTreeIds: next.editorTreeIds,
        adminTreeIds: next.adminTreeIds,
        updatedAt: serverTimestamp(),
      });
    } else if (role) {
      const next = applyRoleToLists(
        { allowedTreeIds: [], editorTreeIds: [], adminTreeIds: [] },
        treeId,
        role,
      );
      await setDoc(ref, {
        ownerUid,
        memberUid,
        memberEmail: cleanEmail,
        memberName: cleanName,
        status: 'active',
        allowedTreeIds: next.allowedTreeIds,
        editorTreeIds: next.editorTreeIds,
        adminTreeIds: next.adminTreeIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaceAccess/${accessId}`);
  }
}

async function upsertTreeEmailGrant(
  ownerUid: string,
  familyTreeId: number,
  email: string,
  role: 'admin' | 'editor' | 'viewer',
  status: 'active' | 'revoked',
): Promise<void> {
  const emailLower = clamp(email, 200).toLowerCase();
  if (!emailLower || !emailLower.includes('@')) return;
  const grantId = emailGrantDocId(ownerUid, familyTreeId, emailLower);
  const ref = doc(db, 'treeEmailGrants', grantId);
  const isOwnerCaller = auth.currentUser?.uid === ownerUid;

  try {
    if (isOwnerCaller) {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          role,
          status,
          updatedAt: serverTimestamp(),
        });
      } else if (status === 'active') {
        await setDoc(ref, {
          id: nextNumericId(),
          ownerUid,
          familyTreeId,
          memberEmail: emailLower,
          role,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }

    // Tree Admin caller: update existing grant directly, or create when not yet present
    try {
      await updateDoc(ref, {
        role,
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (updateErr) {
      const code =
        typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
          ? String((updateErr as { code?: unknown }).code ?? '')
          : '';
      if (code === 'not-found') {
        if (status === 'active') {
          await setDoc(ref, {
            id: nextNumericId(),
            ownerUid,
            familyTreeId,
            memberEmail: emailLower,
            role,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }
      throw updateErr;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `treeEmailGrants/${grantId}`);
  }
}

async function syncOwnerWorkspaceAccessByEmail(
  ownerUid: string,
  email: string,
  treeId: number,
  role: 'admin' | 'editor' | 'viewer' | null,
  knownMemberUid?: string | null,
  fallbackName?: string | null,
): Promise<void> {
  const emailLower = clamp(email, 200).toLowerCase();
  if (knownMemberUid && knownMemberUid !== ownerUid) {
    await upsertOwnerWorkspaceAccess(
      ownerUid,
      knownMemberUid,
      emailLower,
      fallbackName || emailLower,
      treeId,
      role,
    );
    return;
  }
  if (!emailLower) return;
  try {
    const q = query(
      collection(db, 'workspaceAccess'),
      where('ownerUid', '==', ownerUid),
      limit(200),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const rec = mapWorkspaceAccessDoc(d.id, d.data() as Record<string, unknown>);
      if (rec.memberEmail === emailLower) {
        await upsertOwnerWorkspaceAccess(
          ownerUid,
          rec.memberUid,
          rec.memberEmail,
          fallbackName || rec.memberName,
          treeId,
          role,
        );
      }
    }
  } catch {
    // Non-blocking fallback when member has not claimed access yet
  }
}

async function backfillOwnerEmailGrants(
  ownerUid: string,
  collaborators: TreeCollaborator[],
): Promise<void> {
  const activeCollabs = collaborators.filter(
    (c) => c.status === 'active' && c.role !== 'owner' && (c.userEmail || c.invitedEmail),
  );
  for (const c of activeCollabs) {
    const emailLower = (c.userEmail || c.invitedEmail || '').trim().toLowerCase();
    if (!emailLower || !emailLower.includes('@')) continue;
    const validRole: 'admin' | 'editor' | 'viewer' =
      c.role === 'admin' || c.role === 'editor' ? c.role : 'viewer';
    const grantId = emailGrantDocId(ownerUid, c.familyTreeId, emailLower);
    try {
      const ref = doc(db, 'treeEmailGrants', grantId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          id: nextNumericId(),
          ownerUid,
          familyTreeId: c.familyTreeId,
          memberEmail: emailLower,
          role: validRole,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking background sync
    }
  }
}

async function syncMySharedAccess(
  uid: string,
  profile: UserProfile,
): Promise<WorkspaceAccessRecord[]> {
  const emailLower = clamp(profile.email, 200).toLowerCase();
  const cleanName = clamp(profile.name, 120) || emailLower || 'Anggota Keluarga';

  const [existingAccessList, myRequests, myEmailGrants] = await Promise.all([
    getDocs(query(collection(db, 'workspaceAccess'), where('memberUid', '==', uid), limit(100)))
      .then((snap) =>
        snap.docs.map((d) => mapWorkspaceAccessDoc(d.id, d.data() as Record<string, unknown>)),
      )
      .catch(() => [] as WorkspaceAccessRecord[]),
    getDocs(query(collection(db, 'accessRequests'), where('requesterUid', '==', uid), limit(200)))
      .then((snap) => snap.docs.map((d) => mapAccessRequestDoc(d.data() as Record<string, unknown>)))
      .catch(() => [] as AccessRequest[]),
    emailLower
      ? getDocs(
          query(
            collection(db, 'treeEmailGrants'),
            where('memberEmail', '==', emailLower),
            limit(100),
          ),
        )
          .then((snap) =>
            snap.docs.map((d) => mapTreeEmailGrantDoc(d.id, d.data() as Record<string, unknown>)),
          )
          .catch(() => [] as TreeEmailGrantRecord[])
      : Promise.resolve([] as TreeEmailGrantRecord[]),
  ]);

  const accessByOwner = new Map<string, WorkspaceAccessRecord>();
  for (const rec of existingAccessList) {
    accessByOwner.set(rec.ownerUid, rec);
  }

  // 1. Claim any active email-based grants not yet reflected in workspaceAccess
  for (const g of myEmailGrants) {
    if (g.status !== 'active' || !g.ownerUid || g.ownerUid === uid || g.familyTreeId <= 0) {
      continue;
    }
    const existing = accessByOwner.get(g.ownerUid);
    const accessId = `${g.ownerUid}_${uid}`;
    const ref = doc(db, 'workspaceAccess', accessId);

    if (!existing) {
      const next = applyRoleToLists(
        { allowedTreeIds: [], editorTreeIds: [], adminTreeIds: [] },
        g.familyTreeId,
        g.role,
      );
      try {
        await setDoc(ref, {
          ownerUid: g.ownerUid,
          memberUid: uid,
          memberEmail: emailLower,
          memberName: cleanName,
          status: 'active',
          allowedTreeIds: next.allowedTreeIds,
          editorTreeIds: next.editorTreeIds,
          adminTreeIds: next.adminTreeIds,
          sourceEmailGrantId: g.docId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        accessByOwner.set(g.ownerUid, {
          id: accessId,
          ownerUid: g.ownerUid,
          memberUid: uid,
          memberEmail: emailLower,
          memberName: cleanName,
          status: 'active',
          allowedTreeIds: next.allowedTreeIds,
          editorTreeIds: next.editorTreeIds,
          adminTreeIds: next.adminTreeIds,
        });
      } catch {
        // Non-blocking: continue checking remaining grants
      }
    } else {
      const currentRole = deriveRoleFromAccess(existing, g.familyTreeId);
      if (existing.status !== 'active' || roleRank(currentRole) < roleRank(g.role)) {
        const nextAllowed = Array.from(new Set([...existing.allowedTreeIds, g.familyTreeId])).slice(
          0,
          50,
        );
        const nextEditor =
          g.role === 'editor' || g.role === 'admin'
            ? Array.from(new Set([...existing.editorTreeIds, g.familyTreeId])).slice(0, 50)
            : existing.editorTreeIds;
        const nextAdmin =
          g.role === 'admin'
            ? Array.from(new Set([...existing.adminTreeIds, g.familyTreeId])).slice(0, 50)
            : existing.adminTreeIds;
        try {
          await updateDoc(ref, {
            memberName: cleanName,
            status: 'active',
            allowedTreeIds: nextAllowed,
            editorTreeIds: nextEditor,
            adminTreeIds: nextAdmin,
            sourceEmailGrantId: g.docId,
            updatedAt: serverTimestamp(),
          });
          accessByOwner.set(g.ownerUid, {
            ...existing,
            memberName: cleanName,
            status: 'active',
            allowedTreeIds: nextAllowed,
            editorTreeIds: nextEditor,
            adminTreeIds: nextAdmin,
          });
        } catch {
          // Non-blocking
        }
      }
    }
  }

  // 2. Auto-claim legacy approved accessRequests for users approved before workspaceAccess existed
  const approvedRequests = myRequests.filter(
    (r) => r.status === 'approved' && r.targetOwnerUid && r.targetOwnerUid !== uid,
  );
  for (const req of approvedRequests) {
    if (accessByOwner.has(req.targetOwnerUid)) continue;
    const finalRole: 'admin' | 'editor' | 'viewer' = req.approvedRole ?? req.requestedRole;
    const accessId = `${req.targetOwnerUid}_${uid}`;
    const ref = doc(db, 'workspaceAccess', accessId);
    const next = applyRoleToLists(
      { allowedTreeIds: [], editorTreeIds: [], adminTreeIds: [] },
      req.familyTreeId,
      finalRole,
    );
    try {
      await setDoc(ref, {
        ownerUid: req.targetOwnerUid,
        memberUid: uid,
        memberEmail: emailLower,
        memberName: cleanName,
        status: 'active',
        allowedTreeIds: next.allowedTreeIds,
        editorTreeIds: next.editorTreeIds,
        adminTreeIds: next.adminTreeIds,
        sourceRequestId: String(req.id),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      accessByOwner.set(req.targetOwnerUid, {
        id: accessId,
        ownerUid: req.targetOwnerUid,
        memberUid: uid,
        memberEmail: emailLower,
        memberName: cleanName,
        status: 'active',
        allowedTreeIds: next.allowedTreeIds,
        editorTreeIds: next.editorTreeIds,
        adminTreeIds: next.adminTreeIds,
      });
    } catch {
      // Non-blocking
    }
  }

  return Array.from(accessByOwner.values()).filter(
    (a) => a.status === 'active' && a.allowedTreeIds.length > 0,
  );
}

async function resolveTreeContext(
  treeId: number,
): Promise<{ currentUid: string; profile: UserProfile; targetOwnerUid: string; role: TreeRole }> {
  const { uid, profile } = await ensureUserDoc();
  const cached = treeContextCache.get(treeId);
  if (cached) {
    return {
      currentUid: uid,
      profile,
      targetOwnerUid: cached.ownerUid,
      role: cached.role,
    };
  }

  // Check own tree first
  try {
    const ownSnap = await getDoc(doc(db, 'users', uid, 'trees', String(treeId)));
    if (ownSnap.exists()) {
      treeContextCache.set(treeId, { ownerUid: uid, role: 'owner' });
      return { currentUid: uid, profile, targetOwnerUid: uid, role: 'owner' };
    }
  } catch {
    // Fall through to shared access lookup
  }

  // Check shared workspaceAccess
  const sharedAccesses = await syncMySharedAccess(uid, profile);
  for (const access of sharedAccesses) {
    const role = deriveRoleFromAccess(access, treeId);
    if (role) {
      treeContextCache.set(treeId, { ownerUid: access.ownerUid, role });
      return { currentUid: uid, profile, targetOwnerUid: access.ownerUid, role };
    }
  }

  return { currentUid: uid, profile, targetOwnerUid: uid, role: 'owner' };
}

async function listScopedTreeSubcollection<T extends { familyTreeId?: number | null }>(
  currentUid: string,
  targetOwnerUid: string,
  treeId: number,
  subcollection: string,
  mapper: (data: Record<string, unknown>) => T,
): Promise<T[]> {
  if (targetOwnerUid === currentUid) {
    const all = await listSubcollection(currentUid, subcollection, mapper);
    return all.filter((item) => item.familyTreeId === treeId);
  }
  return listTreeSubcollection(targetOwnerUid, treeId, subcollection, mapper);
}

interface RawTreeDoc {
  id: number;
  ownerId: number;
  ownerUid: string;
  name: string;
  description: string;
  visibility: TreeVisibility;
  shareToken: string | null;
  shareExpiresAt: string | null;
  bannerConfig: TreeBannerConfig | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const VALID_BANNER_CATEGORIES = new Set<TreeBannerConfig['category']>([
  'pengumuman',
  'hari_raya',
  'ucapan',
  'acara',
  'lainnya',
]);
const VALID_BANNER_THEMES = new Set<TreeBannerConfig['theme']>([
  'navy',
  'emerald',
  'amber',
  'rose',
  'indigo',
]);
const VALID_BANNER_SECTIONS = new Set<NonNullable<TreeBannerConfig['ctaSection']>>([
  'tree',
  'members',
  'arisan',
  'stories',
  'access',
]);

function parseBannerConfig(raw: unknown): TreeBannerConfig | null {
  if (!raw) return null;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return null;
  const title = clamp(obj.title, 120);
  const message = clamp(obj.message, 400);
  if (!title && !message) return null;
  const categoryRaw = String(obj.category ?? 'pengumuman') as TreeBannerConfig['category'];
  const themeRaw = String(obj.theme ?? 'navy') as TreeBannerConfig['theme'];
  const ctaSectionRaw = String(obj.ctaSection ?? 'tree') as NonNullable<
    TreeBannerConfig['ctaSection']
  >;
  return {
    category: VALID_BANNER_CATEGORIES.has(categoryRaw) ? categoryRaw : 'pengumuman',
    title: title || 'Pengumuman Keluarga',
    message,
    dateLabel: clamp(obj.dateLabel, 80) || undefined,
    theme: VALID_BANNER_THEMES.has(themeRaw) ? themeRaw : 'navy',
    ctaLabel: clamp(obj.ctaLabel, 40) || undefined,
    ctaSection: VALID_BANNER_SECTIONS.has(ctaSectionRaw) ? ctaSectionRaw : 'tree',
  };
}

function serializeBannerConfig(config: TreeBannerConfig | null): string | null {
  if (!config) return null;
  const title = clamp(config.title, 120);
  const message = clamp(config.message, 400);
  if (!title && !message) return null;
  const sanitized: TreeBannerConfig = {
    category: VALID_BANNER_CATEGORIES.has(config.category) ? config.category : 'pengumuman',
    title: title || 'Pengumuman Keluarga',
    message,
    theme: VALID_BANNER_THEMES.has(config.theme) ? config.theme : 'navy',
  };
  const dateLabel = clamp(config.dateLabel, 80);
  if (dateLabel) sanitized.dateLabel = dateLabel;
  const ctaLabel = clamp(config.ctaLabel, 40);
  if (ctaLabel) sanitized.ctaLabel = ctaLabel;
  if (config.ctaSection && VALID_BANNER_SECTIONS.has(config.ctaSection)) {
    sanitized.ctaSection = config.ctaSection;
  }
  const encoded = JSON.stringify(sanitized);
  return encoded.length <= 1500 ? encoded : encoded.slice(0, 1500);
}

interface RawArisanGroupDoc {
  id: number;
  familyTreeId: number | null;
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
}

function mapTreeDoc(d: Record<string, unknown>): RawTreeDoc {
  return {
    id: Number(d.id),
    ownerId: 1,
    ownerUid: String(d.ownerUid ?? ''),
    name: String(d.name ?? ''),
    description: String(d.description ?? ''),
    visibility: (d.visibility as TreeVisibility) || 'private',
    shareToken: toNullableStr(d.shareToken),
    shareExpiresAt: toNullableStr(d.shareExpiresAt),
    bannerConfig: parseBannerConfig(d.bannerConfig),
    archivedAt: toNullableStr(d.archivedAt),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

function mapMemberDoc(d: Record<string, unknown>): FamilyMember {
  return {
    id: Number(d.id),
    familyTreeId: Number(d.familyTreeId),
    fullName: String(d.fullName ?? ''),
    nickname: String(d.nickname ?? ''),
    gender: String(d.gender ?? ''),
    birthDate: String(d.birthDate ?? ''),
    birthDateIsEstimated: Boolean(d.birthDateIsEstimated),
    deathDate: String(d.deathDate ?? ''),
    deathDateIsEstimated: Boolean(d.deathDateIsEstimated),
    isLiving: Boolean(d.isLiving),
    birthPlace: String(d.birthPlace ?? ''),
    residence: String(d.residence ?? ''),
    occupation: String(d.occupation ?? ''),
    education: String(d.education ?? ''),
    biography: String(d.biography ?? ''),
    profilePhotoUrl: String(d.profilePhotoUrl ?? ''),
    privacyLevel: (d.privacyLevel as PrivacyLevel) || 'family',
    dataStatus: (d.dataStatus as DataStatus) || 'confirmed',
    branchName: String(d.branchName ?? ''),
    notes: String(d.notes ?? ''),
    archivedAt: toNullableStr(d.archivedAt),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

function mapRelationshipDoc(d: Record<string, unknown>): FamilyRelationship {
  return {
    id: Number(d.id),
    familyTreeId: Number(d.familyTreeId),
    fromMemberId: Number(d.fromMemberId),
    toMemberId: Number(d.toMemberId),
    relationshipType: (d.relationshipType as RelationshipType) || 'parent_child',
    subtype: (d.subtype as RelationshipSubtype) || 'biological',
    startDate: String(d.startDate ?? ''),
    endDate: String(d.endDate ?? ''),
    verificationSource: String(d.verificationSource ?? ''),
    notes: String(d.notes ?? ''),
    createdAt: toIso(d.createdAt),
  };
}

function mapStoryDoc(d: Record<string, unknown>): FamilyStory {
  return {
    id: Number(d.id),
    familyTreeId: Number(d.familyTreeId),
    memberId: toNullableNum(d.memberId),
    title: String(d.title ?? ''),
    content: String(d.content ?? ''),
    eventDate: String(d.eventDate ?? ''),
    mediaUrl: String(d.mediaUrl ?? ''),
    mediaCaption: String(d.mediaCaption ?? ''),
    mediaType: (d.mediaType as FamilyStory['mediaType']) || 'story',
    privacyLevel: (d.privacyLevel as PrivacyLevel) || 'family',
    isHighlighted: Boolean(d.isHighlighted),
    createdAt: toIso(d.createdAt),
  };
}

function mapCollaboratorDoc(d: Record<string, unknown>): TreeCollaborator {
  return {
    id: Number(d.id),
    familyTreeId: Number(d.familyTreeId),
    userId: d.role === 'owner' ? 1 : null,
    memberUid: toNullableStr(d.memberUid),
    userName: toNullableStr(d.userName),
    userEmail: toNullableStr(d.userEmail),
    invitedEmail: toNullableStr(d.invitedEmail),
    role: (d.role as TreeRole) || 'viewer',
    requestedRole: (toNullableStr(d.requestedRole) as TreeRole | null) ?? null,
    status: (d.status as CollaboratorStatus) || 'invited',
    inviteToken: toNullableStr(d.inviteToken),
    requestNote: toNullableStr(d.requestNote),
    reviewedBy: toNullableStr(d.reviewedBy),
    reviewedAt: toNullableStr(d.reviewedAt),
    reviewNote: toNullableStr(d.reviewNote),
    createdAt: toIso(d.createdAt),
    joinedAt: toNullableStr(d.joinedAt),
  };
}

function mapAccessRequestDoc(d: Record<string, unknown>): AccessRequest {
  return {
    id: Number(d.id),
    targetOwnerUid: String(d.targetOwnerUid ?? ''),
    familyTreeId: Number(d.familyTreeId),
    treeName: String(d.treeName ?? ''),
    requesterUid: String(d.requesterUid ?? ''),
    requesterName: String(d.requesterName ?? ''),
    requesterEmail: String(d.requesterEmail ?? ''),
    requestedRole:
      d.requestedRole === 'admin' || d.requestedRole === 'editor' ? d.requestedRole : 'viewer',
    approvedRole:
      d.approvedRole === 'admin' || d.approvedRole === 'editor' || d.approvedRole === 'viewer'
        ? d.approvedRole
        : null,
    requestNote: String(d.requestNote ?? ''),
    status:
      d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending_approval',
    reviewedBy: toNullableStr(d.reviewedBy),
    reviewedAt: toNullableStr(d.reviewedAt),
    reviewNote: toNullableStr(d.reviewNote),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

function mapArisanGroupDoc(d: Record<string, unknown>): RawArisanGroupDoc {
  return {
    id: Number(d.id),
    familyTreeId: toNullableNum(d.familyTreeId),
    ownerId: 1,
    name: String(d.name ?? ''),
    description: String(d.description ?? ''),
    contributionAmount: Number(d.contributionAmount) || 0,
    currency: String(d.currency ?? 'IDR'),
    frequency: (d.frequency as ArisanFrequency) || 'monthly',
    dueDay: Number(d.dueDay) || 10,
    penaltyEnabled: Boolean(d.penaltyEnabled),
    penaltyAmount: Number(d.penaltyAmount) || 0,
    drawMethod: (d.drawMethod as ArisanDrawMethod) || 'lottery',
    rules: String(d.rules ?? ''),
    status: (d.status as 'active' | 'archived') || 'active',
    createdAt: toIso(d.createdAt),
  };
}

function mapArisanMemberDoc(d: Record<string, unknown>): ArisanMember {
  return {
    id: Number(d.id),
    groupId: Number(d.groupId),
    familyMemberId: toNullableNum(d.familyMemberId),
    userId: d.role === 'ketua' ? 1 : null,
    displayName: String(d.displayName ?? ''),
    contactNote: String(d.contactNote ?? ''),
    role: (d.role as ArisanRole) || 'anggota',
    sequenceNumber: Number(d.sequenceNumber) || 1,
    status: (d.status as 'active' | 'inactive') || 'active',
    joinedAt: toIso(d.joinedAt),
  };
}

function mapArisanPeriodDoc(d: Record<string, unknown>): ArisanPeriod {
  return {
    id: Number(d.id),
    groupId: Number(d.groupId),
    periodNumber: Number(d.periodNumber) || 1,
    title: String(d.title ?? ''),
    dueDate: String(d.dueDate ?? ''),
    meetingDate: String(d.meetingDate ?? ''),
    contributionAmount: Number(d.contributionAmount) || 0,
    status: (d.status as 'open' | 'closed') || 'open',
    winnerMemberId: toNullableNum(d.winnerMemberId),
    payoutAmount: Number(d.payoutAmount) || 0,
    drawMethodUsed: String(d.drawMethodUsed ?? ''),
    drawExecutedBy: String(d.drawExecutedBy ?? ''),
    drawExecutedAt: toNullableStr(d.drawExecutedAt),
    drawNotes: String(d.drawNotes ?? ''),
    createdAt: toIso(d.createdAt),
  };
}

function mapArisanPaymentDoc(d: Record<string, unknown>): ArisanPayment {
  return {
    id: Number(d.id),
    groupId: Number(d.groupId),
    periodId: Number(d.periodId),
    arisanMemberId: Number(d.arisanMemberId),
    amount: Number(d.amount) || 0,
    penaltyPaid: Number(d.penaltyPaid) || 0,
    paidAt: String(d.paidAt ?? ''),
    method: (d.method as ArisanPayment['method']) || 'transfer',
    status: (d.status as ArisanPayment['status']) || 'paid',
    isOverpayment: Boolean(d.isOverpayment),
    proofUrl: String(d.proofUrl ?? ''),
    notes: String(d.notes ?? ''),
    verifiedBy: String(d.verifiedBy ?? ''),
    isReversed: Boolean(d.isReversed),
    reversalReason: String(d.reversalReason ?? ''),
    createdAt: toIso(d.createdAt),
  };
}

function mapArisanTransactionDoc(d: Record<string, unknown>): ArisanCashTransaction {
  return {
    id: Number(d.id),
    groupId: Number(d.groupId),
    type: (d.type as ArisanCashTransaction['type']) || 'income',
    category: String(d.category ?? ''),
    amount: Number(d.amount) || 0,
    signedDelta: Number(d.signedDelta) || 0,
    transactionDate: String(d.transactionDate ?? ''),
    description: String(d.description ?? ''),
    referencePaymentId: toNullableNum(d.referencePaymentId),
    recordedBy: String(d.recordedBy ?? ''),
    createdAt: toIso(d.createdAt),
  };
}

function mapAuditLogDoc(d: Record<string, unknown>): AuditLogEntry {
  return {
    id: Number(d.id),
    familyTreeId: toNullableNum(d.familyTreeId),
    arisanGroupId: toNullableNum(d.arisanGroupId),
    actorName: String(d.actorName ?? ''),
    action: String(d.action ?? ''),
    entityType: String(d.entityType ?? ''),
    entityId: String(d.entityId ?? ''),
    summary: String(d.summary ?? ''),
    createdAt: toIso(d.createdAt),
  };
}

function buildTreeSummary(
  tree: RawTreeDoc,
  allMembers: FamilyMember[],
  allRelationships: FamilyRelationship[],
  role: TreeRole = 'owner',
): FamilyTreeSummary {
  const activeMembers = allMembers.filter((m) => m.familyTreeId === tree.id && !m.archivedAt);
  const rels = allRelationships.filter((r) => r.familyTreeId === tree.id);
  const genMap = computeGenerations(activeMembers, rels);
  let maxGen = activeMembers.length > 0 ? 1 : 0;
  for (const v of genMap.values()) {
    if (v > maxGen) maxGen = v;
  }
  const livingCount = activeMembers.filter((m) => m.isLiving).length;
  const completeCount = activeMembers.filter(
    (m) => m.fullName && (m.birthDate || m.birthPlace) && m.dataStatus === 'confirmed',
  ).length;

  return {
    ...tree,
    role,
    memberCount: activeMembers.length,
    livingCount,
    completeCount,
    generationCount: maxGen,
  };
}

function buildArisanSummary(
  group: RawArisanGroupDoc,
  allTrees: RawTreeDoc[],
  allMembers: ArisanMember[],
  allPeriods: ArisanPeriod[],
  allPayments: ArisanPayment[],
  allTx: ArisanCashTransaction[],
): ArisanGroupSummary {
  const gMembers = allMembers.filter((m) => m.groupId === group.id && m.status === 'active');
  const gPeriods = allPeriods
    .filter((p) => p.groupId === group.id)
    .sort((a, b) => b.periodNumber - a.periodNumber);
  const gPayments = allPayments.filter((p) => p.groupId === group.id && !p.isReversed);
  const gTx = allTx.filter((tx) => tx.groupId === group.id);

  const cashBalance = gTx.reduce((s, tx) => s + tx.signedDelta, 0);
  const latest = gPeriods[0];
  let paidRate = 0;
  if (latest && gMembers.length > 0) {
    const paidIds = new Set(
      gPayments
        .filter((p) => p.periodId === latest.id && (p.status === 'paid' || p.status === 'late'))
        .map((p) => p.arisanMemberId),
    );
    paidRate = Math.round((paidIds.size / gMembers.length) * 100);
  }
  const treeName = group.familyTreeId
    ? (allTrees.find((t) => t.id === group.familyTreeId)?.name ?? null)
    : null;

  return {
    ...group,
    familyTreeName: treeName,
    myRole: 'ketua',
    participantCount: gMembers.length,
    periodCount: gPeriods.length,
    paidRate,
    cashBalance,
  };
}

async function writeAudit(
  uid: string,
  actorName: string,
  entry: {
    familyTreeId: number | null;
    arisanGroupId: number | null;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
  },
): Promise<void> {
  const id = nextNumericId();
  const path = `users/${uid}/auditLogs/${id}`;
  const docData: Record<string, unknown> = {
    id,
    ownerUid: uid,
    actorName: clamp(actorName, 120) || 'Pengguna',
    action: clamp(entry.action, 64) || 'UPDATE',
    entityType: clamp(entry.entityType, 64) || 'record',
    entityId: clamp(entry.entityId, 64),
    summary: clamp(entry.summary, 400) || 'Aktivitas tercatat',
    createdAt: serverTimestamp(),
  };
  if (entry.familyTreeId && entry.familyTreeId > 0) {
    docData.familyTreeId = entry.familyTreeId;
  }
  if (entry.arisanGroupId && entry.arisanGroupId > 0) {
    docData.arisanGroupId = entry.arisanGroupId;
  }
  try {
    await setDoc(doc(db, 'users', uid, 'auditLogs', String(id)), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

async function migrateLocalSnapshotToFirestore(uid: string, profile: UserProfile): Promise<boolean> {
  const unsynced = localFallback.getUnsyncedSnapshot();
  if (!unsynced) return false;

  const treeIdMap = new Map<number, number>();
  const memberIdMap = new Map<number, number>();
  const groupIdMap = new Map<number, number>();
  const arisanMemberIdMap = new Map<number, number>();
  const periodIdMap = new Map<number, number>();
  const paymentIdMap = new Map<number, number>();

  let migratedAny = false;

  for (const t of unsynced.trees) {
    if (t.archivedAt) continue;
    const newId = nextNumericId();
    treeIdMap.set(t.id, newId);
    const treeDoc: Record<string, unknown> = {
      id: newId,
      ownerUid: uid,
      name: clamp(t.name, 120) || 'Pohon Keluarga',
      description: clamp(t.description, 1000),
      visibility: ['private', 'members', 'public_limited'].includes(t.visibility)
        ? t.visibility
        : 'private',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (t.shareToken) treeDoc.shareToken = clamp(t.shareToken, 128);
    if (t.shareExpiresAt) treeDoc.shareExpiresAt = clamp(t.shareExpiresAt, 64);

    try {
      await setDoc(doc(db, 'users', uid, 'trees', String(newId)), treeDoc);
      const collabId = nextNumericId();
      await setDoc(doc(db, 'users', uid, 'collaborators', String(collabId)), {
        id: collabId,
        ownerUid: uid,
        familyTreeId: newId,
        userName: clamp(profile.name, 120),
        userEmail: clamp(profile.email, 200),
        invitedEmail: clamp(profile.email, 200),
        role: 'owner',
        status: 'active',
        joinedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      migratedAny = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/trees/${newId}`);
    }
  }

  for (const m of unsynced.members) {
    const newTreeId = treeIdMap.get(m.familyTreeId);
    if (!newTreeId) continue;
    const newId = nextNumericId();
    memberIdMap.set(m.id, newId);
    const photo = clampRaw(m.profilePhotoUrl, MAX_MEDIA_LENGTH);
    try {
      await setDoc(doc(db, 'users', uid, 'members', String(newId)), {
        id: newId,
        ownerUid: uid,
        familyTreeId: newTreeId,
        fullName: clamp(m.fullName, 160) || 'Anggota',
        nickname: clamp(m.nickname, 80),
        gender: clamp(m.gender, 20),
        birthDate: clamp(m.birthDate, 32),
        birthDateIsEstimated: Boolean(m.birthDateIsEstimated),
        deathDate: clamp(m.deathDate, 32),
        deathDateIsEstimated: Boolean(m.deathDateIsEstimated),
        isLiving: Boolean(m.isLiving),
        birthPlace: clamp(m.birthPlace, 120),
        residence: clamp(m.residence, 160),
        occupation: clamp(m.occupation, 120),
        education: clamp(m.education, 120),
        biography: clamp(m.biography, 4000),
        profilePhotoUrl: photo,
        privacyLevel: ['public', 'family', 'private'].includes(m.privacyLevel)
          ? m.privacyLevel
          : 'family',
        dataStatus: ['confirmed', 'estimated', 'unknown'].includes(m.dataStatus)
          ? m.dataStatus
          : 'confirmed',
        branchName: clamp(m.branchName, 100),
        notes: clamp(m.notes, 2000),
        archivedAt: clamp(m.archivedAt ?? '', 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/members/${newId}`);
    }
  }

  for (const r of unsynced.relationships) {
    const newTreeId = treeIdMap.get(r.familyTreeId);
    const fromId = memberIdMap.get(r.fromMemberId);
    const toId = memberIdMap.get(r.toMemberId);
    if (!newTreeId || !fromId || !toId || fromId === toId) continue;
    const newId = nextNumericId();
    try {
      await setDoc(doc(db, 'users', uid, 'relationships', String(newId)), {
        id: newId,
        ownerUid: uid,
        familyTreeId: newTreeId,
        fromMemberId: fromId,
        toMemberId: toId,
        relationshipType: r.relationshipType === 'partner' ? 'partner' : 'parent_child',
        subtype: ['biological', 'adoptive', 'step', 'guardian', 'married', 'divorced', 'other'].includes(r.subtype)
          ? r.subtype
          : 'biological',
        startDate: clamp(r.startDate, 32),
        endDate: clamp(r.endDate, 32),
        verificationSource: clamp(r.verificationSource, 160),
        notes: clamp(r.notes, 500),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/relationships/${newId}`);
    }
  }

  for (const s of unsynced.stories) {
    const newTreeId = treeIdMap.get(s.familyTreeId);
    if (!newTreeId) continue;
    const newId = nextNumericId();
    const mappedMember = s.memberId ? memberIdMap.get(s.memberId) : undefined;
    const storyDoc: Record<string, unknown> = {
      id: newId,
      ownerUid: uid,
      familyTreeId: newTreeId,
      title: clamp(s.title, 160) || 'Cerita Keluarga',
      content: clamp(s.content, 4000),
      eventDate: clamp(s.eventDate, 32),
      mediaUrl: clampRaw(s.mediaUrl, MAX_MEDIA_LENGTH),
      mediaCaption: clamp(s.mediaCaption, 240),
      mediaType: ['story', 'photo', 'document'].includes(s.mediaType) ? s.mediaType : 'story',
      privacyLevel: ['public', 'family', 'private'].includes(s.privacyLevel)
        ? s.privacyLevel
        : 'family',
      isHighlighted: Boolean(s.isHighlighted && s.mediaUrl),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (mappedMember) storyDoc.memberId = mappedMember;
    try {
      await setDoc(doc(db, 'users', uid, 'stories', String(newId)), storyDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/stories/${newId}`);
    }
  }

  for (const g of unsynced.arisanGroups) {
    if (g.status === 'archived') continue;
    const newId = nextNumericId();
    groupIdMap.set(g.id, newId);
    const mappedTree = g.familyTreeId ? treeIdMap.get(g.familyTreeId) : undefined;
    const groupDoc: Record<string, unknown> = {
      id: newId,
      ownerUid: uid,
      name: clamp(g.name, 120) || 'Arisan Keluarga',
      description: clamp(g.description, 1000),
      contributionAmount: Math.max(1, Math.round(Number(g.contributionAmount) || 100000)),
      currency: clamp(g.currency, 10) || 'IDR',
      frequency: ['monthly', 'biweekly', 'weekly'].includes(g.frequency) ? g.frequency : 'monthly',
      dueDay: Math.min(28, Math.max(1, Math.round(Number(g.dueDay) || 10))),
      penaltyEnabled: Boolean(g.penaltyEnabled),
      penaltyAmount: Math.max(0, Math.round(Number(g.penaltyAmount) || 0)),
      drawMethod: ['lottery', 'sequence', 'consensus', 'manual'].includes(g.drawMethod)
        ? g.drawMethod
        : 'lottery',
      rules: clamp(g.rules, 2000),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (mappedTree) groupDoc.familyTreeId = mappedTree;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanGroups', String(newId)), groupDoc);
      migratedAny = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanGroups/${newId}`);
    }
  }

  for (const am of unsynced.arisanMembers) {
    const newGroupId = groupIdMap.get(am.groupId);
    if (!newGroupId) continue;
    const newId = nextNumericId();
    arisanMemberIdMap.set(am.id, newId);
    const mappedFamMember = am.familyMemberId ? memberIdMap.get(am.familyMemberId) : undefined;
    const docData: Record<string, unknown> = {
      id: newId,
      ownerUid: uid,
      groupId: newGroupId,
      displayName: clamp(am.displayName, 120) || 'Peserta',
      contactNote: clamp(am.contactNote, 160),
      role: ['ketua', 'bendahara', 'anggota'].includes(am.role) ? am.role : 'anggota',
      sequenceNumber: Math.max(1, Math.round(Number(am.sequenceNumber) || 1)),
      status: am.status === 'inactive' ? 'inactive' : 'active',
      joinedAt: serverTimestamp(),
    };
    if (mappedFamMember) docData.familyMemberId = mappedFamMember;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanMembers', String(newId)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanMembers/${newId}`);
    }
  }

  for (const p of unsynced.arisanPeriods) {
    const newGroupId = groupIdMap.get(p.groupId);
    if (!newGroupId) continue;
    const newId = nextNumericId();
    periodIdMap.set(p.id, newId);
    const periodRef = doc(db, 'users', uid, 'arisanPeriods', String(newId));
    try {
      await setDoc(periodRef, {
        id: newId,
        ownerUid: uid,
        groupId: newGroupId,
        periodNumber: Math.max(1, Math.round(Number(p.periodNumber) || 1)),
        title: clamp(p.title, 120) || `Periode ${p.periodNumber || 1}`,
        dueDate: clamp(p.dueDate, 32) || new Date().toISOString().slice(0, 10),
        meetingDate: clamp(p.meetingDate, 32),
        contributionAmount: Math.max(1, Math.round(Number(p.contributionAmount) || 100000)),
        status: 'open',
        payoutAmount: 0,
        drawMethodUsed: '',
        drawExecutedBy: '',
        drawExecutedAt: '',
        drawNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (p.status === 'closed') {
        const mappedWinner = p.winnerMemberId ? arisanMemberIdMap.get(p.winnerMemberId) : undefined;
        const closePayload: Record<string, unknown> = {
          status: 'closed',
          payoutAmount: Math.max(0, Math.round(Number(p.payoutAmount) || 0)),
          drawMethodUsed: clamp(p.drawMethodUsed, 40),
          drawExecutedBy: clamp(p.drawExecutedBy, 120),
          drawExecutedAt: clamp(p.drawExecutedAt ?? new Date().toISOString(), 64),
          drawNotes: clamp(p.drawNotes, 500),
          updatedAt: serverTimestamp(),
        };
        if (mappedWinner) closePayload.winnerMemberId = mappedWinner;
        await updateDoc(periodRef, closePayload);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/arisanPeriods/${newId}`);
    }
  }

  for (const pay of unsynced.arisanPayments) {
    const newGroupId = groupIdMap.get(pay.groupId);
    const newPeriodId = periodIdMap.get(pay.periodId);
    const newMemberId = arisanMemberIdMap.get(pay.arisanMemberId);
    if (!newGroupId || !newPeriodId || !newMemberId) continue;
    const newId = nextNumericId();
    paymentIdMap.set(pay.id, newId);
    const payRef = doc(db, 'users', uid, 'arisanPayments', String(newId));
    try {
      await setDoc(payRef, {
        id: newId,
        ownerUid: uid,
        groupId: newGroupId,
        periodId: newPeriodId,
        arisanMemberId: newMemberId,
        amount: Math.max(1, Math.round(Number(pay.amount) || 1)),
        penaltyPaid: Math.max(0, Math.round(Number(pay.penaltyPaid) || 0)),
        paidAt: clamp(pay.paidAt, 32) || new Date().toISOString().slice(0, 10),
        method: ['transfer', 'tunai', 'ewallet'].includes(pay.method) ? pay.method : 'transfer',
        status: ['paid', 'partial', 'unpaid', 'late'].includes(pay.status) ? pay.status : 'paid',
        isOverpayment: Boolean(pay.isOverpayment),
        proofUrl: clampRaw(pay.proofUrl, MAX_MEDIA_LENGTH),
        notes: clamp(pay.notes, 500),
        verifiedBy: clamp(pay.verifiedBy, 120),
        isReversed: false,
        reversalReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (pay.isReversed) {
        await updateDoc(payRef, {
          isReversed: true,
          reversalReason: clamp(pay.reversalReason, 300),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/arisanPayments/${newId}`);
    }
  }

  for (const tx of unsynced.arisanTransactions) {
    const newGroupId = groupIdMap.get(tx.groupId);
    if (!newGroupId) continue;
    const newId = nextNumericId();
    const mappedPay = tx.referencePaymentId ? paymentIdMap.get(tx.referencePaymentId) : undefined;
    const txDoc: Record<string, unknown> = {
      id: newId,
      ownerUid: uid,
      groupId: newGroupId,
      type: ['income', 'expense', 'adjustment'].includes(tx.type) ? tx.type : 'income',
      category: clamp(tx.category, 120) || 'Transaksi Kas',
      amount: Math.max(1, Math.round(Math.abs(Number(tx.amount) || 1))),
      signedDelta: Math.round(Number(tx.signedDelta) || 0),
      transactionDate: clamp(tx.transactionDate, 32) || new Date().toISOString().slice(0, 10),
      description: clamp(tx.description, 500),
      recordedBy: clamp(tx.recordedBy, 120),
      createdAt: serverTimestamp(),
    };
    if (mappedPay) txDoc.referencePaymentId = mappedPay;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanTransactions', String(newId)), txDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanTransactions/${newId}`);
    }
  }

  localFallback.markSyncedToDatabase();
  return migratedAny;
}

export const firestoreStore = {
  async bootstrap() {
    const { uid, profile } = await ensureUserDoc();

    const fetchAll = async () =>
      Promise.all([
        listSubcollection(uid, 'trees', mapTreeDoc),
        listSubcollection(uid, 'members', mapMemberDoc),
        listSubcollection(uid, 'relationships', mapRelationshipDoc),
        listSubcollection(uid, 'collaborators', mapCollaboratorDoc),
        listSubcollection(uid, 'arisanGroups', mapArisanGroupDoc),
        listSubcollection(uid, 'arisanMembers', mapArisanMemberDoc),
        listSubcollection(uid, 'arisanPeriods', mapArisanPeriodDoc),
        listSubcollection(uid, 'arisanPayments', mapArisanPaymentDoc),
        listSubcollection(uid, 'arisanTransactions', mapArisanTransactionDoc),
        listSubcollection(uid, 'auditLogs', mapAuditLogDoc),
      ]);

    const [ownResults, sharedAccesses] = await Promise.all([
      fetchAll(),
      syncMySharedAccess(uid, profile),
    ]);

    let [
      trees,
      members,
      relationships,
      collaborators,
      arisanGroups,
      arisanMembers,
      arisanPeriods,
      arisanPayments,
      arisanTransactions,
      auditLogs,
    ] = ownResults;

    // Automatically rescue any unsynced pre-existing browser localStorage records into Firestore once
    try {
      const migrated = await migrateLocalSnapshotToFirestore(uid, profile);
      if (migrated) {
        [
          trees,
          members,
          relationships,
          collaborators,
          arisanGroups,
          arisanMembers,
          arisanPeriods,
          arisanPayments,
          arisanTransactions,
          auditLogs,
        ] = await fetchAll();
      }
    } catch {
      // Non-blocking: local migration will retry on next bootstrap if needed
    }

    // Backfill email grants for any pre-existing active collaborators owned by this user
    if (collaborators.some((c) => c.status === 'active' && c.role !== 'owner')) {
      backfillOwnerEmailGrants(uid, collaborators).catch(() => undefined);
    }

    treeContextCache.clear();
    const ownedTreeIds = new Set<number>();
    const activeOwnedSummaries = trees
      .filter((t) => !t.archivedAt)
      .map((t) => {
        ownedTreeIds.add(t.id);
        treeContextCache.set(t.id, { ownerUid: uid, role: 'owner' });
        return buildTreeSummary({ ...t, ownerUid: t.ownerUid || uid }, members, relationships, 'owner');
      });

    // Load all shared family trees where this user has been approved
    const sharedTreeSummaries: FamilyTreeSummary[] = [];
    const sharedAuditLogs: AuditLogEntry[] = [];
    const seenSharedTreeIds = new Set<number>();

    const sharedFetchTasks: Array<Promise<void>> = [];
    for (const access of sharedAccesses) {
      for (const sharedTreeId of access.allowedTreeIds) {
        if (ownedTreeIds.has(sharedTreeId) || seenSharedTreeIds.has(sharedTreeId)) continue;
        seenSharedTreeIds.add(sharedTreeId);
        const role = deriveRoleFromAccess(access, sharedTreeId);
        if (!role) continue;

        sharedFetchTasks.push(
          (async () => {
            try {
              const treeSnap = await getDoc(
                doc(db, 'users', access.ownerUid, 'trees', String(sharedTreeId)),
              );
              if (!treeSnap.exists()) return;
              const rawTree = mapTreeDoc(treeSnap.data() as Record<string, unknown>);
              if (rawTree.archivedAt) return;

              const [sMembers, sRels, sLogs] = await Promise.all([
                listTreeSubcollection(access.ownerUid, sharedTreeId, 'members', mapMemberDoc),
                listTreeSubcollection(
                  access.ownerUid,
                  sharedTreeId,
                  'relationships',
                  mapRelationshipDoc,
                ),
                listTreeSubcollection(access.ownerUid, sharedTreeId, 'auditLogs', mapAuditLogDoc).catch(
                  () => [] as AuditLogEntry[],
                ),
              ]);

              treeContextCache.set(sharedTreeId, { ownerUid: access.ownerUid, role });
              sharedTreeSummaries.push(
                buildTreeSummary(
                  { ...rawTree, ownerUid: rawTree.ownerUid || access.ownerUid },
                  sMembers,
                  sRels,
                  role,
                ),
              );
              sharedAuditLogs.push(...sLogs);
            } catch {
              // Skip inaccessible or archived shared tree without breaking bootstrap
            }
          })(),
        );
      }
    }

    if (sharedFetchTasks.length > 0) {
      await Promise.all(sharedFetchTasks);
    }

    const activeTrees = [...activeOwnedSummaries, ...sharedTreeSummaries].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const groupsSummary = arisanGroups
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((g) =>
        buildArisanSummary(g, trees, arisanMembers, arisanPeriods, arisanPayments, arisanTransactions),
      );

    const recentActivity = [...auditLogs, ...sharedAuditLogs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 25);

    return {
      user: profile,
      trees: activeTrees,
      arisanGroups: groupsSummary,
      recentActivity,
    };
  },

  async updateProfile(name: string, avatarUrl?: string) {
    const { uid, profile } = await ensureUserDoc();
    const clean = clamp(name, 120);
    if (!clean) throw new Error('Nama akun tidak boleh kosong.');
    const path = `users/${uid}`;
    const updatePayload: Record<string, unknown> = {
      name: clean,
      email: profile.email,
      updatedAt: serverTimestamp(),
    };
    if (typeof avatarUrl === 'string') {
      updatePayload.avatarUrl = clamp(avatarUrl, 2000);
    }
    try {
      await updateDoc(doc(db, 'users', uid), updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    const updated: UserProfile = {
      ...profile,
      name: clean,
      avatarUrl: typeof avatarUrl === 'string' ? (clamp(avatarUrl, 2000) || null) : profile.avatarUrl,
    };
    cachedProfile = updated;
    return { user: updated };
  },

  async createTree(payload: { name: string; description?: string; visibility?: string }) {
    const { uid, profile } = await ensureUserDoc();
    const name = clamp(payload.name, 120);
    if (!name) throw new Error('Nama pohon keluarga wajib diisi.');
    const description = clamp(payload.description, 1000);
    const visibility: TreeVisibility =
      payload.visibility === 'members' || payload.visibility === 'public_limited'
        ? payload.visibility
        : 'private';
    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const path = `users/${uid}/trees/${id}`;

    try {
      await setDoc(doc(db, 'users', uid, 'trees', String(id)), {
        id,
        ownerUid: uid,
        name,
        description,
        visibility,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    const collabId = nextNumericId();
    const collabPath = `users/${uid}/collaborators/${collabId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'collaborators', String(collabId)), {
        id: collabId,
        ownerUid: uid,
        familyTreeId: id,
        userName: clamp(profile.name, 120),
        userEmail: clamp(profile.email, 200),
        invitedEmail: clamp(profile.email, 200),
        role: 'owner',
        status: 'active',
        joinedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, collabPath);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: id,
      arisanGroupId: null,
      action: 'CREATE_TREE',
      entityType: 'family_tree',
      entityId: String(id),
      summary: `Membuat pohon keluarga "${name}"`,
    });

    treeContextCache.set(id, { ownerUid: uid, role: 'owner' });

    const summary: FamilyTreeSummary = {
      id,
      ownerId: 1,
      ownerUid: uid,
      name,
      description,
      visibility,
      shareToken: null,
      shareExpiresAt: null,
      archivedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      role: 'owner',
      memberCount: 0,
      livingCount: 0,
      completeCount: 0,
      generationCount: 0,
    };
    return { tree: summary };
  },

  async getTreeDetail(treeId: number): Promise<TreeDetailPayload> {
    const { currentUid, targetOwnerUid, role } = await resolveTreeContext(treeId);
    const isOwner = targetOwnerUid === currentUid;
    const canViewCollaborators = isOwner || role === 'admin';
    const treePath = `users/${targetOwnerUid}/trees/${treeId}`;
    let treeSnap;
    try {
      treeSnap = await getDoc(doc(db, 'users', targetOwnerUid, 'trees', String(treeId)));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, treePath);
    }
    if (!treeSnap.exists()) {
      throw new Error('Pohon keluarga tidak ditemukan.');
    }
    const rawTree = mapTreeDoc(treeSnap.data() as Record<string, unknown>);

    const [
      scopedMembers,
      scopedRelationships,
      scopedStories,
      scopedCollaborators,
      scopedAuditLogs,
      incomingRequests,
    ] = await Promise.all([
      listScopedTreeSubcollection(currentUid, targetOwnerUid, treeId, 'members', mapMemberDoc),
      listScopedTreeSubcollection(
        currentUid,
        targetOwnerUid,
        treeId,
        'relationships',
        mapRelationshipDoc,
      ),
      listScopedTreeSubcollection(currentUid, targetOwnerUid, treeId, 'stories', mapStoryDoc),
      canViewCollaborators
        ? listScopedTreeSubcollection(
            currentUid,
            targetOwnerUid,
            treeId,
            'collaborators',
            mapCollaboratorDoc,
          )
        : Promise.resolve([] as TreeCollaborator[]),
      listScopedTreeSubcollection(currentUid, targetOwnerUid, treeId, 'auditLogs', mapAuditLogDoc),
      isOwner
        ? (async () => {
            try {
              const reqQ = query(
                collection(db, 'accessRequests'),
                where('targetOwnerUid', '==', currentUid),
                limit(200),
              );
              const snap = await getDocs(reqQ);
              return snap.docs.map((d) => mapAccessRequestDoc(d.data() as Record<string, unknown>));
            } catch (err) {
              handleFirestoreError(err, OperationType.LIST, 'accessRequests');
            }
          })()
        : Promise.resolve([] as AccessRequest[]),
    ]);

    const members = scopedMembers.sort((a, b) => a.fullName.localeCompare(b.fullName));
    const relationships = scopedRelationships;
    const stories = scopedStories.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const collaborators = scopedCollaborators.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const accessRequests = incomingRequests
      .filter((r) => r.familyTreeId === treeId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const auditLogs = scopedAuditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      tree: buildTreeSummary(
        { ...rawTree, ownerUid: rawTree.ownerUid || targetOwnerUid },
        members,
        relationships,
        role,
      ),
      members,
      relationships,
      stories,
      collaborators,
      accessRequests,
      auditLogs,
    };
  },

  async updateTree(
    treeId: number,
    payload: {
      name?: string;
      description?: string;
      visibility?: string;
      regenerateShareToken?: boolean;
      revokeShareToken?: boolean;
      shareExpiryDays?: number | null;
      bannerConfig?: TreeBannerConfig | null;
    },
  ) {
    const { currentUid, profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role !== 'owner' && role !== 'admin') {
      throw new Error('Hanya Owner atau Admin yang dapat mengubah pengaturan pohon.');
    }
    const path = `users/${targetOwnerUid}/trees/${treeId}`;
    const treeRef = doc(db, 'users', targetOwnerUid, 'trees', String(treeId));

    let snap;
    try {
      snap = await getDoc(treeRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    if (!snap.exists()) throw new Error('Pohon keluarga tidak ditemukan.');
    const existing = mapTreeDoc(snap.data() as Record<string, unknown>);

    const nextName =
      typeof payload.name === 'string' && payload.name.trim()
        ? clamp(payload.name, 120)
        : existing.name;
    const nextDesc =
      typeof payload.description === 'string'
        ? clamp(payload.description, 1000)
        : existing.description;
    const nextVis: TreeVisibility =
      payload.visibility === 'private' ||
      payload.visibility === 'members' ||
      payload.visibility === 'public_limited'
        ? payload.visibility
        : existing.visibility;

    let nextShareToken = existing.shareToken ?? '';
    let nextShareExpires = existing.shareExpiresAt ?? '';

    if (payload.revokeShareToken) {
      nextShareToken = '';
      nextShareExpires = '';
    } else if (
      payload.regenerateShareToken ||
      (nextVis === 'public_limited' && !nextShareToken)
    ) {
      nextShareToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
      if (payload.shareExpiryDays && payload.shareExpiryDays > 0) {
        const exp = new Date();
        exp.setDate(exp.getDate() + payload.shareExpiryDays);
        nextShareExpires = exp.toISOString();
      } else {
        nextShareExpires = '';
      }
    } else if (payload.shareExpiryDays !== undefined) {
      if (payload.shareExpiryDays && payload.shareExpiryDays > 0) {
        const exp = new Date();
        exp.setDate(exp.getDate() + payload.shareExpiryDays);
        nextShareExpires = exp.toISOString();
      } else {
        nextShareExpires = '';
      }
    }

    const nextBannerConfig =
      payload.bannerConfig !== undefined ? payload.bannerConfig : existing.bannerConfig;
    const updateBody: Record<string, unknown> = {
      name: nextName,
      description: nextDesc,
      visibility: nextVis,
      shareToken: nextShareToken,
      shareExpiresAt: nextShareExpires,
      updatedAt: serverTimestamp(),
    };
    if (payload.bannerConfig !== undefined) {
      updateBody.bannerConfig = serializeBannerConfig(payload.bannerConfig);
    }

    try {
      await updateDoc(treeRef, updateBody);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'UPDATE_TREE',
      entityType: 'family_tree',
      entityId: String(treeId),
      summary:
        payload.bannerConfig !== undefined
          ? `Memperbarui banner beranda pohon "${nextName}"`
          : `Memperbarui pengaturan pohon "${nextName}"`,
    });

    const [allMembers, allRelationships] = await Promise.all([
      listScopedTreeSubcollection(currentUid, targetOwnerUid, treeId, 'members', mapMemberDoc),
      listScopedTreeSubcollection(
        currentUid,
        targetOwnerUid,
        treeId,
        'relationships',
        mapRelationshipDoc,
      ),
    ]);

    const updatedRaw: RawTreeDoc = {
      ...existing,
      ownerUid: existing.ownerUid || targetOwnerUid,
      name: nextName,
      description: nextDesc,
      visibility: nextVis,
      shareToken: nextShareToken || null,
      shareExpiresAt: nextShareExpires || null,
      bannerConfig: nextBannerConfig,
      updatedAt: new Date().toISOString(),
    };
    return { tree: buildTreeSummary(updatedRaw, allMembers, allRelationships, role) };
  },

  async archiveTree(treeId: number) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role !== 'owner') {
      throw new Error('Hanya Owner pohon keluarga yang dapat mengarsipkan pohon secara menyeluruh.');
    }
    const path = `users/${targetOwnerUid}/trees/${treeId}`;
    try {
      await updateDoc(doc(db, 'users', targetOwnerUid, 'trees', String(treeId)), {
        archivedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'ARCHIVE_TREE',
      entityType: 'family_tree',
      entityId: String(treeId),
      summary: `Mengarsipkan pohon keluarga #${treeId}`,
    });
    return { archived: true };
  },

  async createMember(treeId: number, payload: Record<string, unknown>) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer hanya memiliki akses baca dan tidak dapat menambah anggota.');
    }
    const fullName = clamp(payload.fullName, 160);
    if (!fullName) throw new Error('Nama lengkap wajib diisi.');
    const birthDate = clamp(payload.birthDate, 32);
    const deathDate = clamp(payload.deathDate, 32);
    if (birthDate && deathDate && deathDate < birthDate) {
      throw new Error('Tanggal wafat tidak boleh lebih awal dari tanggal lahir.');
    }
    const profilePhotoUrl = String(payload.profilePhotoUrl ?? '');
    assertMediaSize(profilePhotoUrl, 'Foto profil');

    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const isLiving =
      payload.isLiving !== undefined ? Boolean(payload.isLiving) : !deathDate;
    const privacyLevel: PrivacyLevel =
      payload.privacyLevel === 'public' || payload.privacyLevel === 'private'
        ? payload.privacyLevel
        : 'family';
    const dataStatus: DataStatus =
      payload.dataStatus === 'estimated' || payload.dataStatus === 'unknown'
        ? payload.dataStatus
        : 'confirmed';

    const docData = {
      id,
      ownerUid: targetOwnerUid,
      familyTreeId: treeId,
      fullName,
      nickname: clamp(payload.nickname, 80),
      gender: clamp(payload.gender, 20),
      birthDate,
      birthDateIsEstimated: Boolean(payload.birthDateIsEstimated),
      deathDate,
      deathDateIsEstimated: Boolean(payload.deathDateIsEstimated),
      isLiving,
      birthPlace: clamp(payload.birthPlace, 120),
      residence: clamp(payload.residence, 160),
      occupation: clamp(payload.occupation, 120),
      education: clamp(payload.education, 120),
      biography: clamp(payload.biography, 4000),
      profilePhotoUrl,
      privacyLevel,
      dataStatus,
      branchName: clamp(payload.branchName, 100),
      notes: clamp(payload.notes, 2000),
      archivedAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const path = `users/${targetOwnerUid}/members/${id}`;
    try {
      await setDoc(doc(db, 'users', targetOwnerUid, 'members', String(id)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'CREATE_MEMBER',
      entityType: 'family_member',
      entityId: String(id),
      summary: `Menambahkan anggota "${fullName}"`,
    });

    const member: FamilyMember = {
      id,
      familyTreeId: treeId,
      fullName,
      nickname: docData.nickname,
      gender: docData.gender,
      birthDate: docData.birthDate,
      birthDateIsEstimated: docData.birthDateIsEstimated,
      deathDate: docData.deathDate,
      deathDateIsEstimated: docData.deathDateIsEstimated,
      isLiving: docData.isLiving,
      birthPlace: docData.birthPlace,
      residence: docData.residence,
      occupation: docData.occupation,
      education: docData.education,
      biography: docData.biography,
      profilePhotoUrl: docData.profilePhotoUrl,
      privacyLevel: docData.privacyLevel,
      dataStatus: docData.dataStatus,
      branchName: docData.branchName,
      notes: docData.notes,
      archivedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return { member };
  },

  async updateMember(treeId: number, memberId: number, payload: Record<string, unknown>) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer hanya memiliki akses baca dan tidak dapat mengubah anggota.');
    }
    const path = `users/${targetOwnerUid}/members/${memberId}`;
    const ref = doc(db, 'users', targetOwnerUid, 'members', String(memberId));

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    if (!snap.exists()) throw new Error('Anggota tidak ditemukan.');
    const existing = mapMemberDoc(snap.data() as Record<string, unknown>);
    if (existing.familyTreeId !== treeId) throw new Error('Anggota tidak ditemukan.');

    const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (payload.fullName !== undefined) {
      const fn = clamp(payload.fullName, 160);
      if (!fn) throw new Error('Nama lengkap wajib diisi.');
      updates.fullName = fn;
    }
    if (payload.nickname !== undefined) updates.nickname = clamp(payload.nickname, 80);
    if (payload.gender !== undefined) updates.gender = clamp(payload.gender, 20);
    if (payload.birthDate !== undefined) updates.birthDate = clamp(payload.birthDate, 32);
    if (payload.birthDateIsEstimated !== undefined) {
      updates.birthDateIsEstimated = Boolean(payload.birthDateIsEstimated);
    }
    if (payload.deathDate !== undefined) updates.deathDate = clamp(payload.deathDate, 32);
    if (payload.deathDateIsEstimated !== undefined) {
      updates.deathDateIsEstimated = Boolean(payload.deathDateIsEstimated);
    }
    if (payload.isLiving !== undefined) updates.isLiving = Boolean(payload.isLiving);
    if (payload.birthPlace !== undefined) updates.birthPlace = clamp(payload.birthPlace, 120);
    if (payload.residence !== undefined) updates.residence = clamp(payload.residence, 160);
    if (payload.occupation !== undefined) updates.occupation = clamp(payload.occupation, 120);
    if (payload.education !== undefined) updates.education = clamp(payload.education, 120);
    if (payload.biography !== undefined) updates.biography = clamp(payload.biography, 4000);
    if (payload.profilePhotoUrl !== undefined) {
      const photo = String(payload.profilePhotoUrl ?? '');
      assertMediaSize(photo, 'Foto profil');
      updates.profilePhotoUrl = photo;
    }
    if (
      payload.privacyLevel === 'public' ||
      payload.privacyLevel === 'family' ||
      payload.privacyLevel === 'private'
    ) {
      updates.privacyLevel = payload.privacyLevel;
    }
    if (
      payload.dataStatus === 'confirmed' ||
      payload.dataStatus === 'estimated' ||
      payload.dataStatus === 'unknown'
    ) {
      updates.dataStatus = payload.dataStatus;
    }
    if (payload.branchName !== undefined) updates.branchName = clamp(payload.branchName, 100);
    if (payload.notes !== undefined) updates.notes = clamp(payload.notes, 2000);

    const nextBirth = String(updates.birthDate ?? existing.birthDate);
    const nextDeath = String(updates.deathDate ?? existing.deathDate);
    if (nextBirth && nextDeath && nextDeath < nextBirth) {
      throw new Error('Tanggal wafat tidak boleh lebih awal dari tanggal lahir.');
    }

    try {
      await updateDoc(ref, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    const updatedName = String(updates.fullName ?? existing.fullName);
    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'UPDATE_MEMBER',
      entityType: 'family_member',
      entityId: String(memberId),
      summary: `Memperbarui profil "${updatedName}"`,
    });

    return {
      member: {
        ...existing,
        ...updates,
        updatedAt: new Date().toISOString(),
      },
    };
  },

  async archiveMember(treeId: number, memberId: number, archive: boolean) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer hanya memiliki akses baca dan tidak dapat mengarsipkan anggota.');
    }
    const path = `users/${targetOwnerUid}/members/${memberId}`;
    const ref = doc(db, 'users', targetOwnerUid, 'members', String(memberId));

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    if (!snap.exists()) throw new Error('Anggota tidak ditemukan.');
    const existing = mapMemberDoc(snap.data() as Record<string, unknown>);

    const archivedAt = archive ? new Date().toISOString() : '';
    try {
      await updateDoc(ref, {
        archivedAt,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: archive ? 'ARCHIVE_MEMBER' : 'RESTORE_MEMBER',
      entityType: 'family_member',
      entityId: String(memberId),
      summary: `${archive ? 'Mengarsipkan' : 'Memulihkan'} profil "${existing.fullName}"`,
    });

    return { member: { ...existing, archivedAt: archivedAt || null } };
  },

  async importMembersCsv(treeId: number, rows: Array<Record<string, unknown>>) {
    let count = 0;
    for (const r of rows) {
      if (String(r.fullName ?? '').trim()) {
        await firestoreStore.createMember(treeId, r);
        count++;
      }
    }
    return { importedCount: count };
  },

  async createRelationship(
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
    const { currentUid, profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer hanya memiliki akses baca dan tidak dapat menambah relasi.');
    }
    const { fromMemberId, toMemberId, relationshipType } = payload;
    if (fromMemberId === toMemberId) {
      throw new Error('Seseorang tidak dapat dihubungkan dengan dirinya sendiri.');
    }

    const existingRels = await listScopedTreeSubcollection(
      currentUid,
      targetOwnerUid,
      treeId,
      'relationships',
      mapRelationshipDoc,
    );

    if (relationshipType === 'parent_child') {
      const parentsOf = new Map<number, number[]>();
      for (const r of existingRels) {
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

    const validSubtypes: RelationshipSubtype[] = [
      'biological',
      'adoptive',
      'step',
      'guardian',
      'married',
      'divorced',
      'other',
    ];
    const subtype: RelationshipSubtype = validSubtypes.includes(
      payload.subtype as RelationshipSubtype,
    )
      ? (payload.subtype as RelationshipSubtype)
      : relationshipType === 'parent_child'
        ? 'biological'
        : 'married';

    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const docData = {
      id,
      ownerUid: targetOwnerUid,
      familyTreeId: treeId,
      fromMemberId,
      toMemberId,
      relationshipType,
      subtype,
      startDate: clamp(payload.startDate, 32),
      endDate: clamp(payload.endDate, 32),
      verificationSource: clamp(payload.verificationSource, 160),
      notes: clamp(payload.notes, 500),
      createdAt: serverTimestamp(),
    };

    const path = `users/${targetOwnerUid}/relationships/${id}`;
    try {
      await setDoc(doc(db, 'users', targetOwnerUid, 'relationships', String(id)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'CREATE_RELATIONSHIP',
      entityType: 'family_relationship',
      entityId: String(id),
      summary: `Menambahkan relasi ${relationshipType} (${subtype})`,
    });

    const relationship: FamilyRelationship = {
      id,
      familyTreeId: treeId,
      fromMemberId,
      toMemberId,
      relationshipType,
      subtype,
      startDate: docData.startDate,
      endDate: docData.endDate,
      verificationSource: docData.verificationSource,
      notes: docData.notes,
      createdAt: nowIso,
    };
    return { relationship };
  },

  async deleteRelationship(treeId: number, relId: number) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer hanya memiliki akses baca dan tidak dapat menghapus relasi.');
    }
    const path = `users/${targetOwnerUid}/relationships/${relId}`;
    try {
      await deleteDoc(doc(db, 'users', targetOwnerUid, 'relationships', String(relId)));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'DELETE_RELATIONSHIP',
      entityType: 'family_relationship',
      entityId: String(relId),
      summary: `Menghapus relasi #${relId}`,
    });
    return { deleted: true };
  },

  async createStory(treeId: number, payload: Record<string, unknown>) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer hanya memiliki akses baca dan tidak dapat mengunggah galeri.');
    }
    const title = clamp(payload.title, 160);
    if (!title) throw new Error('Judul cerita atau media wajib diisi.');
    const mediaUrl = String(payload.mediaUrl ?? '');
    assertMediaSize(mediaUrl, 'File gambar/media');

    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const memberId = toNullableNum(payload.memberId);
    const mediaType: FamilyStory['mediaType'] =
      payload.mediaType === 'photo' || payload.mediaType === 'document'
        ? payload.mediaType
        : 'story';
    const privacyLevel: PrivacyLevel =
      payload.privacyLevel === 'public' || payload.privacyLevel === 'private'
        ? payload.privacyLevel
        : 'family';
    const isHighlighted = Boolean(payload.isHighlighted && mediaUrl);

    const docData: Record<string, unknown> = {
      id,
      ownerUid: targetOwnerUid,
      familyTreeId: treeId,
      title,
      content: clamp(payload.content, 4000),
      eventDate: clamp(payload.eventDate, 32),
      mediaUrl,
      mediaCaption: clamp(payload.mediaCaption, 240),
      mediaType,
      privacyLevel,
      isHighlighted,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (memberId) docData.memberId = memberId;

    const path = `users/${targetOwnerUid}/stories/${id}`;
    try {
      await setDoc(doc(db, 'users', targetOwnerUid, 'stories', String(id)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'CREATE_STORY',
      entityType: 'family_story',
      entityId: String(id),
      summary: `Menambahkan ${mediaType === 'photo' ? 'foto' : 'cerita'} "${title}"`,
    });

    const story: FamilyStory = {
      id,
      familyTreeId: treeId,
      memberId,
      title,
      content: String(docData.content),
      eventDate: String(docData.eventDate),
      mediaUrl,
      mediaCaption: String(docData.mediaCaption),
      mediaType,
      privacyLevel,
      isHighlighted,
      createdAt: nowIso,
    };
    return { story };
  },

  async toggleStoryHighlight(treeId: number, storyId: number, isHighlighted: boolean) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer tidak dapat mengubah highlight galeri.');
    }
    const path = `users/${targetOwnerUid}/stories/${storyId}`;
    const ref = doc(db, 'users', targetOwnerUid, 'stories', String(storyId));

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    if (!snap.exists()) throw new Error('Cerita/media tidak ditemukan.');
    const existing = mapStoryDoc(snap.data() as Record<string, unknown>);
    if (isHighlighted && !existing.mediaUrl) {
      throw new Error('Hanya item galeri yang memiliki gambar yang dapat dijadikan highlight.');
    }

    try {
      await updateDoc(ref, {
        isHighlighted,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: isHighlighted ? 'HIGHLIGHT_STORY' : 'UNHIGHLIGHT_STORY',
      entityType: 'family_story',
      entityId: String(storyId),
      summary: `${isHighlighted ? 'Memilih' : 'Menghapus'} "${existing.title}" ${isHighlighted ? 'sebagai' : 'dari'} highlight galeri`,
    });

    return { story: { ...existing, isHighlighted } };
  },

  async deleteStory(treeId: number, storyId: number) {
    const { profile, targetOwnerUid, role } = await resolveTreeContext(treeId);
    if (role === 'viewer') {
      throw new Error('Peran Viewer tidak dapat menghapus cerita atau media.');
    }
    const path = `users/${targetOwnerUid}/stories/${storyId}`;
    try {
      await deleteDoc(doc(db, 'users', targetOwnerUid, 'stories', String(storyId)));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: 'DELETE_STORY',
      entityType: 'family_story',
      entityId: String(storyId),
      summary: `Menghapus cerita/media #${storyId}`,
    });
    return { deleted: true };
  },

  async inviteCollaborator(
    treeId: number,
    email: string,
    role: string,
    options?: {
      userName?: string;
      requireApproval?: boolean;
      activateImmediately?: boolean;
      requestNote?: string;
    },
  ) {
    const { currentUid, profile, targetOwnerUid, role: myRole } = await resolveTreeContext(treeId);
    if (myRole !== 'owner' && myRole !== 'admin') {
      throw new Error('Hanya Owner atau Admin yang dapat mengelola pengguna pohon.');
    }
    const cleanEmail = clamp(email, 200).toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Alamat email Google yang valid wajib diisi.');
    }
    const validRole: 'admin' | 'editor' | 'viewer' =
      role === 'admin' || role === 'editor' ? role : 'viewer';

    const existingCollabs = await listScopedTreeSubcollection(
      currentUid,
      targetOwnerUid,
      treeId,
      'collaborators',
      mapCollaboratorDoc,
    );

    const duplicate = existingCollabs.find(
      (c) =>
        (c.invitedEmail?.toLowerCase() === cleanEmail ||
          c.userEmail?.toLowerCase() === cleanEmail) &&
        (c.status === 'active' || c.status === 'invited' || c.status === 'pending_approval'),
    );
    if (duplicate) {
      throw new Error(
        `Email ${cleanEmail} sudah terdaftar pada pohon ini dengan status "${duplicate.status}".`,
      );
    }

    const id = nextNumericId();
    const inviteToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const nowIso = new Date().toISOString();
    const userName = clamp(options?.userName, 120);
    const requestNote = clamp(options?.requestNote, 300);

    const status: CollaboratorStatus = options?.requireApproval
      ? 'pending_approval'
      : options?.activateImmediately
        ? 'active'
        : 'invited';

    const docData: Record<string, unknown> = {
      id,
      ownerUid: targetOwnerUid,
      familyTreeId: treeId,
      invitedEmail: cleanEmail,
      role: validRole,
      requestedRole: validRole,
      status,
      inviteToken,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (userName) docData.userName = userName;
    if (requestNote) docData.requestNote = requestNote;
    if (status === 'active') {
      docData.userEmail = cleanEmail;
      docData.joinedAt = nowIso;
      docData.reviewedBy = clamp(profile.name, 120);
      docData.reviewedAt = nowIso;
      docData.reviewNote = 'Diaktifkan langsung oleh Admin';
    }

    const path = `users/${targetOwnerUid}/collaborators/${id}`;
    try {
      await setDoc(doc(db, 'users', targetOwnerUid, 'collaborators', String(id)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    if (status === 'active') {
      await upsertTreeEmailGrant(targetOwnerUid, treeId, cleanEmail, validRole, 'active');
      if (currentUid === targetOwnerUid) {
        await syncOwnerWorkspaceAccessByEmail(
          targetOwnerUid,
          cleanEmail,
          treeId,
          validRole,
          null,
          userName || cleanEmail,
        );
      }
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action:
        status === 'pending_approval'
          ? 'SUBMIT_ACCESS_REQUEST'
          : status === 'active'
            ? 'ADD_ACTIVE_COLLABORATOR'
            : 'INVITE_COLLABORATOR',
      entityType: 'tree_collaborator',
      entityId: String(id),
      summary:
        status === 'pending_approval'
          ? `Mencatat permintaan akses ${userName || cleanEmail} (${validRole}) ke antrean approval`
          : status === 'active'
            ? `Menambahkan & mengaktifkan ${userName || cleanEmail} sebagai ${validRole}`
            : `Mengundang ${userName || cleanEmail} sebagai ${validRole}`,
    });

    const collaborator: TreeCollaborator = {
      id,
      familyTreeId: treeId,
      userId: null,
      memberUid: null,
      userName: userName || null,
      userEmail: status === 'active' ? cleanEmail : null,
      invitedEmail: cleanEmail,
      role: validRole,
      requestedRole: validRole,
      status,
      inviteToken,
      requestNote: requestNote || null,
      reviewedBy: status === 'active' ? profile.name : null,
      reviewedAt: status === 'active' ? nowIso : null,
      reviewNote: status === 'active' ? 'Diaktifkan langsung oleh Admin' : null,
      createdAt: nowIso,
      joinedAt: status === 'active' ? nowIso : null,
    };
    return { collaborator };
  },

  async updateCollaborator(
    treeId: number,
    collabId: number,
    payload: {
      role?: string;
      revoke?: boolean;
      action?: 'approve' | 'reject' | 'revoke' | 'restore';
      reviewNote?: string;
    },
  ) {
    const { currentUid, profile, targetOwnerUid, role: myRole } = await resolveTreeContext(treeId);
    if (myRole !== 'owner' && myRole !== 'admin') {
      throw new Error('Hanya Owner atau Admin yang dapat memperbarui akses kolaborator.');
    }
    const path = `users/${targetOwnerUid}/collaborators/${collabId}`;
    const ref = doc(db, 'users', targetOwnerUid, 'collaborators', String(collabId));

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    if (!snap.exists()) throw new Error('Kolaborator tidak ditemukan.');
    const existing = mapCollaboratorDoc(snap.data() as Record<string, unknown>);
    if (existing.role === 'owner') {
      throw new Error('Peran Owner utama tidak dapat diubah atau dicabut.');
    }

    const nowIso = new Date().toISOString();
    const reviewNote = clamp(payload.reviewNote, 300);
    const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };

    const validRole: 'admin' | 'editor' | 'viewer' | undefined =
      payload.role === 'admin' || payload.role === 'editor' || payload.role === 'viewer'
        ? payload.role
        : undefined;

    if (validRole) {
      updates.role = validRole;
    }

    const action = payload.action ?? (payload.revoke ? 'revoke' : undefined);

    if (action === 'approve' || action === 'restore') {
      updates.status = 'active';
      updates.joinedAt = existing.joinedAt || nowIso;
      updates.reviewedBy = clamp(profile.name, 120);
      updates.reviewedAt = nowIso;
      updates.reviewNote =
        reviewNote ||
        (action === 'approve' ? 'Disetujui oleh Admin' : 'Akses dipulihkan oleh Admin');
    } else if (action === 'reject') {
      updates.status = 'rejected';
      updates.reviewedBy = clamp(profile.name, 120);
      updates.reviewedAt = nowIso;
      updates.reviewNote = reviewNote || 'Permintaan akses ditolak oleh Admin';
    } else if (action === 'revoke') {
      updates.status = 'revoked';
      updates.reviewedBy = clamp(profile.name, 120);
      updates.reviewedAt = nowIso;
      updates.reviewNote = reviewNote || 'Akses dicabut oleh Admin';
    } else if (validRole) {
      updates.reviewedBy = clamp(profile.name, 120);
      updates.reviewedAt = nowIso;
      if (reviewNote) updates.reviewNote = reviewNote;
    }

    try {
      await updateDoc(ref, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    const label = existing.userName || existing.invitedEmail || `#${collabId}`;
    const nextRole: 'admin' | 'editor' | 'viewer' =
      validRole ?? (existing.role === 'admin' || existing.role === 'editor' ? existing.role : 'viewer');
    const nextStatus = (updates.status as CollaboratorStatus) ?? existing.status;
    const collabEmail = (existing.userEmail || existing.invitedEmail || '').trim().toLowerCase();

    // Synchronize cross-user access grants immediately
    if (collabEmail) {
      if (nextStatus === 'active') {
        await upsertTreeEmailGrant(targetOwnerUid, treeId, collabEmail, nextRole, 'active');
        if (currentUid === targetOwnerUid) {
          await syncOwnerWorkspaceAccessByEmail(
            targetOwnerUid,
            collabEmail,
            treeId,
            nextRole,
            existing.memberUid,
            existing.userName || collabEmail,
          );
        }
      } else if (nextStatus === 'revoked' || nextStatus === 'rejected') {
        await upsertTreeEmailGrant(targetOwnerUid, treeId, collabEmail, nextRole, 'revoked');
        if (currentUid === targetOwnerUid) {
          await syncOwnerWorkspaceAccessByEmail(
            targetOwnerUid,
            collabEmail,
            treeId,
            null,
            existing.memberUid,
            existing.userName || collabEmail,
          );
        }
      }
    }

    const auditAction =
      action === 'approve'
        ? 'APPROVE_COLLABORATOR'
        : action === 'reject'
          ? 'REJECT_COLLABORATOR'
          : action === 'restore'
            ? 'RESTORE_COLLABORATOR'
            : action === 'revoke'
              ? 'REVOKE_COLLABORATOR'
              : 'UPDATE_COLLABORATOR_ROLE';

    const auditSummary =
      action === 'approve'
        ? `Menyetujui akses ${label} sebagai ${nextRole}`
        : action === 'reject'
          ? `Menolak permintaan akses ${label}${reviewNote ? `: ${reviewNote}` : ''}`
          : action === 'restore'
            ? `Memulihkan akses ${label} sebagai ${nextRole}`
            : action === 'revoke'
              ? `Mencabut akses ${label}`
              : `Mengubah peran ${label} menjadi ${nextRole}`;

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: treeId,
      arisanGroupId: null,
      action: auditAction,
      entityType: 'tree_collaborator',
      entityId: String(collabId),
      summary: auditSummary,
    });

    return {
      collaborator: {
        ...existing,
        role: nextRole,
        status: nextStatus,
        joinedAt: (updates.joinedAt as string) ?? existing.joinedAt,
        reviewedBy: (updates.reviewedBy as string) ?? existing.reviewedBy,
        reviewedAt: (updates.reviewedAt as string) ?? existing.reviewedAt,
        reviewNote: (updates.reviewNote as string) ?? existing.reviewNote,
      },
    };
  },

  async submitAccessRequest(payload: {
    targetOwnerUid: string;
    familyTreeId: number;
    treeName: string;
    requestedRole: 'admin' | 'editor' | 'viewer';
    requestNote?: string;
  }) {
    const { uid, profile } = await ensureUserDoc();
    const targetOwnerUid = clamp(payload.targetOwnerUid, 128);
    if (!targetOwnerUid || !/^[a-zA-Z0-9_-]+$/.test(targetOwnerUid)) {
      throw new Error('Tautan pengajuan akses tidak valid.');
    }
    if (targetOwnerUid === uid) {
      throw new Error('Anda sudah menjadi Owner pada pohon keluarga ini.');
    }
    const familyTreeId = Number(payload.familyTreeId);
    if (!Number.isFinite(familyTreeId) || familyTreeId <= 0) {
      throw new Error('ID pohon keluarga tidak valid.');
    }
    const treeName = clamp(payload.treeName, 120) || 'Pohon Keluarga';
    const requestedRole: 'admin' | 'editor' | 'viewer' =
      payload.requestedRole === 'admin' || payload.requestedRole === 'editor'
        ? payload.requestedRole
        : 'viewer';
    const requestNote = clamp(payload.requestNote, 300);

    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const docData: Record<string, unknown> = {
      id,
      targetOwnerUid,
      familyTreeId,
      treeName,
      requesterUid: uid,
      requesterName: clamp(profile.name, 120) || 'Pengguna',
      requesterEmail: clamp(profile.email, 200),
      requestedRole,
      status: 'pending_approval',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (requestNote) docData.requestNote = requestNote;

    const path = `accessRequests/${id}`;
    try {
      await setDoc(doc(db, 'accessRequests', String(id)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    const request: AccessRequest = {
      id,
      targetOwnerUid,
      familyTreeId,
      treeName,
      requesterUid: uid,
      requesterName: profile.name,
      requesterEmail: profile.email,
      requestedRole,
      approvedRole: null,
      requestNote,
      status: 'pending_approval',
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return { request };
  },

  async listMyAccessRequests(): Promise<AccessRequest[]> {
    const { uid } = await ensureUserDoc();
    try {
      const q = query(
        collection(db, 'accessRequests'),
        where('requesterUid', '==', uid),
        limit(200),
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => mapAccessRequestDoc(d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'accessRequests');
    }
  },

  async reviewAccessRequest(
    requestId: number,
    payload: {
      decision: 'approved' | 'rejected';
      approvedRole?: 'admin' | 'editor' | 'viewer';
      reviewNote?: string;
    },
  ) {
    const { uid, profile } = await ensureUserDoc();
    const reqPath = `accessRequests/${requestId}`;
    const reqRef = doc(db, 'accessRequests', String(requestId));

    let snap;
    try {
      snap = await getDoc(reqRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, reqPath);
    }
    if (!snap.exists()) throw new Error('Permintaan akses tidak ditemukan.');
    const existing = mapAccessRequestDoc(snap.data() as Record<string, unknown>);
    const targetOwnerUid = existing.targetOwnerUid;
    const isOwner = targetOwnerUid === uid;
    if (!isOwner) {
      const ctx = await resolveTreeContext(existing.familyTreeId);
      if (ctx.targetOwnerUid !== targetOwnerUid || ctx.role !== 'admin') {
        throw new Error('Hanya Owner/Admin pohon yang dapat menyetujui permintaan ini.');
      }
    }
    if (existing.status !== 'pending_approval') {
      throw new Error('Permintaan akses ini sudah diproses sebelumnya.');
    }

    const nowIso = new Date().toISOString();
    const finalRole: 'admin' | 'editor' | 'viewer' =
      payload.approvedRole === 'admin' ||
      payload.approvedRole === 'editor' ||
      payload.approvedRole === 'viewer'
        ? payload.approvedRole
        : existing.requestedRole;
    const reviewNote =
      clamp(payload.reviewNote, 300) ||
      (payload.decision === 'approved'
        ? `Disetujui sebagai ${finalRole}`
        : 'Permintaan ditolak oleh Admin');

    const updatePayload: Record<string, unknown> = {
      status: payload.decision,
      reviewedBy: clamp(profile.name, 120),
      reviewedAt: nowIso,
      reviewNote,
      updatedAt: serverTimestamp(),
    };
    if (payload.decision === 'approved') {
      updatePayload.approvedRole = finalRole;
    }

    try {
      await updateDoc(reqRef, updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, reqPath);
    }

    if (payload.decision === 'approved') {
      const existingCollabs = await listScopedTreeSubcollection(
        uid,
        targetOwnerUid,
        existing.familyTreeId,
        'collaborators',
        mapCollaboratorDoc,
      );
      const emailLower = existing.requesterEmail.toLowerCase();
      const matched = existingCollabs.find(
        (c) =>
          c.userEmail?.toLowerCase() === emailLower ||
          c.invitedEmail?.toLowerCase() === emailLower,
      );

      if (matched && matched.role !== 'owner') {
        const collabPath = `users/${targetOwnerUid}/collaborators/${matched.id}`;
        try {
          await updateDoc(doc(db, 'users', targetOwnerUid, 'collaborators', String(matched.id)), {
            memberUid: existing.requesterUid,
            role: finalRole,
            status: 'active',
            userName: clamp(existing.requesterName, 120),
            joinedAt: nowIso,
            reviewedBy: clamp(profile.name, 120),
            reviewedAt: nowIso,
            reviewNote,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, collabPath);
        }
      } else if (!matched) {
        const collabId = nextNumericId();
        const collabPath = `users/${targetOwnerUid}/collaborators/${collabId}`;
        const collabDoc: Record<string, unknown> = {
          id: collabId,
          ownerUid: targetOwnerUid,
          familyTreeId: existing.familyTreeId,
          memberUid: existing.requesterUid,
          userName: clamp(existing.requesterName, 120),
          userEmail: emailLower,
          invitedEmail: emailLower,
          role: finalRole,
          requestedRole: existing.requestedRole,
          status: 'active',
          joinedAt: nowIso,
          reviewedBy: clamp(profile.name, 120),
          reviewedAt: nowIso,
          reviewNote,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (existing.requestNote) {
          collabDoc.requestNote = clamp(existing.requestNote, 300);
        }
        try {
          await setDoc(doc(db, 'users', targetOwnerUid, 'collaborators', String(collabId)), collabDoc);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, collabPath);
        }
      }

      // Immediately provision cross-user RBAC access so the approved user sees all family data right away
      await upsertTreeEmailGrant(
        targetOwnerUid,
        existing.familyTreeId,
        emailLower,
        finalRole,
        'active',
      );
      if (isOwner) {
        await upsertOwnerWorkspaceAccess(
          targetOwnerUid,
          existing.requesterUid,
          emailLower,
          existing.requesterName,
          existing.familyTreeId,
          finalRole,
        );
      }
    }

    await writeAudit(targetOwnerUid, profile.name, {
      familyTreeId: existing.familyTreeId,
      arisanGroupId: null,
      action:
        payload.decision === 'approved' ? 'APPROVE_ACCESS_REQUEST' : 'REJECT_ACCESS_REQUEST',
      entityType: 'access_request',
      entityId: String(requestId),
      summary:
        payload.decision === 'approved'
          ? `Menyetujui pengajuan akses ${existing.requesterName} (${existing.requesterEmail}) sebagai ${finalRole}`
          : `Menolak pengajuan akses ${existing.requesterName} (${existing.requesterEmail})`,
    });

    return {
      request: {
        ...existing,
        status: payload.decision,
        approvedRole: payload.decision === 'approved' ? finalRole : null,
        reviewedBy: profile.name,
        reviewedAt: nowIso,
        reviewNote,
        updatedAt: nowIso,
      },
    };
  },

  async createArisanGroup(payload: Record<string, unknown>) {
    const { uid, profile } = await ensureUserDoc();
    const name = clamp(payload.name, 120);
    if (!name) throw new Error('Nama kelompok arisan wajib diisi.');
    const amount = Math.round(Number(payload.contributionAmount) || 0);
    if (amount <= 0) throw new Error('Nominal iuran harus lebih besar dari Rp 0.');

    const dueDay = Math.min(28, Math.max(1, Math.round(Number(payload.dueDay) || 10)));
    const familyTreeId = toNullableNum(payload.familyTreeId);
    const frequency: ArisanFrequency =
      payload.frequency === 'biweekly' || payload.frequency === 'weekly'
        ? payload.frequency
        : 'monthly';
    const drawMethod: ArisanDrawMethod =
      payload.drawMethod === 'sequence' ||
      payload.drawMethod === 'consensus' ||
      payload.drawMethod === 'manual'
        ? payload.drawMethod
        : 'lottery';

    const id = nextNumericId();
    const groupDoc: Record<string, unknown> = {
      id,
      ownerUid: uid,
      name,
      description: clamp(payload.description, 1000),
      contributionAmount: amount,
      currency: 'IDR',
      frequency,
      dueDay,
      penaltyEnabled: Boolean(payload.penaltyEnabled),
      penaltyAmount: Math.max(0, Math.round(Number(payload.penaltyAmount) || 0)),
      drawMethod,
      rules: clamp(payload.rules, 2000),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (familyTreeId) groupDoc.familyTreeId = familyTreeId;

    const groupPath = `users/${uid}/arisanGroups/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanGroups', String(id)), groupDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, groupPath);
    }

    const memberId = nextNumericId();
    try {
      await setDoc(doc(db, 'users', uid, 'arisanMembers', String(memberId)), {
        id: memberId,
        ownerUid: uid,
        groupId: id,
        displayName: clamp(profile.name, 120) || 'Ketua',
        contactNote: '',
        role: 'ketua',
        sequenceNumber: 1,
        status: 'active',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanMembers/${memberId}`);
    }

    const periodId = nextNumericId();
    const d = new Date();
    const dueStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanPeriods', String(periodId)), {
        id: periodId,
        ownerUid: uid,
        groupId: id,
        periodNumber: 1,
        title: 'Periode 1',
        dueDate: dueStr,
        meetingDate: dueStr,
        contributionAmount: amount,
        status: 'open',
        payoutAmount: 0,
        drawMethodUsed: '',
        drawExecutedBy: '',
        drawExecutedAt: '',
        drawNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanPeriods/${periodId}`);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId,
      arisanGroupId: id,
      action: 'CREATE_ARISAN_GROUP',
      entityType: 'arisan_group',
      entityId: String(id),
      summary: `Membuat kelompok arisan "${name}"`,
    });

    return { group: { id } };
  },

  async getArisanDetail(groupId: number): Promise<ArisanGroupDetail> {
    const { uid } = await ensureUserDoc();
    const groupPath = `users/${uid}/arisanGroups/${groupId}`;
    let groupSnap;
    try {
      groupSnap = await getDoc(doc(db, 'users', uid, 'arisanGroups', String(groupId)));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, groupPath);
    }
    if (!groupSnap.exists()) throw new Error('Kelompok arisan tidak ditemukan.');
    const rawGroup = mapArisanGroupDoc(groupSnap.data() as Record<string, unknown>);

    const [trees, allMembers, allPeriods, allPayments, allTx, allAudit] = await Promise.all([
      listSubcollection(uid, 'trees', mapTreeDoc),
      listSubcollection(uid, 'arisanMembers', mapArisanMemberDoc),
      listSubcollection(uid, 'arisanPeriods', mapArisanPeriodDoc),
      listSubcollection(uid, 'arisanPayments', mapArisanPaymentDoc),
      listSubcollection(uid, 'arisanTransactions', mapArisanTransactionDoc),
      listSubcollection(uid, 'auditLogs', mapAuditLogDoc),
    ]);

    const members = allMembers
      .filter((m) => m.groupId === groupId)
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    const periods = allPeriods
      .filter((p) => p.groupId === groupId)
      .sort((a, b) => b.periodNumber - a.periodNumber);
    const payments = allPayments
      .filter((p) => p.groupId === groupId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const transactions = allTx
      .filter((t) => t.groupId === groupId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const auditLogs = allAudit
      .filter((l) => l.arisanGroupId === groupId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      group: buildArisanSummary(rawGroup, trees, members, periods, payments, transactions),
      members,
      periods,
      payments,
      transactions,
      auditLogs,
    };
  },

  async addArisanMember(groupId: number, payload: Record<string, unknown>) {
    const { uid, profile } = await ensureUserDoc();
    const displayName = clamp(payload.displayName, 120);
    if (!displayName) throw new Error('Nama peserta wajib diisi.');

    const existing = (await listSubcollection(uid, 'arisanMembers', mapArisanMemberDoc)).filter(
      (m) => m.groupId === groupId,
    );
    const seq = existing.length + 1;
    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const familyMemberId = toNullableNum(payload.familyMemberId);
    const role: ArisanRole =
      payload.role === 'ketua' || payload.role === 'bendahara' ? payload.role : 'anggota';

    const docData: Record<string, unknown> = {
      id,
      ownerUid: uid,
      groupId,
      displayName,
      contactNote: clamp(payload.contactNote, 160),
      role,
      sequenceNumber: seq,
      status: 'active',
      joinedAt: serverTimestamp(),
    };
    if (familyMemberId) docData.familyMemberId = familyMemberId;

    const path = `users/${uid}/arisanMembers/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanMembers', String(id)), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'ADD_ARISAN_MEMBER',
      entityType: 'arisan_member',
      entityId: String(id),
      summary: `Menambahkan peserta arisan "${displayName}"`,
    });

    const member: ArisanMember = {
      id,
      groupId,
      familyMemberId,
      userId: null,
      displayName,
      contactNote: String(docData.contactNote),
      role,
      sequenceNumber: seq,
      status: 'active',
      joinedAt: nowIso,
    };
    return { member };
  },

  async createArisanPeriod(groupId: number, payload: Record<string, unknown>) {
    const { uid, profile } = await ensureUserDoc();
    const existing = (await listSubcollection(uid, 'arisanPeriods', mapArisanPeriodDoc)).filter(
      (p) => p.groupId === groupId,
    );
    const num = existing.length + 1;
    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const title = clamp(payload.title, 120) || `Periode ${num}`;
    const dueDate = clamp(payload.dueDate, 32) || nowIso.slice(0, 10);
    const meetingDate = clamp(payload.meetingDate, 32);
    const contributionAmount = Math.max(1, Math.round(Number(payload.contributionAmount) || 100000));

    const path = `users/${uid}/arisanPeriods/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanPeriods', String(id)), {
        id,
        ownerUid: uid,
        groupId,
        periodNumber: num,
        title,
        dueDate,
        meetingDate,
        contributionAmount,
        status: 'open',
        payoutAmount: 0,
        drawMethodUsed: '',
        drawExecutedBy: '',
        drawExecutedAt: '',
        drawNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'CREATE_ARISAN_PERIOD',
      entityType: 'arisan_period',
      entityId: String(id),
      summary: `Membuka periode baru "${title}"`,
    });

    const period: ArisanPeriod = {
      id,
      groupId,
      periodNumber: num,
      title,
      dueDate,
      meetingDate,
      contributionAmount,
      status: 'open',
      winnerMemberId: null,
      payoutAmount: 0,
      drawMethodUsed: '',
      drawExecutedBy: '',
      drawExecutedAt: null,
      drawNotes: '',
      createdAt: nowIso,
    };
    return { period };
  },

  async recordArisanPayment(groupId: number, payload: Record<string, unknown>) {
    const { uid, profile } = await ensureUserDoc();
    const periodId = Number(payload.periodId);
    const arisanMemberId = Number(payload.arisanMemberId);
    const amount = Math.round(Number(payload.amount) || 0);
    const penaltyPaid = Math.max(0, Math.round(Number(payload.penaltyPaid) || 0));
    if (amount <= 0) throw new Error('Nominal pembayaran harus lebih besar dari Rp 0.');

    const proofUrl = String(payload.proofUrl ?? '');
    assertMediaSize(proofUrl, 'Bukti pembayaran');

    const [periodSnap, memberSnap, allPayments] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'arisanPeriods', String(periodId))).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `users/${uid}/arisanPeriods/${periodId}`),
      ),
      getDoc(doc(db, 'users', uid, 'arisanMembers', String(arisanMemberId))).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `users/${uid}/arisanMembers/${arisanMemberId}`),
      ),
      listSubcollection(uid, 'arisanPayments', mapArisanPaymentDoc),
    ]);

    if (!periodSnap.exists() || !memberSnap.exists()) {
      throw new Error('Periode atau peserta tidak valid.');
    }
    const period = mapArisanPeriodDoc(periodSnap.data() as Record<string, unknown>);
    const member = mapArisanMemberDoc(memberSnap.data() as Record<string, unknown>);

    const paidAt = clamp(payload.paidAt, 32) || new Date().toISOString().slice(0, 10);
    const prevSum = allPayments
      .filter((p) => !p.isReversed && p.periodId === periodId && p.arisanMemberId === arisanMemberId)
      .reduce((s, p) => s + p.amount, 0);
    const total = prevSum + amount;
    const status: ArisanPayment['status'] =
      total >= period.contributionAmount ? (paidAt > period.dueDate ? 'late' : 'paid') : 'partial';
    const method: ArisanPayment['method'] =
      payload.method === 'tunai' || payload.method === 'ewallet' ? payload.method : 'transfer';
    const isOverpayment = total > period.contributionAmount;

    const paymentId = nextNumericId();
    const nowIso = new Date().toISOString();
    const payPath = `users/${uid}/arisanPayments/${paymentId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanPayments', String(paymentId)), {
        id: paymentId,
        ownerUid: uid,
        groupId,
        periodId,
        arisanMemberId,
        amount,
        penaltyPaid,
        paidAt,
        method,
        status,
        isOverpayment,
        proofUrl,
        notes: clamp(payload.notes, 500),
        verifiedBy: clamp(profile.name, 120),
        isReversed: false,
        reversalReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, payPath);
    }

    const txId = nextNumericId();
    const txAmount = amount + penaltyPaid;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanTransactions', String(txId)), {
        id: txId,
        ownerUid: uid,
        groupId,
        type: 'income',
        category: penaltyPaid > 0 ? 'Iuran + Denda' : 'Iuran Arisan',
        amount: txAmount,
        signedDelta: txAmount,
        transactionDate: paidAt,
        description: clamp(`Pembayaran ${member.displayName} (${period.title})`, 500),
        referencePaymentId: paymentId,
        recordedBy: clamp(profile.name, 120),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanTransactions/${txId}`);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'RECORD_PAYMENT',
      entityType: 'arisan_payment',
      entityId: String(paymentId),
      summary: `Mencatat iuran ${member.displayName} Rp ${amount.toLocaleString('id-ID')}`,
    });

    const payment: ArisanPayment = {
      id: paymentId,
      groupId,
      periodId,
      arisanMemberId,
      amount,
      penaltyPaid,
      paidAt,
      method,
      status,
      isOverpayment,
      proofUrl,
      notes: clamp(payload.notes, 500),
      verifiedBy: profile.name,
      isReversed: false,
      reversalReason: '',
      createdAt: nowIso,
    };
    return { payment };
  },

  async reverseArisanPayment(groupId: number, paymentId: number, reason: string) {
    const { uid, profile } = await ensureUserDoc();
    const payPath = `users/${uid}/arisanPayments/${paymentId}`;
    const ref = doc(db, 'users', uid, 'arisanPayments', String(paymentId));

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, payPath);
    }
    if (!snap.exists()) throw new Error('Pembayaran tidak valid.');
    const existing = mapArisanPaymentDoc(snap.data() as Record<string, unknown>);
    if (existing.groupId !== groupId || existing.isReversed) {
      throw new Error('Pembayaran tidak valid.');
    }

    const cleanReason = clamp(reason, 300) || 'Koreksi bendahara';
    try {
      await updateDoc(ref, {
        isReversed: true,
        reversalReason: cleanReason,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, payPath);
    }

    const delta = existing.amount + existing.penaltyPaid;
    const txId = nextNumericId();
    try {
      await setDoc(doc(db, 'users', uid, 'arisanTransactions', String(txId)), {
        id: txId,
        ownerUid: uid,
        groupId,
        type: 'adjustment',
        category: 'Koreksi Pembayaran',
        amount: Math.max(1, delta),
        signedDelta: -delta,
        transactionDate: new Date().toISOString().slice(0, 10),
        description: clamp(`Pembatalan pembayaran #${paymentId}: ${cleanReason}`, 500),
        referencePaymentId: paymentId,
        recordedBy: clamp(profile.name, 120),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanTransactions/${txId}`);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'REVERSE_PAYMENT',
      entityType: 'arisan_payment',
      entityId: String(paymentId),
      summary: `Koreksi pembayaran #${paymentId}: ${cleanReason}`,
    });

    return { reversed: true };
  },

  async createCashTransaction(groupId: number, payload: Record<string, unknown>) {
    const { uid, profile } = await ensureUserDoc();
    const amount = Math.round(Number(payload.amount) || 0);
    if (amount <= 0) throw new Error('Nominal transaksi harus lebih besar dari Rp 0.');

    const type: ArisanCashTransaction['type'] =
      payload.type === 'expense' || payload.type === 'adjustment' ? payload.type : 'income';
    const signedDelta =
      type === 'income'
        ? amount
        : type === 'expense'
          ? -amount
          : payload.adjustmentDirection === 'subtract'
            ? -amount
            : amount;

    const id = nextNumericId();
    const nowIso = new Date().toISOString();
    const category = clamp(payload.category, 120) || 'Transaksi Kas';
    const transactionDate = clamp(payload.transactionDate, 32) || nowIso.slice(0, 10);
    const description = clamp(payload.description, 500);

    const path = `users/${uid}/arisanTransactions/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'arisanTransactions', String(id)), {
        id,
        ownerUid: uid,
        groupId,
        type,
        category,
        amount,
        signedDelta,
        transactionDate,
        description,
        recordedBy: clamp(profile.name, 120),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'CREATE_CASH_TX',
      entityType: 'arisan_cash_transaction',
      entityId: String(id),
      summary: `Mencatat kas (${category}) Rp ${amount.toLocaleString('id-ID')}`,
    });

    const transaction: ArisanCashTransaction = {
      id,
      groupId,
      type,
      category,
      amount,
      signedDelta,
      transactionDate,
      description,
      referencePaymentId: null,
      recordedBy: profile.name,
      createdAt: nowIso,
    };
    return { transaction };
  },

  async assignArisanWinner(groupId: number, periodId: number, payload: Record<string, unknown>) {
    const { uid, profile } = await ensureUserDoc();
    const [allPeriods, allMembers] = await Promise.all([
      listSubcollection(uid, 'arisanPeriods', mapArisanPeriodDoc),
      listSubcollection(uid, 'arisanMembers', mapArisanMemberDoc),
    ]);

    const period = allPeriods.find((p) => p.groupId === groupId && p.id === periodId);
    const members = allMembers
      .filter((m) => m.groupId === groupId && m.status === 'active')
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    if (!period || members.length === 0) {
      throw new Error('Periode atau peserta belum tersedia.');
    }
    if (period.status === 'closed') {
      throw new Error('Periode ini sudah ditutup dan memiliki penerima.');
    }

    const prior = new Set(
      allPeriods
        .filter((p) => p.groupId === groupId && p.id !== periodId && p.winnerMemberId !== null)
        .map((p) => p.winnerMemberId!),
    );
    const eligible = members.filter((m) => !prior.has(m.id));
    const method = clamp(payload.method, 40) || 'lottery';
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
      throw new Error(
        `${chosen.displayName} sudah pernah menang. Centang konfirmasi jika ingin mengulang.`,
      );
    }

    const payout = Math.max(
      0,
      Math.round(Number(payload.payoutAmount ?? period.contributionAmount * members.length)),
    );
    const nowIso = new Date().toISOString();
    const drawNotes = clamp(payload.drawNotes, 500);
    const periodPath = `users/${uid}/arisanPeriods/${periodId}`;

    try {
      await updateDoc(doc(db, 'users', uid, 'arisanPeriods', String(periodId)), {
        status: 'closed',
        winnerMemberId: chosen.id,
        payoutAmount: payout,
        drawMethodUsed: method,
        drawExecutedBy: clamp(profile.name, 120),
        drawExecutedAt: nowIso,
        drawNotes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, periodPath);
    }

    if (payload.recordCashPayout !== false && payout > 0) {
      const txId = nextNumericId();
      try {
        await setDoc(doc(db, 'users', uid, 'arisanTransactions', String(txId)), {
          id: txId,
          ownerUid: uid,
          groupId,
          type: 'expense',
          category: 'Penyaluran Arisan',
          amount: payout,
          signedDelta: -payout,
          transactionDate: nowIso.slice(0, 10),
          description: clamp(`Penyaluran ${period.title} kepada ${chosen.displayName}`, 500),
          recordedBy: clamp(profile.name, 120),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/arisanTransactions/${txId}`);
      }
    }

    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'ASSIGN_ARISAN_WINNER',
      entityType: 'arisan_period',
      entityId: String(periodId),
      summary: `Menetapkan ${chosen.displayName} sebagai penerima ${period.title}`,
    });

    const updatedPeriod: ArisanPeriod = {
      ...period,
      status: 'closed',
      winnerMemberId: chosen.id,
      payoutAmount: payout,
      drawMethodUsed: method,
      drawExecutedBy: profile.name,
      drawExecutedAt: nowIso,
      drawNotes,
    };
    return { period: updatedPeriod, winner: chosen };
  },

  async archiveArisanGroup(groupId: number) {
    const { uid, profile } = await ensureUserDoc();
    const path = `users/${uid}/arisanGroups/${groupId}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'arisanGroups', String(groupId)), {
        status: 'archived',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    await writeAudit(uid, profile.name, {
      familyTreeId: null,
      arisanGroupId: groupId,
      action: 'ARCHIVE_ARISAN_GROUP',
      entityType: 'arisan_group',
      entityId: String(groupId),
      summary: `Mengarsipkan kelompok arisan #${groupId}`,
    });
    return { archived: true };
  },

  async seedDemoWorkspace() {
    const { tree } = await firestoreStore.createTree({
      name: 'Keluarga Besar Santoso',
      description: 'Arsip silsilah lintas generasi Trah R. Bambang Santoso & Hj. Rahmawati.',
      visibility: 'members',
    });

    const [m1, m2, m3, m4, m5] = await Promise.all([
      firestoreStore
        .createMember(tree.id, {
          fullName: 'R. Bambang Santoso',
          nickname: 'Eyang Kakung',
          gender: 'male',
          birthDate: '1942-05-14',
          deathDate: '2016-11-03',
          isLiving: false,
          birthPlace: 'Yogyakarta',
          branchName: 'Cabang Utama',
        })
        .then((r) => r.member),
      firestoreStore
        .createMember(tree.id, {
          fullName: 'Hj. Rahmawati Putri',
          nickname: 'Eyang Putri',
          gender: 'female',
          birthDate: '1946-09-21',
          isLiving: true,
          birthPlace: 'Solo',
          branchName: 'Cabang Utama',
        })
        .then((r) => r.member),
      firestoreStore
        .createMember(tree.id, {
          fullName: 'Hendra Santoso',
          nickname: 'Pak Hendra',
          gender: 'male',
          birthDate: '1970-02-11',
          isLiving: true,
          birthPlace: 'Yogyakarta',
          residence: 'Jakarta Selatan',
          branchName: 'Cabang Jakarta',
        })
        .then((r) => r.member),
      firestoreStore
        .createMember(tree.id, {
          fullName: 'Dewi Lestari',
          nickname: 'Bu Dewi',
          gender: 'female',
          birthDate: '1973-07-08',
          isLiving: true,
          birthPlace: 'Bandung',
          residence: 'Jakarta Selatan',
          branchName: 'Cabang Jakarta',
        })
        .then((r) => r.member),
      firestoreStore
        .createMember(tree.id, {
          fullName: 'Rizki Pratama Santoso',
          nickname: 'Rizki',
          gender: 'male',
          birthDate: '1997-08-19',
          isLiving: true,
          birthPlace: 'Jakarta',
          residence: 'Jakarta Selatan',
          branchName: 'Cabang Jakarta',
        })
        .then((r) => r.member),
    ]);

    await firestoreStore.createRelationship(tree.id, {
      fromMemberId: m1.id,
      toMemberId: m2.id,
      relationshipType: 'partner',
      subtype: 'married',
      startDate: '1968-06-15',
    });
    await firestoreStore.createRelationship(tree.id, {
      fromMemberId: m1.id,
      toMemberId: m3.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });
    await firestoreStore.createRelationship(tree.id, {
      fromMemberId: m2.id,
      toMemberId: m3.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });
    await firestoreStore.createRelationship(tree.id, {
      fromMemberId: m3.id,
      toMemberId: m4.id,
      relationshipType: 'partner',
      subtype: 'married',
      startDate: '1996-04-20',
    });
    await firestoreStore.createRelationship(tree.id, {
      fromMemberId: m3.id,
      toMemberId: m5.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });
    await firestoreStore.createRelationship(tree.id, {
      fromMemberId: m4.id,
      toMemberId: m5.id,
      relationshipType: 'parent_child',
      subtype: 'biological',
    });

    const arisan = await firestoreStore.createArisanGroup({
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
    await firestoreStore.addArisanMember(arisan.group.id, {
      displayName: 'Dewi Lestari',
      familyMemberId: m4.id,
      role: 'bendahara',
    });
    await firestoreStore.addArisanMember(arisan.group.id, {
      displayName: 'Rizki Pratama Santoso',
      familyMemberId: m5.id,
      role: 'anggota',
    });

    return { treeId: tree.id, arisanGroupId: arisan.group.id };
  },
};
