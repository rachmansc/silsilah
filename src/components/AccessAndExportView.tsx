import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  History,
  Link as LinkIcon,
  Megaphone,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AccessRequest,
  AuditLogEntry,
  CollaboratorStatus,
  FamilyMember,
  FamilyRelationship,
  FamilyTreeSummary,
  TreeBannerConfig,
  TreeCollaborator,
  TreeRole,
  TreeVisibility,
} from '../types/domain.ts';
import { LayoutGroup, motion } from 'motion/react';
import {
  downloadTextFile,
  exportMembersToCsv,
  generateMemberCsvTemplate,
  parseMembersCsv,
  type ParsedCsvMemberRow,
} from '../utils/csv.ts';
import {
  MagneticButton,
  RadarPulseBeacon,
  SPRING_SNAPPY,
  ScrambleText,
} from './motion/MotionPrimitives.tsx';
import { BannerSettingsForm } from './BannerSettingsForm.tsx';

interface AccessAndExportViewProps {
  mode: 'access' | 'data' | 'audit';
  currentUserUid: string;
  tree: FamilyTreeSummary;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  collaborators: TreeCollaborator[];
  accessRequests?: AccessRequest[];
  auditLogs: AuditLogEntry[];
  onUpdateTree: (payload: {
    name?: string;
    description?: string;
    visibility?: TreeVisibility;
    regenerateShareToken?: boolean;
    revokeShareToken?: boolean;
    shareExpiryDays?: number | null;
    bannerConfig?: TreeBannerConfig | null;
  }) => Promise<void>;
  onArchiveTree: () => Promise<void>;
  onInviteCollaborator: (
    email: string,
    role: TreeRole,
    options?: {
      userName?: string;
      requireApproval?: boolean;
      activateImmediately?: boolean;
      requestNote?: string;
    },
  ) => Promise<void>;
  onUpdateCollaborator: (
    collabId: number,
    payload: {
      role?: TreeRole;
      revoke?: boolean;
      action?: 'approve' | 'reject' | 'revoke' | 'restore';
      reviewNote?: string;
    },
  ) => Promise<void>;
  onReviewAccessRequest: (
    requestId: number,
    payload: {
      decision: 'approved' | 'rejected';
      approvedRole?: 'admin' | 'editor' | 'viewer';
      reviewNote?: string;
    },
  ) => Promise<void>;
  onImportCsvRows: (rows: Array<Record<string, unknown>>) => Promise<void>;
}

type AccessTab = 'approvals' | 'users' | 'roles' | 'privacy';
type UserStatusFilter = 'all' | 'active' | 'pending_approval' | 'invited' | 'inactive';

const ROLE_META: Record<TreeRole, { label: string; summary: string }> = {
  owner: {
    label: 'Owner',
    summary: 'Pemilik utama pohon dengan kendali penuh atas anggota, role, privasi, dan pengarsipan.',
  },
  admin: {
    label: 'Admin',
    summary: 'Mengelola anggota, menyetujui/menolak permintaan akses, mengatur role, dan privasi.',
  },
  editor: {
    label: 'Editor',
    summary: 'Menambah dan memperbarui profil anggota, relasi keluarga, cerita, serta galeri.',
  },
  viewer: {
    label: 'Viewer',
    summary: 'Melihat pohon silsilah, profil keluarga, dan galeri dalam mode baca saja.',
  },
};

const ROLE_MATRIX_ROWS: Array<{
  capability: string;
  owner: string;
  admin: string;
  editor: string;
  viewer: string;
}> = [
  {
    capability: 'Melihat pohon silsilah, profil, dan galeri keluarga',
    owner: 'Penuh',
    admin: 'Penuh',
    editor: 'Penuh',
    viewer: 'Baca saja',
  },
  {
    capability: 'Menambah, mengubah & mengarsipkan anggota serta relasi',
    owner: 'Penuh',
    admin: 'Penuh',
    editor: 'Penuh',
    viewer: 'Tidak',
  },
  {
    capability: 'Mengunggah cerita, foto & memilih Highlight Galeri',
    owner: 'Penuh',
    admin: 'Penuh',
    editor: 'Penuh',
    viewer: 'Tidak',
  },
  {
    capability: 'Mengimpor CSV & mengekspor cadangan data keluarga',
    owner: 'Penuh',
    admin: 'Penuh',
    editor: 'Penuh',
    viewer: 'Ekspor saja',
  },
  {
    capability: 'Mengundang pengguna, mengubah role & Approval Admin',
    owner: 'Penuh',
    admin: 'Penuh',
    editor: 'Tidak',
    viewer: 'Tidak',
  },
  {
    capability: 'Mengatur privasi pohon & tautan berbagi publik',
    owner: 'Penuh',
    admin: 'Penuh',
    editor: 'Tidak',
    viewer: 'Tidak',
  },
  {
    capability: 'Mengarsipkan pohon keluarga secara menyeluruh',
    owner: 'Penuh',
    admin: 'Tidak',
    editor: 'Tidak',
    viewer: 'Tidak',
  },
];

function formatStatusLabel(status: CollaboratorStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'active':
      return { label: 'Aktif', colorClass: 'text-emerald-700' };
    case 'pending_approval':
      return { label: 'Menunggu Approval', colorClass: 'text-amber-700' };
    case 'invited':
      return { label: 'Diundang', colorClass: 'text-[#1d5fd1]' };
    case 'rejected':
      return { label: 'Ditolak', colorClass: 'text-rose-700' };
    case 'revoked':
      return { label: 'Dicabut', colorClass: 'text-slate-500' };
  }
}

