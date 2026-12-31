import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  History,
  Link as LinkIcon,
  ShieldCheck,
  Upload,
  UserPlus,
} from 'lucide-react';
import type {
  AuditLogEntry,
  FamilyMember,
  FamilyRelationship,
  FamilyTreeSummary,
  TreeCollaborator,
  TreeRole,
  TreeVisibility,
} from '../types/domain.ts';
import {
  downloadTextFile,
  exportMembersToCsv,
  generateMemberCsvTemplate,
  parseMembersCsv,
  type ParsedCsvMemberRow,
} from '../utils/csv.ts';

interface AccessAndExportViewProps {
  mode: 'access' | 'data' | 'audit';
  tree: FamilyTreeSummary;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  collaborators: TreeCollaborator[];
  auditLogs: AuditLogEntry[];
  onUpdateTree: (payload: {
    name?: string;
    description?: string;
    visibility?: TreeVisibility;
    regenerateShareToken?: boolean;
    revokeShareToken?: boolean;
    shareExpiryDays?: number | null;
  }) => Promise<void>;
  onArchiveTree: () => Promise<void>;
  onInviteCollaborator: (email: string, role: TreeRole) => Promise<void>;
  onUpdateCollaborator: (
    collabId: number,
    payload: { role?: TreeRole; revoke?: boolean },
  ) => Promise<void>;
  onImportCsvRows: (rows: Array<Record<string, unknown>>) => Promise<void>;
}

export function AccessAndExportView({
  mode,
  tree,
  members,
  relationships,
  collaborators,
  auditLogs,
  onUpdateTree,
  onArchiveTree,
  onInviteCollaborator,
  onUpdateCollaborator,
  onImportCsvRows,
}: AccessAndExportViewProps) {
  const canAdmin = tree.role === 'owner' || tree.role === 'admin';
  const canEdit = tree.role !== 'viewer';

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TreeRole>('editor');
  const [treeName, setTreeName] = useState(tree.name);
  const [treeDesc, setTreeDesc] = useState(tree.description);
  const [visibility, setVisibility] = useState<TreeVisibility>(tree.visibility);
  const [shareExpiryDays, setShareExpiryDays] = useState('30');
  const [copiedLink, setCopiedLink] = useState(false);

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

  const copyShareLink = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSaveTreeSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    try {
      await onUpdateTree({
        name: treeName,
        description: treeDesc,
        visibility,
        shareExpiryDays: Number(shareExpiryDays) || null,
      });
      setFeedback('Pengaturan pohon & privasi berhasil disimpan.');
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
    try {
      await onInviteCollaborator(inviteEmail, inviteRole);
      setInviteEmail('');
      setFeedback(`Undangan akses untuk ${inviteEmail} telah disimpan.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal mengundang anggota.');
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
      <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">Log Audit Perubahan</h2>
              <p className="text-xs text-slate-500">
                Mencatat setiap penambahan, pembaruan, relasi, dan pengaturan penting.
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
                <span className="shrink-0 font-mono-num text-slate-400">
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
          {/* Export & Backup */}
          <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-4">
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
                className="inline-flex items-center gap-2 rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Ekspor Anggota CSV
              </button>
              <button
                type="button"
                onClick={handleBackupJson}
                className="inline-flex items-center gap-2 rounded-xl bg-[#edf4ff] px-4 py-2.5 text-xs font-bold text-[#143466] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Cadangkan JSON Lengkap
              </button>
            </div>
          </div>

          {/* CSV Template & Upload */}
          <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-4">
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
                className="inline-flex items-center gap-2 rounded-xl bg-[#edf4ff] px-4 py-2.5 text-xs font-bold text-[#143466] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Unduh Template CSV
              </button>

              {canEdit && (
                <label className="inline-flex items-center gap-2 rounded-xl bg-[#163a72] px-4 py-2.5 text-xs font-bold text-white cursor-pointer">
                  <Upload className="h-4 w-4" />
                  Pilih File CSV
                  <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
                </label>
              )}
            </div>
          </div>
        </div>

        {/* CSV Import Preview */}
        {parsedRows.length > 0 && (
          <div className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-4">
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
                className="rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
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
                      <td className="py-2 pr-3 font-mono-num">{row.rowNumber}</td>
                      <td className="py-2 pr-3 font-bold text-[#0f2444]">{row.fullName || '-'}</td>
                      <td className="py-2 pr-3 font-mono-num">{row.birthDate || '-'}</td>
                      <td className="py-2 pr-3">{row.branchName || '-'}</td>
                      <td className="py-2">
                        {row.errors.length > 0 ? (
                          <span className="font-semibold text-rose-600">{row.errors.join(' ')}</span>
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Tree Settings & Share Link */}
        <div className="lg:col-span-6 space-y-5">
          <form
            onSubmit={handleSaveTreeSettings}
            className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-4"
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
                  Peran Anda saat ini: <strong>{tree.role.toUpperCase()}</strong>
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
                <option value="private">Privat (Hanya Owner & Anggota Terundang)</option>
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
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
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

          {/* Share Link Box */}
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#163a72] px-3.5 text-xs font-bold text-white cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Tersalin' : 'Salin'}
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

          {tree.role === 'owner' && (
            <div className="rounded-3xl bg-white p-5 border border-rose-100 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-extrabold text-rose-700">Arsipkan Pohon Keluarga</p>
                <p className="text-xs text-slate-500">
                  Hanya Owner yang dapat mengarsipkan pohon ini dari daftar aktif.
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
                    className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Ya, Arsipkan
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmArchiveTree(false)}
                    className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmArchiveTree(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
                >
                  <Archive className="h-4 w-4" />
                  Arsipkan
                </button>
              )}
            </div>
          )}
        </div>

        {/* Collaborators & Roles */}
        <div className="lg:col-span-6 rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">
                Kolaborator & Hak Akses Pohon
              </h2>
              <p className="text-xs text-slate-500">
                Undang anggota keluarga via email Google untuk kolaborasi sesuai peran.
              </p>
            </div>
          </div>

          {canAdmin && (
            <form onSubmit={handleInvite} className="grid gap-2.5 sm:grid-cols-12">
              <input
                required
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Email keluarga (mis. budi@gmail.com)"
                className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs sm:col-span-6"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as TreeRole)}
                className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold sm:col-span-3"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-xl bg-[#163a72] text-xs font-bold text-white hover:bg-[#0e264c] cursor-pointer sm:col-span-3"
              >
                Undang
              </button>
            </form>
          )}

          <div className="divide-y divide-blue-50">
            {collaborators.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div>
                  <p className="text-sm font-bold text-[#0f2444]">
                    {c.userName || c.invitedEmail || 'Kontributor'}
                  </p>
                  <p className="text-slate-500">
                    {c.userEmail || c.invitedEmail} · Status: {c.status}
                  </p>
                </div>

                {c.role === 'owner' ? (
                  <span className="font-extrabold text-[#163a72]">OWNER</span>
                ) : canAdmin ? (
                  <div className="flex items-center gap-2">
                    <select
                      value={c.role}
                      onChange={(e) =>
                        onUpdateCollaborator(c.id, { role: e.target.value as TreeRole })
                      }
                      className="h-8 rounded-lg border border-blue-100 bg-[#f8fbff] px-2 text-xs font-semibold"
                    >
                      <option value="admin">Admin</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    {c.status !== 'revoked' && (
                      <button
                        type="button"
                        onClick={() => onUpdateCollaborator(c.id, { revoke: true })}
                        className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100 cursor-pointer"
                      >
                        Cabut
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="font-bold uppercase text-slate-600">{c.role}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
