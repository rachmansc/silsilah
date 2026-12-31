import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Download,
  Dices,
  Plus,
  Printer,
  RotateCcw,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import type {
  ArisanGroupDetail,
  ArisanGroupSummary,
  FamilyMember,
  FamilyTreeSummary,
} from '../types/domain.ts';
import { downloadTextFile, exportArisanReportCsv } from '../utils/csv.ts';
import { LayoutGroup, motion } from 'motion/react';
import { formatRupiah } from '../utils/kinship.ts';
import { processUploadedImage } from '../utils/imageUpload.ts';
import { SPRING_SNAPPY } from './motion/MotionPrimitives.tsx';

interface ArisanModuleProps {
  groups: ArisanGroupSummary[];
  selectedGroupId: number | null;
  onSelectGroup: (groupId: number | null) => void;
  trees: FamilyTreeSummary[];
  activeTreeMembers: FamilyMember[];
  onRefreshBootstrap: () => Promise<void>;
}

type ArisanSubTab = 'participants' | 'payments' | 'draw' | 'cash' | 'reports';

export function ArisanModule({
  groups,
  selectedGroupId,
  onSelectGroup,
  trees,
  activeTreeMembers,
  onRefreshBootstrap,
}: ArisanModuleProps) {
  const [detail, setDetail] = useState<ArisanGroupDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<ArisanSubTab>('payments');

  // Create Group Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [groupForm, setGroupForm] = useState({
    name: '',
    description: '',
    familyTreeId: '',
    contributionAmount: '200000',
    frequency: 'monthly',
    dueDay: '10',
    penaltyEnabled: false,
    penaltyAmount: '10000',
    drawMethod: 'lottery',
    rules: '',
  });

  // Add Participant Form
  const [memberForm, setMemberForm] = useState({
    displayName: '',
    familyMemberId: '',
    role: 'anggota',
    contactNote: '',
  });

  // Add Period Form
  const [periodForm, setPeriodForm] = useState({
    title: '',
    dueDate: new Date().toISOString().slice(0, 10),
    meetingDate: new Date().toISOString().slice(0, 10),
  });

  // Payment Form
  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);
  const [payForm, setPayForm] = useState({
    arisanMemberId: '',
    amount: '',
    penaltyPaid: '0',
    paidAt: new Date().toISOString().slice(0, 10),
    method: 'transfer' as 'transfer' | 'tunai' | 'ewallet',
    notes: '',
    proofUrl: '',
  });

  // Reversal Modal
  const [reversingPaymentId, setReversingPaymentId] = useState<number | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  // Draw / Winner Form
  const [drawForm, setDrawForm] = useState({
    method: 'lottery' as 'lottery' | 'sequence' | 'consensus' | 'manual',
    winnerMemberId: '',
    payoutAmount: '',
    confirmDuplicateWinner: false,
    recordCashPayout: true,
    drawNotes: '',
  });

  // Cash Transaction Form
  const [txForm, setTxForm] = useState({
    type: 'expense' as 'income' | 'expense' | 'adjustment',
    adjustmentDirection: 'add' as 'add' | 'subtract',
    category: '',
    amount: '',
    transactionDate: new Date().toISOString().slice(0, 10),
    description: '',
  });

  const [busy, setBusy] = useState(false);
  const [confirmArchiveGroup, setConfirmArchiveGroup] = useState(false);

  const loadDetail = async (groupId: number) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const res = await api.getArisanDetail(groupId);
      setDetail(res);
      setSelectedPeriodId((prev) => {
        if (prev && res.periods.some((p) => p.id === prev)) return prev;
        return res.periods[0]?.id ?? null;
      });
      setPayForm((prev) => ({
        ...prev,
        amount: String(res.group.contributionAmount),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data kelompok arisan.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedGroupId) {
      loadDetail(selectedGroupId);
    } else {
      setDetail(null);
    }
  }, [selectedGroupId]);

  const canManage = detail ? detail.group.myRole !== 'anggota' : false;
  const activePeriod = useMemo(
    () => detail?.periods.find((p) => p.id === selectedPeriodId) ?? detail?.periods[0] ?? null,
    [detail, selectedPeriodId],
  );

  const cashSummary = useMemo(() => {
    if (!detail) return { income: 0, expense: 0, balance: 0 };
    let income = 0;
    let expense = 0;
    let balance = 0;
    for (const tx of detail.transactions) {
      balance += tx.signedDelta;
      if (tx.signedDelta > 0) income += tx.signedDelta;
      else expense += Math.abs(tx.signedDelta);
    }
    return { income, expense, balance };
  }, [detail]);

  const participantPaymentStatus = useMemo(() => {
    if (!detail || !activePeriod) return [];
    const today = new Date().toISOString().slice(0, 10);
    return detail.members
      .filter((m) => m.status === 'active')
      .map((member) => {
        const activePays = detail.payments.filter(
          (p) => !p.isReversed && p.periodId === activePeriod.id && p.arisanMemberId === member.id,
        );
        const totalPaid = activePays.reduce((s, p) => s + p.amount, 0);
        const hasOverpay = activePays.some((p) => p.isOverpayment);
        const isLate = activePays.some((p) => p.status === 'late') || (totalPaid < activePeriod.contributionAmount && today > activePeriod.dueDate);
        let label: 'Lunas' | 'Sebagian' | 'Terlambat' | 'Belum Bayar' = 'Belum Bayar';
        if (totalPaid >= activePeriod.contributionAmount) {
          label = activePays.some((p) => p.status === 'late') ? 'Terlambat' : 'Lunas';
        } else if (totalPaid > 0) {
          label = 'Sebagian';
        } else if (isLate) {
          label = 'Terlambat';
        }
        return {
          member,
          totalPaid,
          remaining: Math.max(0, activePeriod.contributionAmount - totalPaid),
          label,
          hasOverpay,
          payments: activePays,
        };
      });
  }, [activePeriod, detail]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.createArisanGroup({
        ...groupForm,
        familyTreeId: groupForm.familyTreeId ? Number(groupForm.familyTreeId) : null,
        contributionAmount: Number(groupForm.contributionAmount),
        dueDay: Number(groupForm.dueDay),
        penaltyAmount: Number(groupForm.penaltyAmount),
      });
      setCreateOpen(false);
      setGroupForm({
        name: '',
        description: '',
        familyTreeId: '',
        contributionAmount: '200000',
        frequency: 'monthly',
        dueDay: '10',
        penaltyEnabled: false,
        penaltyAmount: '10000',
        drawMethod: 'lottery',
        rules: '',
      });
      await onRefreshBootstrap();
      onSelectGroup(res.group.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat kelompok arisan.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await api.addArisanMember(detail.group.id, {
        displayName: memberForm.displayName,
        familyMemberId: memberForm.familyMemberId ? Number(memberForm.familyMemberId) : null,
        role: memberForm.role,
        contactNote: memberForm.contactNote,
      });
      setMemberForm({ displayName: '', familyMemberId: '', role: 'anggota', contactNote: '' });
      setNotice('Peserta arisan berhasil ditambahkan.');
      await loadDetail(detail.group.id);
      await onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah peserta.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await api.createArisanPeriod(detail.group.id, {
        title: periodForm.title,
        dueDate: periodForm.dueDate,
        meetingDate: periodForm.meetingDate,
        contributionAmount: detail.group.contributionAmount,
      });
      setPeriodForm({
        title: '',
        dueDate: new Date().toISOString().slice(0, 10),
        meetingDate: new Date().toISOString().slice(0, 10),
      });
      setNotice('Periode baru berhasil dibuka.');
      await loadDetail(detail.group.id);
      await onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat periode.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !activePeriod) return;
    setBusy(true);
    setError(null);
    try {
      await api.recordArisanPayment(detail.group.id, {
        periodId: activePeriod.id,
        arisanMemberId: Number(payForm.arisanMemberId),
        amount: Number(payForm.amount),
        penaltyPaid: Number(payForm.penaltyPaid || 0),
        paidAt: payForm.paidAt,
        method: payForm.method,
        proofUrl: payForm.proofUrl,
        notes: payForm.notes,
      });
      setPayForm((p) => ({
        ...p,
        arisanMemberId: '',
        penaltyPaid: '0',
        notes: '',
        proofUrl: '',
      }));
      setNotice('Pembayaran iuran tercatat dan otomatis masuk ke Buku Kas.');
      await loadDetail(detail.group.id);
      await onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pembayaran.');
    } finally {
      setBusy(false);
    }
  };

  const handleReversePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !reversingPaymentId) return;
    setBusy(true);
    setError(null);
    try {
      await api.reverseArisanPayment(detail.group.id, reversingPaymentId, reversalReason);
      setReversingPaymentId(null);
      setReversalReason('');
      setNotice('Pembayaran dikoreksi/dibatalkan dengan catatan audit & penyesuaian kas.');
      await loadDetail(detail.group.id);
      await onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan pembayaran.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignWinner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !activePeriod) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.assignArisanWinner(detail.group.id, activePeriod.id, {
        method: drawForm.method,
        winnerMemberId: drawForm.winnerMemberId ? Number(drawForm.winnerMemberId) : undefined,
        payoutAmount: drawForm.payoutAmount ? Number(drawForm.payoutAmount) : undefined,
        confirmDuplicateWinner: drawForm.confirmDuplicateWinner,
        recordCashPayout: drawForm.recordCashPayout,
        drawNotes: drawForm.drawNotes,
      });
      setNotice(`Penerima ${activePeriod.title} ditetapkan: ${res.winner.displayName}`);
      setDrawForm((prev) => ({ ...prev, confirmDuplicateWinner: false, drawNotes: '' }));
      await loadDetail(detail.group.id);
      await onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menetapkan penerima arisan.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCashTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await api.createCashTransaction(detail.group.id, {
        type: txForm.type,
        adjustmentDirection: txForm.adjustmentDirection,
        category: txForm.category,
        amount: Number(txForm.amount),
        transactionDate: txForm.transactionDate,
        description: txForm.description,
      });
      setTxForm({
        type: 'expense',
        adjustmentDirection: 'add',
        category: '',
        amount: '',
        transactionDate: new Date().toISOString().slice(0, 10),
        description: '',
      });
      setNotice('Transaksi kas tercatat dan saldo diperbarui otomatis.');
      await loadDetail(detail.group.id);
      await onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat transaksi kas.');
    } finally {
      setBusy(false);
    }
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const optimizedUrl = await processUploadedImage(file, {
        maxDimension: 1400,
        label: 'Bukti pembayaran',
      });
      setPayForm((p) => ({ ...p, proofUrl: optimizedUrl }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Bukti pembayaran harus berupa gambar (maks. 3 MB).',
      );
    } finally {
      e.target.value = '';
    }
  };

  // List View when no group is selected
  if (!selectedGroupId || !detail) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 rounded-3xl bg-white p-5 border border-blue-100 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-[#0f2444]">Arisan Keluarga</h2>
            <p className="text-xs text-slate-500">
              Kelola kelompok arisan, iuran per periode, undian transparan, dan buku kas keluarga.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#1d5fd1] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#174eb0] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Buat Kelompok Arisan
          </button>
        </div>

        {loadingDetail && (
          <div className="rounded-2xl bg-white p-6 text-sm text-slate-500 border border-blue-100">
            Memuat detail kelompok arisan...
          </div>
        )}

        {groups.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center border border-blue-100 space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#dce9ff] text-[#1d5fd1]">
              <Wallet className="h-7 w-7" />
            </div>
            <h3 className="text-base font-extrabold text-[#0f2444]">Belum Ada Kelompok Arisan</h3>
            <p className="mx-auto max-w-md text-xs text-slate-600">
              Buat kelompok arisan yang terhubung dengan pohon keluarga Anda untuk mencatat iuran,
              jadwal giliran, dan buku kas secara transparan.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGroup(g.id)}
                className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#0e274e] via-[#174280] to-[#2667c9] p-5 text-left text-white shadow-md hover:brightness-105 transition-all cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-blue-200">
                      {g.familyTreeName ? `Terkait: ${g.familyTreeName}` : 'Arisan Mandiri'}
                    </p>
                    <h3 className="mt-0.5 text-lg font-extrabold">{g.name}</h3>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-emerald-300">
                    {g.status === 'archived' ? 'Arsip' : g.myRole.toUpperCase()}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-blue-200">Iuran / Periode</p>
                    <p className="font-mono-num font-bold text-white">
                      {formatRupiah(g.contributionAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-blue-200">Saldo Kas</p>
                    <p className="font-mono-num font-bold text-emerald-300">
                      {formatRupiah(g.cashBalance)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-emerald-400"
                      style={{ width: `${Math.max(g.paidRate, 8)}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-xs font-bold">
                    {g.participantCount} Peserta · {g.paidRate}% Lunas
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Create Arisan Modal */}
        {createOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-xs"
            onClick={() => setCreateOpen(false)}
          >
            <form
              onSubmit={handleCreateGroup}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-blue-100 pb-3">
                <h3 className="text-lg font-extrabold text-[#0f2444]">Buat Kelompok Arisan Baru</h3>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{error}</div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Kelompok Arisan *
                </label>
                <input
                  required
                  value={groupForm.name}
                  onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                  placeholder="Contoh: Arisan Trah Santoso"
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Hubungkan ke Pohon Keluarga
                  </label>
                  <select
                    value={groupForm.familyTreeId}
                    onChange={(e) => setGroupForm({ ...groupForm, familyTreeId: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="">Berdiri sendiri (Opsional)</option>
                    {trees.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nominal Iuran (IDR) *
                  </label>
                  <input
                    required
                    type="number"
                    min={1000}
                    step={1000}
                    value={groupForm.contributionAmount}
                    onChange={(e) =>
                      setGroupForm({ ...groupForm, contributionAmount: e.target.value })
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Frekuensi
                  </label>
                  <select
                    value={groupForm.frequency}
                    onChange={(e) => setGroupForm({ ...groupForm, frequency: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="monthly">Bulanan</option>
                    <option value="biweekly">Dua Mingguan</option>
                    <option value="weekly">Mingguan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tanggal Jatuh Tempo (1–28)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={groupForm.dueDay}
                    onChange={(e) => setGroupForm({ ...groupForm, dueDay: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Metode Penentuan Penerima
                  </label>
                  <select
                    value={groupForm.drawMethod}
                    onChange={(e) => setGroupForm({ ...groupForm, drawMethod: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="lottery">Undian Digital Transparan</option>
                    <option value="sequence">Nomor Urut Peserta</option>
                    <option value="consensus">Kesepakatan Keluarga</option>
                    <option value="manual">Penetapan Manual Pengurus</option>
                  </select>
                </div>
                <div className="flex flex-col justify-center">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={groupForm.penaltyEnabled}
                      onChange={(e) =>
                        setGroupForm({ ...groupForm, penaltyEnabled: e.target.checked })
                      }
                    />
                    Aktifkan Denda Keterlambatan
                  </label>
                  {groupForm.penaltyEnabled && (
                    <input
                      type="number"
                      min={0}
                      value={groupForm.penaltyAmount}
                      onChange={(e) =>
                        setGroupForm({ ...groupForm, penaltyAmount: e.target.value })
                      }
                      placeholder="Nominal denda (IDR)"
                      className="mt-1.5 h-9 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-mono-num"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Aturan & Catatan Kelompok
                </label>
                <textarea
                  rows={3}
                  value={groupForm.rules}
                  onChange={(e) => setGroupForm({ ...groupForm, rules: e.target.value })}
                  className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
                  placeholder="Tuliskan kesepakatan jadwal, denda, atau lokasi kumpul..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[#1d5fd1] px-5 py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Buat Kelompok'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Group Detail Workspace
  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0e2549] via-[#173f7a] to-[#2667c9] p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectGroup(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Semua Kelompok Arisan
          </button>
          <span className="text-xs font-semibold text-emerald-300">
            Peran Anda: {detail.group.myRole.toUpperCase()} · Iuran{' '}
            <span className="font-mono-num">{formatRupiah(detail.group.contributionAmount)}</span>
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold sm:text-2xl">{detail.group.name}</h2>
            {detail.group.description && (
              <p className="mt-1 max-w-2xl text-xs text-blue-100/90">{detail.group.description}</p>
            )}
          </div>
          <div className="flex items-center gap-5 text-xs">
            <div>
              <p className="text-blue-200">Peserta Aktif</p>
              <p className="font-mono-num text-lg font-extrabold">{detail.group.participantCount}</p>
            </div>
            <div>
              <p className="text-blue-200">Saldo Buku Kas</p>
              <p className="font-mono-num text-lg font-extrabold text-emerald-300">
                {formatRupiah(cashSummary.balance)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Liquid Morphing Sub-navigation Tabs */}
      <LayoutGroup id="arisan-subtabs">
        <div className="no-print flex gap-1.5 overflow-x-auto rounded-2xl bg-white/90 backdrop-blur-md p-1.5 border border-blue-100 no-scrollbar">
          {(
            [
              ['payments', 'Pembayaran Iuran'],
              ['participants', 'Peserta & Periode'],
              ['draw', 'Undian & Penerima'],
              ['cash', 'Buku Kas'],
              ['reports', 'Laporan & Audit'],
            ] as const
          ).map(([key, label]) => {
            const active = subTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSubTab(key)}
                className={`relative z-10 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-white' : 'text-slate-600 hover:bg-[#edf4ff] hover:text-[#143466]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="arisan-subtab-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-[#123160] to-[#1b4b94] shadow-xs"
                  />
                )}
                {label}
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* TAB 1: PEMBAYARAN IURAN */}
      {subTab === 'payments' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-extrabold text-[#0f2444]">Status Iuran per Peserta</h3>
                <select
                  value={activePeriod?.id ?? ''}
                  onChange={(e) => setSelectedPeriodId(Number(e.target.value))}
                  className="h-9 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-bold text-[#143466]"
                >
                  {detail.periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (Tempo: {p.dueDate})
                    </option>
                  ))}
                </select>
              </div>

              <div className="divide-y divide-blue-50">
                {participantPaymentStatus.map((row) => (
                  <div
                    key={row.member.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#0f2444]">
                        #{row.member.sequenceNumber} · {row.member.displayName}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        Dibayar {formatRupiah(row.totalPaid)} /{' '}
                        {formatRupiah(activePeriod?.contributionAmount ?? 0)}
                        {row.hasOverpay ? ' · Kelebihan Bayar/Titipan' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-extrabold ${
                          row.label === 'Lunas'
                            ? 'text-emerald-600'
                            : row.label === 'Sebagian'
                              ? 'text-amber-600'
                              : row.label === 'Terlambat'
                                ? 'text-rose-600'
                                : 'text-slate-500'
                        }`}
                      >
                        {row.label}
                      </span>
                      {canManage && row.payments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setReversingPaymentId(row.payments[0].id)}
                          title="Koreksi / Batalkan pembayaran terakhir"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Koreksi
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Record Payment Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleRecordPayment}
              className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-3.5"
            >
              <h3 className="text-sm font-extrabold text-[#0f2444]">Catat Pembayaran Iuran</h3>
              {!canManage && (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  Hanya Ketua atau Bendahara yang dapat mencatat pembayaran.
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Peserta *</label>
                <select
                  required
                  disabled={!canManage}
                  value={payForm.arisanMemberId}
                  onChange={(e) => setPayForm({ ...payForm, arisanMemberId: e.target.value })}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                >
                  <option value="">Pilih peserta...</option>
                  {detail.members
                    .filter((m) => m.status === 'active')
                    .map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        #{m.sequenceNumber} — {m.displayName}
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nominal Iuran (IDR) *
                  </label>
                  <input
                    required
                    disabled={!canManage}
                    type="number"
                    min={1000}
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Denda (Jika ada)
                  </label>
                  <input
                    disabled={!canManage}
                    type="number"
                    min={0}
                    value={payForm.penaltyPaid}
                    onChange={(e) => setPayForm({ ...payForm, penaltyPaid: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tanggal Bayar
                  </label>
                  <input
                    disabled={!canManage}
                    type="date"
                    value={payForm.paidAt}
                    onChange={(e) => setPayForm({ ...payForm, paidAt: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Metode</label>
                  <select
                    disabled={!canManage}
                    value={payForm.method}
                    onChange={(e) =>
                      setPayForm({
                        ...payForm,
                        method: e.target.value as 'transfer' | 'tunai' | 'ewallet',
                      })
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="transfer">Transfer Bank</option>
                    <option value="tunai">Tunai</option>
                    <option value="ewallet">E-Wallet / QRIS</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Bukti Pembayaran (Opsional · Maks. 3 MB)
                </label>
                <input
                  disabled={!canManage}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleProofUpload}
                  className="block w-full text-xs text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Keterangan</label>
                <input
                  disabled={!canManage}
                  value={payForm.notes}
                  onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                  placeholder="Contoh: Transfer BCA an. Hendra"
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={!canManage || busy || !activePeriod}
                className="w-full rounded-xl bg-[#1d5fd1] py-3 text-sm font-bold text-white hover:bg-[#174eb0] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Menyimpan...' : 'Verifikasi & Catat Iuran'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: PESERTA & PERIODE */}
      {subTab === 'participants' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#1d5fd1]" />
              <h3 className="text-sm font-extrabold text-[#0f2444]">
                Peserta Arisan ({detail.members.length})
              </h3>
            </div>

            {canManage && (
              <form onSubmit={handleAddMember} className="space-y-3 rounded-2xl bg-[#f5f9ff] p-4">
                <p className="text-xs font-bold text-[#143466]">Tambah Peserta Baru</p>
                {activeTreeMembers.length > 0 && (
                  <select
                    value={memberForm.familyMemberId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const found = activeTreeMembers.find((m) => String(m.id) === id);
                      setMemberForm({
                        ...memberForm,
                        familyMemberId: id,
                        displayName: found ? found.fullName : memberForm.displayName,
                      });
                    }}
                    className="h-9 w-full rounded-xl border border-blue-100 bg-white px-3 text-xs"
                  >
                    <option value="">Ambil dari profil pohon keluarga (Opsional)</option>
                    {activeTreeMembers
                      .filter((m) => !m.archivedAt)
                      .map((m) => (
                        <option key={m.id} value={String(m.id)}>
                          {m.fullName}
                        </option>
                      ))}
                  </select>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    required
                    value={memberForm.displayName}
                    onChange={(e) => setMemberForm({ ...memberForm, displayName: e.target.value })}
                    placeholder="Nama peserta *"
                    className="h-9 rounded-xl border border-blue-100 bg-white px-3 text-xs"
                  />
                  <select
                    value={memberForm.role}
                    onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                    className="h-9 rounded-xl border border-blue-100 bg-white px-3 text-xs"
                  >
                    <option value="anggota">Anggota</option>
                    <option value="bendahara">Bendahara</option>
                    <option value="ketua">Ketua / Pengelola</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[#163a72] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  + Tambahkan Peserta
                </button>
              </form>
            )}

            <div className="divide-y divide-blue-50">
              {detail.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-bold text-[#0f2444]">
                      #{m.sequenceNumber} · {m.displayName}
                    </p>
                    <p className="text-xs text-slate-500 capitalize">
                      Peran: {m.role} · Status: {m.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#1d5fd1]" />
              <h3 className="text-sm font-extrabold text-[#0f2444]">
                Jadwal & Periode ({detail.periods.length})
              </h3>
            </div>

            {canManage && (
              <form onSubmit={handleCreatePeriod} className="space-y-3 rounded-2xl bg-[#f5f9ff] p-4">
                <p className="text-xs font-bold text-[#143466]">Buka Periode Arisan Baru</p>
                <input
                  required
                  value={periodForm.title}
                  onChange={(e) => setPeriodForm({ ...periodForm, title: e.target.value })}
                  placeholder="Contoh: Periode 3 — Januari 2027"
                  className="h-9 w-full rounded-xl border border-blue-100 bg-white px-3 text-xs"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-500">Jatuh Tempo</label>
                    <input
                      required
                      type="date"
                      value={periodForm.dueDate}
                      onChange={(e) => setPeriodForm({ ...periodForm, dueDate: e.target.value })}
                      className="h-9 w-full rounded-xl border border-blue-100 bg-white px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500">Tanggal Pertemuan</label>
                    <input
                      type="date"
                      value={periodForm.meetingDate}
                      onChange={(e) =>
                        setPeriodForm({ ...periodForm, meetingDate: e.target.value })
                      }
                      className="h-9 w-full rounded-xl border border-blue-100 bg-white px-3 text-xs"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[#163a72] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  + Buka Periode
                </button>
              </form>
            )}

            <div className="divide-y divide-blue-50">
              {detail.periods.map((p) => {
                const winner = detail.members.find((m) => m.id === p.winnerMemberId);
                return (
                  <div key={p.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-[#0f2444]">{p.title}</p>
                      <span
                        className={`font-bold ${
                          p.status === 'closed' ? 'text-emerald-600' : 'text-[#1d5fd1]'
                        }`}
                      >
                        {p.status === 'closed' ? 'Selesai' : 'Berjalan'}
                      </span>
                    </div>
                    <p className="text-slate-500 font-mono-num">
                      Tempo: {p.dueDate} · Pertemuan: {p.meetingDate || '-'} · Iuran{' '}
                      {formatRupiah(p.contributionAmount)}
                    </p>
                    {winner && (
                      <p className="font-semibold text-emerald-700">
                        Penerima: {winner.displayName} ({formatRupiah(p.payoutAmount)})
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: UNDIAN & PENERIMA */}
      {subTab === 'draw' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <form
              onSubmit={handleAssignWinner}
              className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
                  <Dices className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#0f2444]">
                    Penetapan / Undian Penerima
                  </h3>
                  <p className="text-xs text-slate-500">
                    Hasil, metode, waktu, dan pelaksana tercatat otomatis.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Periode</label>
                <select
                  value={activePeriod?.id ?? ''}
                  onChange={(e) => setSelectedPeriodId(Number(e.target.value))}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                >
                  {detail.periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Metode Penentuan
                </label>
                <select
                  disabled={!canManage}
                  value={drawForm.method}
                  onChange={(e) =>
                    setDrawForm({
                      ...drawForm,
                      method: e.target.value as 'lottery' | 'sequence' | 'consensus' | 'manual',
                    })
                  }
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                >
                  <option value="lottery">Undian Acak Digital (Peserta Belum Menang)</option>
                  <option value="sequence">Nomor Urut Berikutnya</option>
                  <option value="consensus">Kesepakatan Keluarga</option>
                  <option value="manual">Penetapan Manual</option>
                </select>
              </div>

              {(drawForm.method === 'consensus' || drawForm.method === 'manual') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Pilih Penerima
                  </label>
                  <select
                    required
                    disabled={!canManage}
                    value={drawForm.winnerMemberId}
                    onChange={(e) => setDrawForm({ ...drawForm, winnerMemberId: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="">Pilih peserta...</option>
                    {detail.members
                      .filter((m) => m.status === 'active')
                      .map((m) => (
                        <option key={m.id} value={String(m.id)}>
                          #{m.sequenceNumber} — {m.displayName}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nominal Diterima (Kosongkan untuk otomatis total iuran)
                </label>
                <input
                  disabled={!canManage}
                  type="number"
                  min={0}
                  value={drawForm.payoutAmount}
                  onChange={(e) => setDrawForm({ ...drawForm, payoutAmount: e.target.value })}
                  placeholder={String(
                    (activePeriod?.contributionAmount ?? 0) * detail.group.participantCount,
                  )}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Catatan Proses / Saksi
                </label>
                <input
                  disabled={!canManage}
                  value={drawForm.drawNotes}
                  onChange={(e) => setDrawForm({ ...drawForm, drawNotes: e.target.value })}
                  placeholder="Contoh: Disaksikan seluruh peserta kumpul keluarga"
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={drawForm.recordCashPayout}
                  onChange={(e) => setDrawForm({ ...drawForm, recordCashPayout: e.target.checked })}
                />
                Catat otomatis sebagai pengeluaran penyaluran di Buku Kas
              </label>

              <label className="flex items-center gap-2 text-xs text-amber-700">
                <input
                  type="checkbox"
                  checked={drawForm.confirmDuplicateWinner}
                  onChange={(e) =>
                    setDrawForm({ ...drawForm, confirmDuplicateWinner: e.target.checked })
                  }
                />
                Konfirmasi jika mengizinkan penerima berulang sesuai aturan kelompok
              </label>

              <button
                type="submit"
                disabled={!canManage || busy || !activePeriod}
                className="w-full rounded-xl bg-[#1d5fd1] py-3 text-sm font-bold text-white hover:bg-[#174eb0] disabled:opacity-50 cursor-pointer"
              >
                {drawForm.method === 'lottery'
                  ? 'Jalankan Undian Sekarang'
                  : 'Tetapkan Penerima Periode'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-4">
            <h3 className="text-sm font-extrabold text-[#0f2444]">Riwayat Penerima Arisan</h3>
            <div className="divide-y divide-blue-50">
              {detail.periods
                .filter((p) => p.winnerMemberId !== null)
                .map((p) => {
                  const winner = detail.members.find((m) => m.id === p.winnerMemberId);
                  return (
                    <div key={p.id} className="flex items-start justify-between gap-3 py-3.5 text-xs">
                      <div className="space-y-0.5">
                        <p className="text-sm font-extrabold text-[#0f2444]">
                          {winner?.displayName ?? 'Peserta'}
                        </p>
                        <p className="text-slate-500">
                          {p.title} · Metode: {p.drawMethodUsed} · Oleh {p.drawExecutedBy}
                        </p>
                        {p.drawNotes && <p className="text-slate-500">Catatan: {p.drawNotes}</p>}
                      </div>
                      <span className="font-mono-num text-sm font-extrabold text-emerald-600">
                        {formatRupiah(p.payoutAmount)}
                      </span>
                    </div>
                  );
                })}
              {detail.periods.every((p) => p.winnerMemberId === null) && (
                <p className="py-6 text-center text-xs text-slate-500">
                  Belum ada penerima arisan yang ditetapkan.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BUKU KAS */}
      {subTab === 'cash' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-white p-4 border border-blue-100">
              <p className="text-xs text-slate-500">Total Pemasukan</p>
              <p className="mt-1 font-mono-num text-xl font-extrabold text-emerald-600">
                {formatRupiah(cashSummary.income)}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 border border-blue-100">
              <p className="text-xs text-slate-500">Total Pengeluaran</p>
              <p className="mt-1 font-mono-num text-xl font-extrabold text-rose-600">
                {formatRupiah(cashSummary.expense)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#0f274a] p-4 text-white">
              <p className="text-xs text-blue-200">Saldo Kas Terhitung</p>
              <p className="mt-1 font-mono-num text-xl font-extrabold text-emerald-300">
                {formatRupiah(cashSummary.balance)}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <form
                onSubmit={handleCreateCashTx}
                className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-3.5"
              >
                <h3 className="text-sm font-extrabold text-[#0f2444]">Catat Transaksi Kas</h3>
                <p className="text-xs text-slate-500">
                  Saldo selalu dihitung otomatis dari transaksi. Penyesuaian manual wajib menyertakan
                  alasan yang diaudit.
                </p>

                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#edf4ff] p-1">
                  {(
                    [
                      ['income', 'Masuk'],
                      ['expense', 'Keluar'],
                      ['adjustment', 'Penyesuaian'],
                    ] as const
                  ).map(([t, label]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTxForm({ ...txForm, type: t })}
                      className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                        txForm.type === t ? 'bg-white text-[#143466] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {txForm.type === 'adjustment' && (
                  <select
                    value={txForm.adjustmentDirection}
                    onChange={(e) =>
                      setTxForm({
                        ...txForm,
                        adjustmentDirection: e.target.value as 'add' | 'subtract',
                      })
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold"
                  >
                    <option value="add">Penambahan Saldo (+)</option>
                    <option value="subtract">Pengurangan Saldo (-)</option>
                  </select>
                )}

                <input
                  required
                  disabled={!canManage}
                  value={txForm.category}
                  onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                  placeholder="Kategori (mis. Konsumsi, Kas Sosial, Koreksi) *"
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                />

                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    disabled={!canManage}
                    type="number"
                    min={1000}
                    value={txForm.amount}
                    onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                    placeholder="Nominal (IDR) *"
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                  />
                  <input
                    required
                    disabled={!canManage}
                    type="date"
                    value={txForm.transactionDate}
                    onChange={(e) => setTxForm({ ...txForm, transactionDate: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                  />
                </div>

                <textarea
                  required
                  rows={2}
                  disabled={!canManage}
                  value={txForm.description}
                  onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                  placeholder="Keterangan / alasan transaksi *"
                  className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
                />

                <button
                  type="submit"
                  disabled={!canManage || busy}
                  className="w-full rounded-xl bg-[#163a72] py-2.5 text-sm font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  Simpan ke Buku Kas
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-3">
              <h3 className="text-sm font-extrabold text-[#0f2444]">Riwayat Buku Kas</h3>
              <div className="divide-y divide-blue-50">
                {detail.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-start justify-between gap-3 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0f2444]">{tx.category}</p>
                      <p className="text-slate-600">{tx.description}</p>
                      <p className="text-slate-400">
                        {tx.transactionDate} · Dicatat oleh {tx.recordedBy}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono-num text-sm font-extrabold ${
                        tx.signedDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {tx.signedDelta >= 0 ? '+' : ''}
                      {formatRupiah(tx.signedDelta)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: LAPORAN & AUDIT */}
      {subTab === 'reports' && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-[#0f2444]">
                Ekspor Laporan & Pengaturan Kelompok
              </h3>
              <p className="text-xs text-slate-500">
                AkarKeluarga berfungsi sebagai alat pencatatan & administrasi arisan, bukan lembaga
                keuangan atau penjamin pembayaran.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const csv = exportArisanReportCsv(
                    detail.group.name,
                    detail.members,
                    detail.periods,
                    detail.payments,
                    detail.transactions,
                  );
                  downloadTextFile(
                    `laporan-arisan-${detail.group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
                    csv,
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Ekspor CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#edf4ff] px-4 py-2.5 text-xs font-bold text-[#143466] cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Cetak / PDF
              </button>
              {canManage && detail.group.status === 'active' && (
                confirmArchiveGroup ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.archiveArisanGroup(detail.group.id);
                        setConfirmArchiveGroup(false);
                        await onRefreshBootstrap();
                        onSelectGroup(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Ya, Tutup Kelompok
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmArchiveGroup(false)}
                      className="rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-600 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmArchiveGroup(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Archive className="h-4 w-4" />
                    Tutup Kelompok
                  </button>
                )
              )}
            </div>
          </div>

          <div className="rounded-3xl bg-white p-5 border border-blue-100 shadow-xs space-y-3">
            <h3 className="text-sm font-extrabold text-[#0f2444]">Log Audit Arisan</h3>
            <div className="divide-y divide-blue-50">
              {detail.auditLogs.map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-bold text-[#0f2444]">{log.summary}</p>
                    <p className="text-slate-500">
                      Oleh {log.actorName} · {log.action}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-num text-slate-400">
                    {new Date(log.createdAt).toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Reversal / Correction Modal */}
      {reversingPaymentId !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-xs"
          onClick={() => setReversingPaymentId(null)}
        >
          <form
            onSubmit={handleReversePayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-base font-extrabold text-[#0f2444]">
                Koreksi / Pembatalan Pembayaran
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Histori pembayaran tidak dihapus. Sistem akan menandai pembayaran ini dibatalkan,
              membuat penyesuaian kas berlawanan, dan mencatatnya di Log Audit.
            </p>
            <textarea
              required
              rows={3}
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="Tuliskan alasan koreksi pembayaran *"
              className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReversingPaymentId(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                Konfirmasi Koreksi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