export function AccessAndExportView({
  mode,
  currentUserUid,
  tree,
  members,
  relationships,
  collaborators,
  accessRequests = [],
  auditLogs,
  onUpdateTree,
  onArchiveTree,
  onInviteCollaborator,
  onUpdateCollaborator,
  onReviewAccessRequest,
  onImportCsvRows,
}: AccessAndExportViewProps) {
  const canAdmin = tree.role === 'owner' || tree.role === 'admin';
  const canEdit = tree.role !== 'viewer';

  // Sync tree settings when switching active tree
  const [treeName, setTreeName] = useState(tree.name);
  const [treeDesc, setTreeDesc] = useState(tree.description);
  const [visibility, setVisibility] = useState<TreeVisibility>(tree.visibility);
  const [shareExpiryDays, setShareExpiryDays] = useState('30');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedJoinLink, setCopiedJoinLink] = useState(false);

  useEffect(() => {
    setTreeName(tree.name);
    setTreeDesc(tree.description);
    setVisibility(tree.visibility);
  }, [tree.id, tree.name, tree.description, tree.visibility]);

  // Access management state
  const pendingCollabRequests = useMemo(
    () => collaborators.filter((c) => c.status === 'pending_approval'),
    [collaborators],
  );
  const pendingCrossRequests = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending_approval'),
    [accessRequests],
  );
  const totalPending = pendingCollabRequests.length + pendingCrossRequests.length;

  const [accessTab, setAccessTab] = useState<AccessTab>(
    totalPending > 0 ? 'approvals' : 'users',
  );
  const [userFilter, setUserFilter] = useState<UserStatusFilter>('all');
  const [userSearch, setUserSearch] = useState('');

  // Invite / Request entry form
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [inviteMode, setInviteMode] = useState<'approval' | 'invite' | 'direct'>('approval');
  const [inviteNote, setInviteNote] = useState('');

  // Per-row approval role overrides & review notes
  const [approvalRoleDrafts, setApprovalRoleDrafts] = useState<
    Record<string, 'admin' | 'editor' | 'viewer'>
  >({});
  const [reviewNoteDrafts, setReviewNoteDrafts] = useState<Record<string, string>>({});

  // CSV Import State
  const [parsedRows, setParsedRows] = useState<ParsedCsvMemberRow[]>([]);
  const [maskLivingExport, setMaskLivingExport] = useState(true);
  const [auditFilter, setAuditFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmArchiveTree, setConfirmArchiveTree] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const shareUrl = tree.shareToken
    ? `${window.location.origin}/?share=${tree.shareToken}`
    : '';

  const joinRequestUrl = `${window.location.origin}/?joinTree=${encodeURIComponent(
    String(tree.id),
  )}&owner=${encodeURIComponent(tree.ownerUid ?? currentUserUid)}&name=${encodeURIComponent(tree.name)}`;

  const copyShareLink = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const copyJoinRequestLink = () => {
    navigator.clipboard.writeText(joinRequestUrl);
    setCopiedJoinLink(true);
    setTimeout(() => setCopiedJoinLink(false), 2000);
  };

  const handleSaveTreeSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    setFeedback(null);
    try {
      await onUpdateTree({
        name: treeName,
        description: treeDesc,
        visibility,
        shareExpiryDays: Number(shareExpiryDays) || null,
      });
      setFeedback('Pengaturan pohon dan privasi berhasil disimpan.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal memperbarui pengaturan.');
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    setFeedback(null);
    try {
      await onInviteCollaborator(inviteEmail, inviteRole, {
        userName: inviteName,
        requireApproval: inviteMode === 'approval',
        activateImmediately: inviteMode === 'direct',
        requestNote: inviteNote,
      });
      const submittedEmail = inviteEmail;
      setInviteName('');
      setInviteEmail('');
      setInviteNote('');
      if (inviteMode === 'approval') {
        setFeedback(
          `Permintaan akses untuk ${submittedEmail} telah masuk ke Antrean Approval Admin.`,
        );
        setAccessTab('approvals');
      } else if (inviteMode === 'direct') {
        setFeedback(`Akses ${submittedEmail} (${ROLE_META[inviteRole].label}) telah diaktifkan.`);
      } else {
        setFeedback(`Undangan untuk ${submittedEmail} (${ROLE_META[inviteRole].label}) tersimpan.`);
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal memproses pengguna.');
    } finally {
      setBusy(false);
    }
  };

  const handleCollabAction = async (
    collabId: number,
    payload: {
      role?: TreeRole;
      action?: 'approve' | 'reject' | 'revoke' | 'restore';
      reviewNote?: string;
    },
    successMessage: string,
  ) => {
    setBusy(true);
    setErrMsg(null);
    setFeedback(null);
    try {
      await onUpdateCollaborator(collabId, payload);
      setFeedback(successMessage);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal memperbarui status kolaborator.');
    } finally {
      setBusy(false);
    }
  };

  const handleCrossRequestDecision = async (
    req: AccessRequest,
    decision: 'approved' | 'rejected',
  ) => {
    const key = `req-${req.id}`;
    const chosenRole = approvalRoleDrafts[key] ?? req.requestedRole;
    const note = reviewNoteDrafts[key] ?? '';
    setBusy(true);
    setErrMsg(null);
    setFeedback(null);
    try {
      await onReviewAccessRequest(req.id, {
        decision,
        approvedRole: chosenRole,
        reviewNote: note,
      });
      setFeedback(
        decision === 'approved'
          ? `Permintaan ${req.requesterName} disetujui dengan peran ${ROLE_META[chosenRole].label}.`
          : `Permintaan akses ${req.requesterName} telah ditolak.`,
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal memproses persetujuan.');
    } finally {
      setBusy(false);
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseMembersCsv(text, members);
      setParsedRows(parsed);
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    const valid = parsedRows.filter((r) => r.errors.length === 0);
    if (valid.length === 0) return;
    setBusy(true);
    setErrMsg(null);
    try {
      await onImportCsvRows(valid as unknown as Array<Record<string, unknown>>);
      setParsedRows([]);
      setFeedback(`Berhasil mengimpor ${valid.length} anggota ke pohon keluarga.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal mengimpor CSV.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'AkarKeluarga',
      tree: {
        name: tree.name,
        description: tree.description,
        visibility: tree.visibility,
      },
      members,
      relationships,
    };
    downloadTextFile(
      `backup-akarkeluarga-${tree.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8;',
    );
  };

  if (mode === 'audit') {
    const q = auditFilter.trim().toLowerCase();
    const filteredLogs = auditLogs.filter(
      (l) =>
        !q ||
        l.summary.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q),
    );
    return (
      <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">Log Audit Perubahan</h2>
              <p className="text-xs text-slate-500">
                Mencatat setiap penambahan, pembaruan, approval akses, dan pengaturan penting.
              </p>
            </div>
          </div>
          <input
            value={auditFilter}
            onChange={(e) => setAuditFilter(e.target.value)}
            placeholder="Filter aktor atau aktivitas..."
            className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs sm:w-64"
          />
        </div>

        <div className="divide-y divide-blue-50">
          {filteredLogs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Belum ada log audit.</p>
          ) : (
            filteredLogs.map((l) => (
              <div key={l.id} className="flex items-start justify-between gap-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-[#0f2444]">{l.summary}</p>
                  <p className="text-slate-500">
                    {l.actorName} · {l.action} · {l.entityType}
                  </p>
                </div>
                <span className="shrink-0 font-mono-num tabular-nums text-slate-400">
                  {new Date(l.createdAt).toLocaleString('id-ID')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (mode === 'data') {
    const validCount = parsedRows.filter((r) => r.errors.length === 0).length;
    return (
      <div className="space-y-5">
        {feedback && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-800">
            {feedback}
          </div>
        )}
        {errMsg && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
            {errMsg}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-3xl bg-white p-6 border border-blue-100 space-y-4">
            <h2 className="text-base font-extrabold text-[#0f2444]">Ekspor & Pencadangan Data</h2>
            <p className="text-xs text-slate-500">
              Unduh daftar anggota ke CSV atau cadangkan seluruh pohon (profil & relasi) dalam
              format JSON.
            </p>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={maskLivingExport}
                onChange={(e) => setMaskLivingExport(e.target.checked)}
              />
              Sembunyikan tanggal lahir & alamat anggota masih hidup pada ekspor CSV
            </label>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const csv = exportMembersToCsv(
                    members.filter((m) => !m.archivedAt),
                    maskLivingExport,
                  );
                  downloadTextFile(
                    `anggota-${tree.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
                    csv,
                  );
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Ekspor Anggota CSV
              </button>
              <button
                type="button"
                onClick={handleBackupJson}
                className="inline-flex items-center gap-2 rounded-xl bg-[#edf4ff] px-4 py-2.5 text-xs font-bold text-[#143466] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Cadangkan JSON Lengkap
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-white p-6 border border-blue-100 space-y-4">
            <h2 className="text-base font-extrabold text-[#0f2444]">Impor Anggota via CSV</h2>
            <p className="text-xs text-slate-500">
              Unduh template resmi, isi daftar keluarga, lalu unggah untuk validasi dan pratinjau
              sebelum disimpan.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('template-anggota-akarkeluarga.csv', generateMemberCsvTemplate())
                }
                className="inline-flex items-center gap-2 rounded-xl bg-[#edf4ff] px-4 py-2.5 text-xs font-bold text-[#143466] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Unduh Template CSV
              </button>

              {canEdit && (
                <label className="inline-flex items-center gap-2 rounded-xl bg-[#163a72] px-4 py-2.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-4 w-4" />
                  Pilih File CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFile}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        {parsedRows.length > 0 && (
          <div className="rounded-3xl bg-white p-5 border border-blue-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0f2444]">
                  Pratinjau Impor CSV ({parsedRows.length} baris)
                </h3>
                <p className="text-xs text-slate-500">
                  {validCount} baris valid siap diimpor. Baris yang memiliki error akan dilewati.
                </p>
              </div>
              <button
                type="button"
                disabled={busy || validCount === 0}
                onClick={handleConfirmImport}
                className="rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {busy ? 'Mengimpor...' : `Impor ${validCount} Anggota Valid`}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-blue-100 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Baris</th>
                    <th className="py-2 pr-3">Nama Lengkap</th>
                    <th className="py-2 pr-3">Lahir</th>
                    <th className="py-2 pr-3">Cabang</th>
                    <th className="py-2">Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-50">
                  {parsedRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="py-2 pr-3 font-mono-num tabular-nums">{row.rowNumber}</td>
                      <td className="py-2 pr-3 font-bold text-[#0f2444]">{row.fullName || '-'}</td>
                      <td className="py-2 pr-3 font-mono-num tabular-nums">
                        {row.birthDate || '-'}
                      </td>
                      <td className="py-2 pr-3">{row.branchName || '-'}</td>
                      <td className="py-2">
                        {row.errors.length > 0 ? (
                          <span className="font-semibold text-rose-600">
                            {row.errors.join(' ')}
                          </span>
                        ) : row.warnings.length > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {row.warnings.join(' ')}
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-600">Valid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Default: mode === 'access'
  const activeCount = collaborators.filter((c) => c.status === 'active').length;
  const invitedCount = collaborators.filter((c) => c.status === 'invited').length;
  const inactiveCount = collaborators.filter(
    (c) => c.status === 'revoked' || c.status === 'rejected',
  ).length;

  const reviewedHistory = [
    ...accessRequests
      .filter((r) => r.status !== 'pending_approval')
      .map((r) => ({
        key: `hist-req-${r.id}`,
        name: r.requesterName,
        email: r.requesterEmail,
        decision: r.status === 'approved' ? 'Disetujui' : 'Ditolak',
        isApproved: r.status === 'approved',
        roleLabel: ROLE_META[r.approvedRole ?? r.requestedRole].label,
        reviewedBy: r.reviewedBy || 'Admin',
        reviewedAt: r.reviewedAt || r.updatedAt,
        reviewNote: r.reviewNote || '',
      })),
    ...collaborators
      .filter((c) => c.role !== 'owner' && c.reviewedAt)
      .map((c) => ({
        key: `hist-col-${c.id}`,
        name: c.userName || c.invitedEmail || 'Kontributor',
        email: c.userEmail || c.invitedEmail || '',
        decision:
          c.status === 'active'
            ? 'Disetujui'
            : c.status === 'rejected'
              ? 'Ditolak'
              : c.status === 'revoked'
                ? 'Dicabut'
                : 'Diperbarui',
        isApproved: c.status === 'active',
        roleLabel: ROLE_META[c.role].label,
        reviewedBy: c.reviewedBy || 'Admin',
        reviewedAt: c.reviewedAt!,
        reviewNote: c.reviewNote || '',
      })),
  ]
    .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt))
    .slice(0, 12);

  const searchQ = userSearch.trim().toLowerCase();
  const filteredCollaborators = collaborators.filter((c) => {
    if (userFilter === 'active' && c.status !== 'active') return false;
    if (userFilter === 'pending_approval' && c.status !== 'pending_approval') return false;
    if (userFilter === 'invited' && c.status !== 'invited') return false;
    if (userFilter === 'inactive' && c.status !== 'revoked' && c.status !== 'rejected') {
      return false;
    }
    if (!searchQ) return true;
    return (
      (c.userName ?? '').toLowerCase().includes(searchQ) ||
      (c.userEmail ?? '').toLowerCase().includes(searchQ) ||
      (c.invitedEmail ?? '').toLowerCase().includes(searchQ) ||
      c.role.toLowerCase().includes(searchQ)
    );
  });

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-800">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
      {errMsg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
          <span>{errMsg}</span>
          <button
            type="button"
            onClick={() => setErrMsg(null)}
            className="text-red-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Top KPI Summary Strip with ScrambleText Counters & Live Approval Radar Pulse */}
      <div className="rounded-3xl bg-white/90 backdrop-blur-md border border-blue-100 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-blue-100/80 shadow-xs">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Pengguna Aktif</p>
          <p className="mt-1 text-2xl font-extrabold text-[#0f2444] font-mono-num tabular-nums">
            <ScrambleText text={String(activeCount)} durationMs={360} charset="digits" />
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Peran Anda: <span className="font-semibold text-[#143466]">{ROLE_META[tree.role].label}</span>
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 inline-flex items-center gap-2">
            <span>Menunggu Approval Admin</span>
            {totalPending > 0 && <RadarPulseBeacon color="amber" size="sm" />}
          </p>
          <p
            className={`mt-1 text-2xl font-extrabold font-mono-num tabular-nums ${
              totalPending > 0 ? 'text-amber-700' : 'text-[#0f2444]'
            }`}
          >
            <ScrambleText text={String(totalPending)} durationMs={360} charset="digits" />
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {totalPending > 0 ? 'Perlu tinjauan dan persetujuan' : 'Semua permintaan sudah diproses'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Undangan Terkirim</p>
          <p className="mt-1 text-2xl font-extrabold text-[#0f2444] font-mono-num tabular-nums">
            <ScrambleText text={String(invitedCount)} durationMs={360} charset="digits" />
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Dapat diaktifkan langsung oleh Admin</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Ditolak / Dicabut</p>
          <p className="mt-1 text-2xl font-extrabold text-[#0f2444] font-mono-num tabular-nums">
            <ScrambleText text={String(inactiveCount)} durationMs={360} charset="digits" />
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Tercatat lengkap pada log audit</p>
        </div>
      </div>

      {/* Liquid Morphing Segmented Navigation Bar + Magnetic Shareable Join Link CTA */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <LayoutGroup id="access-segmented-tabs">
          <div className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-[#eaf1fc]/90 backdrop-blur-sm p-1">
            {(
              [
                { id: 'approvals' as const, label: 'Antrean Approval', icon: UserCheck, badge: totalPending },
                { id: 'users' as const, label: 'Pengguna & Role', icon: Users, badge: 0 },
                { id: 'roles' as const, label: 'Matriks Role', icon: ShieldCheck, badge: 0 },
                { id: 'privacy' as const, label: 'Privasi & Tautan', icon: LinkIcon, badge: 0 },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = accessTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAccessTab(tab.id)}
                  className={`relative z-10 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive ? 'text-[#0f2444]' : 'text-slate-600 hover:text-[#0f2444]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="access-tab-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 -z-10 rounded-xl bg-white shadow-xs"
                    />
                  )}
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono-num tabular-nums text-amber-700">
                      <RadarPulseBeacon color="amber" size="sm" />({tab.badge})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        {canAdmin && (
          <MagneticButton
            type="button"
            strength={5}
            glowColor="rgba(59, 130, 246, 0.18)"
            onClick={copyJoinRequestLink}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white/95 px-4 py-2 text-xs font-bold text-[#143466] hover:bg-[#edf4ff] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedJoinLink ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>
              {copiedJoinLink ? 'Tautan Pengajuan Tersalin' : 'Salin Tautan Pengajuan Akses'}
            </span>
          </MagneticButton>
        )}
      </div>

      {/* TAB 1: ANTREAN APPROVAL ADMIN */}
      {accessTab === 'approvals' && (
        <div className="space-y-6">
          <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-blue-50 pb-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0f2444]">
                  Antrean Persetujuan Admin
                </h2>
                <p className="text-xs text-slate-500">
                  Tinjau permintaan bergabung dari anggota keluarga, sesuaikan peran yang diberikan,
                  lalu setujui atau tolak.
                </p>
              </div>
              {canAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setInviteMode('approval');
                    setAccessTab('users');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#edf4ff] px-3.5 py-2 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Catat Permintaan Baru</span>
                </button>
              )}
            </div>

            {totalPending === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm font-bold text-[#0f2444]">
                  Tidak ada permintaan akses yang menunggu persetujuan
                </p>
                <p className="mx-auto max-w-md text-xs text-slate-500">
                  Bagikan tautan pengajuan akses kepada anggota keluarga agar mereka dapat mengajukan
                  role menggunakan akun Google mereka, atau catat pengajuan langsung dari tab Pengguna
                  & Role.
                </p>
                {canAdmin && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={copyJoinRequestLink}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d5fd1] px-4 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>
                        {copiedJoinLink ? 'Tautan Tersalin' : 'Salin Tautan Pengajuan Akses'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteMode('approval');
                        setAccessTab('users');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#edf4ff] px-4 py-2 text-xs font-bold text-[#143466] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Tambah Pengguna</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-blue-100/80">
                {/* Cross-user Access Requests from /accessRequests */}
                {pendingCrossRequests.map((req) => {
                  const draftKey = `req-${req.id}`;
                  const selectedRole = approvalRoleDrafts[draftKey] ?? req.requestedRole;
                  const noteDraft = reviewNoteDrafts[draftKey] ?? '';
                  return (
                    <div
                      key={draftKey}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-extrabold text-[#0f2444]">
                            {req.requesterName}
                          </p>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs font-semibold text-amber-700 inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Pengajuan Akun Google
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {req.requesterEmail} · Meminta role{' '}
                          <strong className="text-[#0f2444]">
                            {ROLE_META[req.requestedRole].label}
                          </strong>{' '}
                          ·{' '}
                          <span className="font-mono-num tabular-nums">
                            {new Date(req.createdAt).toLocaleString('id-ID')}
                          </span>
                        </p>
                        {req.requestNote && (
                          <p className="text-xs text-slate-600 pt-1">
                            Catatan pemohon: “{req.requestNote}”
                          </p>
                        )}
                      </div>

                      {canAdmin && (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:w-[480px] shrink-0">
                          <select
                            aria-label="Role yang disetujui"
                            value={selectedRole}
                            onChange={(e) =>
                              setApprovalRoleDrafts((prev) => ({
                                ...prev,
                                [draftKey]: e.target.value as 'admin' | 'editor' | 'viewer',
                              }))
                            }
                            className="h-9 rounded-xl border border-blue-100 bg-[#f8fbff] px-2.5 text-xs font-semibold text-[#0f2444]"
                          >
                            <option value="viewer">Viewer</option>
                            <option value="editor">Editor</option>
                            <option value="admin">Admin</option>
                          </select>
                          <input
                            value={noteDraft}
                            onChange={(e) =>
                              setReviewNoteDrafts((prev) => ({
                                ...prev,
                                [draftKey]: e.target.value,
                              }))
                            }
                            placeholder="Catatan admin (opsional)"
                            className="h-9 flex-1 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleCrossRequestDecision(req, 'approved')}
                              className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#1d5fd1] px-3.5 text-xs font-bold text-white hover:bg-[#164eb0] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Setujui</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleCrossRequestDecision(req, 'rejected')}
                              className="inline-flex h-9 items-center gap-1 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Direct Pending Collaborator Approvals */}
                {pendingCollabRequests.map((c) => {
                  const draftKey = `col-${c.id}`;
                  const defaultRole: 'admin' | 'editor' | 'viewer' =
                    c.role === 'admin' || c.role === 'editor' ? c.role : 'viewer';
                  const selectedRole = approvalRoleDrafts[draftKey] ?? defaultRole;
                  const noteDraft = reviewNoteDrafts[draftKey] ?? '';
                  const displayName = c.userName || c.invitedEmail || 'Pemohon';
                  return (
                    <div
                      key={draftKey}
                      className="py-4 first:pt-0 last:pb-0 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-extrabold text-[#0f2444]">{displayName}</p>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs font-semibold text-amber-700 inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Menunggu Approval
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {c.userEmail || c.invitedEmail} · Role diajukan:{' '}
                          <strong className="text-[#0f2444]">
                            {ROLE_META[c.requestedRole ?? c.role].label}
                          </strong>{' '}
                          ·{' '}
                          <span className="font-mono-num tabular-nums">
                            {new Date(c.createdAt).toLocaleString('id-ID')}
                          </span>
                        </p>
                        {c.requestNote && (
                          <p className="text-xs text-slate-600 pt-1">
                            Catatan: “{c.requestNote}”
                          </p>
                        )}
                      </div>

                      {canAdmin && (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:w-[480px] shrink-0">
                          <select
                            aria-label="Role yang disetujui"
                            value={selectedRole}
                            onChange={(e) =>
                              setApprovalRoleDrafts((prev) => ({
                                ...prev,
                                [draftKey]: e.target.value as 'admin' | 'editor' | 'viewer',
                              }))
                            }
                            className="h-9 rounded-xl border border-blue-100 bg-[#f8fbff] px-2.5 text-xs font-semibold text-[#0f2444]"
                          >
                            <option value="viewer">Viewer</option>
                            <option value="editor">Editor</option>
                            <option value="admin">Admin</option>
                          </select>
                          <input
                            value={noteDraft}
                            onChange={(e) =>
                              setReviewNoteDrafts((prev) => ({
                                ...prev,
                                [draftKey]: e.target.value,
                              }))
                            }
                            placeholder="Catatan keputusan (opsional)"
                            className="h-9 flex-1 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleCollabAction(
                                  c.id,
                                  { action: 'approve', role: selectedRole, reviewNote: noteDraft },
                                  `Akses ${displayName} disetujui sebagai ${ROLE_META[selectedRole].label}.`,
                                )
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#1d5fd1] px-3.5 text-xs font-bold text-white hover:bg-[#164eb0] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Setujui</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleCollabAction(
                                  c.id,
                                  { action: 'reject', reviewNote: noteDraft },
                                  `Permintaan akses ${displayName} ditolak.`,
                                )
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Riwayat Keputusan Approval */}
          {reviewedHistory.length > 0 && (
            <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 space-y-3">
              <h3 className="text-sm font-extrabold text-[#0f2444]">
                Riwayat Keputusan Approval Terbaru
              </h3>
              <div className="divide-y divide-blue-50">
                {reviewedHistory.map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0f2444]">
                        {item.name}{' '}
                        <span className="font-normal text-slate-500">({item.email})</span>
                      </p>
                      <p className="text-slate-500">
                        <span
                          className={
                            item.isApproved
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-rose-700'
                          }
                        >
                          {item.decision}
                        </span>{' '}
                        · Role {item.roleLabel} · oleh {item.reviewedBy}
                        {item.reviewNote ? ` · “${item.reviewNote}”` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono-num tabular-nums text-slate-400">
                      {new Date(item.reviewedAt).toLocaleString('id-ID')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PENGGUNA & ROLE */}
      {accessTab === 'users' && (
        <div className="space-y-6">
          {canAdmin && (
            <form
              onSubmit={handleInvite}
              className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 space-y-4"
            >
              <div>
                <h2 className="text-base font-extrabold text-[#0f2444]">
                  Tambah Pengguna & Atur Alur Approval
                </h2>
                <p className="text-xs text-slate-500">
                  Daftarkan akun Google anggota keluarga, pilih peran, dan tentukan apakah akses
                  masuk ke antrean approval admin terlebih dahulu atau langsung aktif.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nama Anggota (Opsional)
                  </label>
                  <input
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Mis. Budi Santoso"
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email Akun Google *
                  </label>
                  <input
                    required
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="budi.santoso@gmail.com"
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Role Pengguna
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as 'admin' | 'editor' | 'viewer')
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
                  >
                    <option value="viewer">Viewer (Baca Saja)</option>
                    <option value="editor">Editor (Kelola Data)</option>
                    <option value="admin">Admin (Kelola + Approval)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Alur Persetujuan
                  </label>
                  <select
                    value={inviteMode}
                    onChange={(e) =>
                      setInviteMode(e.target.value as 'approval' | 'invite' | 'direct')
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
                  >
                    <option value="approval">Masuk Antrean Approval Admin terlebih dahulu</option>
                    <option value="invite">Kirim Undangan (Status Diundang)</option>
                    <option value="direct">Aktifkan Langsung oleh Admin</option>
                  </select>
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Catatan Hubungan Keluarga (Opsional)
                  </label>
                  <input
                    value={inviteNote}
                    onChange={(e) => setInviteNote(e.target.value)}
                    placeholder="Mis. Putra ke-2 cabang Jakarta, bantu unggah foto"
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-10 w-full rounded-xl bg-[#163a72] text-xs font-bold text-white hover:bg-[#0e264c] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {inviteMode === 'approval'
                      ? 'Ajukan'
                      : inviteMode === 'direct'
                        ? 'Aktifkan'
                        : 'Undang'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Directory of Users & Roles */}
          <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#0f2444]">
                  Daftar Pengguna & Hak Akses
                </h2>
                <p className="text-xs text-slate-500">
                  Ubah role pengguna, setujui undangan, cabut akses, atau pulihkan akses kapan saja.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari nama, email, role..."
                    className="h-9 w-full rounded-xl border border-blue-100 bg-[#f8fbff] pl-8 pr-3 text-xs sm:w-52"
                  />
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-[#f1f6ff] p-1 overflow-x-auto">
                  {(
                    [
                      ['all', 'Semua'],
                      ['active', 'Aktif'],
                      ['pending_approval', 'Approval'],
                      ['invited', 'Diundang'],
                      ['inactive', 'Nonaktif'],
                    ] as Array<[UserStatusFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setUserFilter(key)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        userFilter === key
                          ? 'bg-white text-[#0f2444] shadow-xs'
                          : 'text-slate-600 hover:text-[#0f2444]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredCollaborators.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Tidak ada pengguna yang cocok dengan filter saat ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-blue-100 text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4 font-semibold">Pengguna</th>
                      <th className="py-2.5 pr-4 font-semibold">Role</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 pr-4 font-semibold">Persetujuan Admin</th>
                      <th className="py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-50">
                    {filteredCollaborators.map((c) => {
                      const statusInfo = formatStatusLabel(c.status);
                      const labelName = c.userName || c.invitedEmail || 'Kontributor';
                      return (
                        <tr key={c.id} className="hover:bg-[#f8fbff]/70 transition-colors">
                          <td className="py-3 pr-4 align-middle">
                            <p className="font-bold text-[#0f2444]">{labelName}</p>
                            <p className="text-slate-500">{c.userEmail || c.invitedEmail}</p>
                            {c.requestNote && (
                              <p className="text-[11px] text-slate-400 mt-0.5">{c.requestNote}</p>
                            )}
                          </td>
                          <td className="py-3 pr-4 align-middle">
                            {c.role === 'owner' ? (
                              <span className="font-extrabold text-[#143466]">Owner</span>
                            ) : canAdmin ? (
                              <select
                                aria-label={`Ubah role ${labelName}`}
                                disabled={busy}
                                value={c.role}
                                onChange={(e) => {
                                  const nextRole = e.target.value as TreeRole;
                                  handleCollabAction(
                                    c.id,
                                    { role: nextRole },
                                    `Role ${labelName} diperbarui menjadi ${ROLE_META[nextRole].label}.`,
                                  );
                                }}
                                className="h-8 rounded-lg border border-blue-100 bg-[#f8fbff] px-2 text-xs font-semibold text-[#0f2444]"
                              >
                                <option value="admin">Admin</option>
                                <option value="editor">Editor</option>
                                <option value="viewer">Viewer</option>
                              </select>
                            ) : (
                              <span className="font-semibold text-slate-700">
                                {ROLE_META[c.role].label}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 align-middle">
                            <span className={`font-semibold ${statusInfo.colorClass}`}>
                              {statusInfo.label}
                            </span>
                          </td>
                          <td className="py-3 pr-4 align-middle text-slate-500">
                            {c.role === 'owner' ? (
                              <span>Pemilik Pohon</span>
                            ) : c.reviewedBy ? (
                              <div>
                                <p className="text-slate-700 font-medium">{c.reviewedBy}</p>
                                {c.reviewNote && (
                                  <p className="text-[11px] text-slate-400 truncate max-w-[180px]">
                                    {c.reviewNote}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span>Belum ditinjau</span>
                            )}
                          </td>
                          <td className="py-3 text-right align-middle">
                            {c.role === 'owner' || !canAdmin ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {c.status === 'pending_approval' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleCollabAction(
                                          c.id,
                                          { action: 'approve', role: c.role },
                                          `Akses ${labelName} disetujui.`,
                                        )
                                      }
                                      className="rounded-lg bg-[#1d5fd1] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#164eb0] cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      Setujui
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleCollabAction(
                                          c.id,
                                          { action: 'reject' },
                                          `Permintaan ${labelName} ditolak.`,
                                        )
                                      }
                                      className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      Tolak
                                    </button>
                                  </>
                                )}
                                {c.status === 'invited' && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleCollabAction(
                                          c.id,
                                          { action: 'approve', role: c.role },
                                          `Akses ${labelName} diaktifkan.`,
                                        )
                                      }
                                      className="rounded-lg bg-[#edf4ff] px-2.5 py-1.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      Aktifkan
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleCollabAction(
                                          c.id,
                                          { action: 'revoke' },
                                          `Undangan ${labelName} dibatalkan.`,
                                        )
                                      }
                                      className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      Cabut
                                    </button>
                                  </>
                                )}
                                {c.status === 'active' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleCollabAction(
                                        c.id,
                                        { action: 'revoke' },
                                        `Akses ${labelName} telah dicabut.`,
                                      )
                                    }
                                    className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    Cabut Akses
                                  </button>
                                )}
                                {(c.status === 'revoked' || c.status === 'rejected') && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleCollabAction(
                                        c.id,
                                        { action: 'restore', role: c.role },
                                        `Akses ${labelName} berhasil dipulihkan.`,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#edf4ff] px-2.5 py-1.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Pulihkan</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MATRIKS ROLE & KEWENANGAN */}
      {accessTab === 'roles' && (
        <div className="space-y-6">
          <div className="rounded-3xl bg-white border border-blue-100 grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-blue-100/80">
            {(['owner', 'admin', 'editor', 'viewer'] as TreeRole[]).map((r) => (
              <div key={r} className="p-5 space-y-1.5">
                <h3 className="text-sm font-extrabold text-[#0f2444]">{ROLE_META[r].label}</h3>
                <p className="text-xs leading-relaxed text-slate-500">{ROLE_META[r].summary}</p>
              </div>
            ))}
          </div>

          <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">
                Matriks Hak Akses per Role
              </h2>
              <p className="text-xs text-slate-500">
                Panduan kewenangan setiap peran pada pohon keluarga dan alur persetujuan admin.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-blue-100 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold">Hak Akses / Fitur</th>
                    <th className="py-2.5 px-3 font-semibold">Owner</th>
                    <th className="py-2.5 px-3 font-semibold">Admin</th>
                    <th className="py-2.5 px-3 font-semibold">Editor</th>
                    <th className="py-2.5 pl-3 font-semibold">Viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-50">
                  {ROLE_MATRIX_ROWS.map((row) => (
                    <tr key={row.capability}>
                      <td className="py-3 pr-4 font-medium text-[#0f2444]">{row.capability}</td>
                      {([row.owner, row.admin, row.editor, row.viewer] as string[]).map(
                        (val, idx) => (
                          <td key={idx} className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={
                                val === 'Penuh'
                                  ? 'font-bold text-emerald-700'
                                  : val === 'Tidak'
                                    ? 'text-slate-400'
                                    : 'font-semibold text-[#1d5fd1]'
                              }
                            >
                              {val}
                            </span>
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PRIVASI & TAUTAN POHON */}
      {accessTab === 'privacy' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-6">
            {/* Banner Beranda Keluarga Settings Card */}
            <div className="rounded-3xl bg-white p-6 border border-blue-100 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0f2444]">
                    Banner Beranda Keluarga
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tampilkan pengumuman, ucapan hari raya, ulang tahun, atau info acara di beranda.
                  </p>
                </div>
              </div>

              <BannerSettingsForm
                treeName={tree.name}
                initialConfig={tree.bannerConfig}
                canEdit={canAdmin}
                onSave={async (bannerConfig) => {
                  await onUpdateTree({ bannerConfig });
                }}
              />
            </div>

            <form
              onSubmit={handleSaveTreeSettings}
              className="rounded-3xl bg-white p-6 border border-blue-100 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0f2444]">
                    Identitas & Privasi Pohon
                  </h2>
                  <p className="text-xs text-slate-500">
                    Atur nama pohon, deskripsi, dan tingkat visibilitas berbagi.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Pohon Keluarga
                </label>
                <input
                  disabled={!canAdmin}
                  value={treeName}
                  onChange={(e) => setTreeName(e.target.value)}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Deskripsi</label>
                <textarea
                  rows={3}
                  disabled={!canAdmin}
                  value={treeDesc}
                  onChange={(e) => setTreeDesc(e.target.value)}
                  className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Visibilitas Tautan Berbagi
                </label>
                <select
                  disabled={!canAdmin}
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as TreeVisibility)}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                >
                  <option value="private">Privat (Hanya Owner & Anggota Disetujui)</option>
                  <option value="members">Hanya Anggota Pohon</option>
                  <option value="public_limited">
                    Publik Terbatas (Tamu via Tautan — Data Hidup Dilindungi)
                  </option>
                </select>
              </div>

              {visibility === 'public_limited' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Masa Berlaku Tautan (Hari)
                  </label>
                  <input
                    disabled={!canAdmin}
                    type="number"
                    min={1}
                    max={365}
                    value={shareExpiryDays}
                    onChange={(e) => setShareExpiryDays(e.target.value)}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num tabular-nums"
                  />
                </div>
              )}

              {canAdmin && (
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-[#1d5fd1] py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  Simpan Pengaturan
                </button>
              )}
            </form>
          </div>

          <div className="lg:col-span-5 space-y-5">
            {/* Shareable Access Request Link */}
            <div className="rounded-3xl bg-white p-5 border border-blue-100 space-y-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0f2444]">
                  Tautan Pengajuan Akses Keluarga
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kirim tautan ini agar kerabat bisa masuk dengan akun Google dan mengajukan role.
                  Setiap permintaan akan masuk ke <strong>Antrean Approval Admin</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={joinRequestUrl}
                  className="h-9 flex-1 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-mono-num text-slate-600"
                />
                <button
                  type="button"
                  onClick={copyJoinRequestLink}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#163a72] px-3.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedJoinLink ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedJoinLink ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>

            {/* Public Limited Share Link */}
            {tree.visibility === 'public_limited' && shareUrl && (
              <div className="rounded-3xl bg-[#edf4ff] p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#143466]">
                  <LinkIcon className="h-4 w-4" />
                  <span>Tautan Berbagi Terbatas Aktif</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={shareUrl}
                    className="h-9 flex-1 rounded-xl border border-blue-200 bg-white px-3 text-xs font-mono-num text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={copyShareLink}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#163a72] px-3.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedLink ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedLink ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </div>
                {canAdmin && (
                  <button
                    type="button"
                    onClick={() => onUpdateTree({ revokeShareToken: true, visibility: 'private' })}
                    className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Cabut Tautan Berbagi
                  </button>
                )}
              </div>
            )}

            {/* Delete / Archive Tree (Owner only) */}
            {tree.role === 'owner' && (
              <div className="rounded-3xl bg-white p-5 border border-rose-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-extrabold text-rose-700">Hapus / Arsipkan Pohon Keluarga</p>
                  <p className="text-xs text-slate-500">
                    Hanya Owner yang dapat menghapus pohon ini dari daftar aktif.
                  </p>
                </div>
                {confirmArchiveTree ? (
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmArchiveTree(false);
                        await onArchiveTree();
                      }}
                      className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Ya, Hapus Pohon
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmArchiveTree(false)}
                      className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-600 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmArchiveTree(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Archive className="h-4 w-4" />
                    <span>Hapus Pohon</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
