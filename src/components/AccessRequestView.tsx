import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Send, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { AccessRequest, UserProfile } from '../types/domain.ts';

interface AccessRequestViewProps {
  user: UserProfile;
  targetOwnerUid: string;
  familyTreeId: number;
  treeName: string;
  onBackToApp: () => void;
}

const ROLE_LABELS: Record<'admin' | 'editor' | 'viewer', string> = {
  admin: 'Admin (Kelola data & persetujuan pengguna)',
  editor: 'Editor (Tambah & edit anggota, relasi, galeri)',
  viewer: 'Viewer (Lihat silsilah & galeri saja)',
};

export function AccessRequestView({
  user,
  targetOwnerUid,
  familyTreeId,
  treeName,
  onBackToApp,
}: AccessRequestViewProps) {
  const [requestedRole, setRequestedRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [requestNote, setRequestNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [myRequests, setMyRequests] = useState<AccessRequest[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadMine = async () => {
    setLoadingList(true);
    try {
      const list = await api.listMyAccessRequests();
      setMyRequests(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat status pengajuan.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadMine();
  }, []);

  const existingForThisTree = myRequests.find(
    (r) => r.targetOwnerUid === targetOwnerUid && r.familyTreeId === familyTreeId,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await api.submitAccessRequest({
        targetOwnerUid,
        familyTreeId,
        treeName,
        requestedRole,
        requestNote,
      });
      setSuccess(
        'Permintaan akses Anda berhasil dikirim dan menunggu persetujuan Admin pohon keluarga.',
      );
      setRequestNote('');
      await loadMine();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim pengajuan akses.');
    } finally {
      setSubmitting(false);
    }
  };

  const isOwnTree = targetOwnerUid === user.uid;

  return (
    <div className="min-h-screen bg-[#f4f8ff] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-xl space-y-6">
        <button
          type="button"
          onClick={onBackToApp}
          className="inline-flex items-center gap-2 text-xs font-bold text-[#143466] hover:underline cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Beranda AkarKeluarga</span>
        </button>

        <div className="rounded-3xl bg-white p-6 sm:p-7 border border-blue-100 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#dce9ff] text-[#1d5fd1]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-[#0f2444]">
                Pengajuan Akses Pohon Keluarga
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Pohon tujuan: <strong className="text-[#0f2444]">{treeName}</strong> · Masuk sebagai{' '}
                {user.name} ({user.email})
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-800">
              {success}
            </div>
          )}

          {isOwnTree ? (
            <div className="rounded-2xl bg-[#f4f8ff] p-4 text-xs text-slate-600 space-y-2">
              <p className="font-bold text-[#0f2444]">
                Anda adalah Owner dari pohon keluarga ini.
              </p>
              <p>
                Bagikan tautan ini kepada anggota keluarga lain agar mereka dapat mengajukan akses
                menggunakan akun Google mereka sendiri.
              </p>
            </div>
          ) : existingForThisTree && existingForThisTree.status === 'approved' ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 space-y-3">
              <p className="font-bold inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Pengajuan Akses Anda Sudah Disetujui!</span>
              </p>
              <p>
                Peran Anda pada pohon ini:{' '}
                <strong className="uppercase">
                  {existingForThisTree.approvedRole ?? existingForThisTree.requestedRole}
                </strong>
                . Seluruh data anggota keluarga yang tersimpan sekarang dapat diakses.
              </p>
              <button
                type="button"
                onClick={onBackToApp}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1d5fd1] px-4 py-2 text-xs font-bold text-white hover:bg-[#164eb0] cursor-pointer"
              >
                <span>Buka Pohon Keluarga Sekarang</span>
              </button>
            </div>
          ) : existingForThisTree && existingForThisTree.status === 'pending_approval' ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1">
              <p className="font-bold inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                <span>Pengajuan Anda Sedang Menunggu Approval Admin</span>
              </p>
              <p>
                Role yang diajukan: <strong>{existingForThisTree.requestedRole}</strong> · Dikirim{' '}
                <span className="font-mono-num tabular-nums">
                  {new Date(existingForThisTree.createdAt).toLocaleString('id-ID')}
                </span>
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Pilih Role yang Diajukan
                </label>
                <select
                  value={requestedRole}
                  onChange={(e) =>
                    setRequestedRole(e.target.value as 'admin' | 'editor' | 'viewer')
                  }
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
                >
                  {(Object.keys(ROLE_LABELS) as Array<'admin' | 'editor' | 'viewer'>).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Catatan / Hubungan Keluarga (Opsional)
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="Contoh: Cucu dari Eyang Bambang cabang Bandung, ingin membantu melengkapi silsilah dan foto."
                  className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d5fd1] py-2.5 text-sm font-bold text-white hover:bg-[#164eb0] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan ke Admin'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Status Pengajuan Saya */}
        <div className="rounded-3xl bg-white p-6 border border-blue-100 space-y-3">
          <h2 className="text-sm font-extrabold text-[#0f2444]">Status Pengajuan Akses Saya</h2>
          {loadingList ? (
            <p className="text-xs text-slate-500">Memuat riwayat pengajuan...</p>
          ) : myRequests.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada pengajuan akses yang dikirim.</p>
          ) : (
            <div className="divide-y divide-blue-50">
              {myRequests.map((req) => (
                <div
                  key={req.id}
                  className="py-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between text-xs"
                >
                  <div>
                    <p className="font-bold text-[#0f2444]">{req.treeName}</p>
                    <p className="text-slate-500">
                      Role diminta: {req.requestedRole}
                      {req.approvedRole ? ` · Disetujui sebagai: ${req.approvedRole}` : ''}
                      {req.reviewNote ? ` · “${req.reviewNote}”` : ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 font-bold shrink-0 ${
                      req.status === 'approved'
                        ? 'text-emerald-700'
                        : req.status === 'rejected'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {req.status === 'approved' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : req.status === 'rejected' ? (
                      <XCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {req.status === 'approved'
                        ? 'Disetujui'
                        : req.status === 'rejected'
                          ? 'Ditolak'
                          : 'Menunggu Approval'}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
