import { useState } from 'react';
import { AlertCircle, Link2, Trash2 } from 'lucide-react';
import type { FamilyMember, FamilyRelationship, TreeRole } from '../types/domain.ts';
import { SUBTYPE_LABELS } from '../utils/kinship.ts';

interface RelationshipsManagerProps {
  role: TreeRole;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  onCreateRelationship: (payload: {
    fromMemberId: number;
    toMemberId: number;
    relationshipType: 'parent_child' | 'partner';
    subtype: string;
    startDate: string;
    endDate: string;
    verificationSource: string;
    notes: string;
  }) => Promise<void>;
  onDeleteRelationship: (relId: number) => Promise<void>;
}

export function RelationshipsManager({
  role,
  members,
  relationships,
  onCreateRelationship,
  onDeleteRelationship,
}: RelationshipsManagerProps) {
  const canEdit = role !== 'viewer';
  const activeMembers = members.filter((m) => !m.archivedAt);
  const memberMap = new Map(members.map((m) => [m.id, m]));

  const [relType, setRelType] = useState<'parent_child' | 'partner'>('parent_child');
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [subtype, setSubtype] = useState('biological');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [verificationSource, setVerificationSource] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTypeChange = (next: 'parent_child' | 'partner') => {
    setRelType(next);
    setSubtype(next === 'parent_child' ? 'biological' : 'married');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fromId || !toId) {
      setError('Pilih kedua anggota keluarga terlebih dahulu.');
      return;
    }
    setSaving(true);
    try {
      await onCreateRelationship({
        fromMemberId: Number(fromId),
        toMemberId: Number(toId),
        relationshipType: relType,
        subtype,
        startDate,
        endDate,
        verificationSource,
        notes,
      });
      setFromId('');
      setToId('');
      setStartDate('');
      setEndDate('');
      setVerificationSource('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan relasi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Add Relationship Form */}
      <div className="lg:col-span-5">
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
              <Link2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">Tambah Hubungan Keluarga</h2>
              <p className="text-xs text-slate-500">
                Sistem otomatis mencegah siklus leluhur yang tidak valid.
              </p>
            </div>
          </div>

          {!canEdit && (
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Peran Anda adalah Viewer. Hanya Editor, Admin, atau Owner yang dapat mengubah relasi.
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-2xl bg-red-50 border border-red-200 px-3.5 py-3 text-xs font-medium text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Segmented control for relationship type */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#edf4ff] p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('parent_child')}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                relType === 'parent_child'
                  ? 'bg-white text-[#143466] shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Orang Tua → Anak
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('partner')}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                relType === 'partner' ? 'bg-white text-[#143466] shadow-xs' : 'text-slate-600'
              }`}
            >
              Pasangan / Pernikahan
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {relType === 'parent_child' ? 'Orang Tua *' : 'Anggota Pertama *'}
            </label>
            <select
              disabled={!canEdit}
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            >
              <option value="">Pilih anggota...</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {relType === 'parent_child' ? 'Anak *' : 'Pasangan *'}
            </label>
            <select
              disabled={!canEdit}
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            >
              <option value="">Pilih anggota...</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Jenis / Subtipe Hubungan
            </label>
            <select
              disabled={!canEdit}
              value={subtype}
              onChange={(e) => setSubtype(e.target.value)}
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            >
              {relType === 'parent_child' ? (
                <>
                  <option value="biological">Biologis</option>
                  <option value="adoptive">Adopsi</option>
                  <option value="step">Tiri</option>
                  <option value="guardian">Wali</option>
                </>
              ) : (
                <>
                  <option value="married">Menikah</option>
                  <option value="divorced">Berakhir / Bercerai</option>
                  <option value="other">Pasangan Lainnya</option>
                </>
              )}
            </select>
          </div>

          {relType === 'partner' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tanggal Mulai
                </label>
                <input
                  type="date"
                  disabled={!canEdit}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tanggal Berakhir
                </label>
                <input
                  type="date"
                  disabled={!canEdit}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Sumber / Catatan Verifikasi (Opsional)
            </label>
            <input
              disabled={!canEdit}
              value={verificationSource}
              onChange={(e) => setVerificationSource(e.target.value)}
              placeholder="Contoh: Kartu Keluarga, cerita Eyang Putri"
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={!canEdit || saving}
            className="w-full rounded-xl bg-[#1d5fd1] py-3 text-sm font-bold text-white hover:bg-[#174eb0] disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Hubungan'}
          </button>
        </form>
      </div>

      {/* Existing Relationships List */}
      <div className="lg:col-span-7">
        <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">Daftar Hubungan Tercatat</h2>
              <p className="text-xs text-slate-500">
                Hubungan saudara diturunkan otomatis dari kesamaan orang tua. Menghapus relasi tidak
                menghapus profil anggota.
              </p>
            </div>
            <span className="font-mono-num text-xs font-bold text-[#1d5fd1]">
              {relationships.length} relasi
            </span>
          </div>

          {relationships.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Belum ada hubungan yang dicatat. Gunakan formulir di samping untuk menghubungkan
              anggota.
            </p>
          ) : (
            <div className="divide-y divide-blue-50">
              {relationships.map((r) => {
                const fromName = memberMap.get(r.fromMemberId)?.fullName ?? `#${r.fromMemberId}`;
                const toName = memberMap.get(r.toMemberId)?.fullName ?? `#${r.toMemberId}`;
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0f2444]">
                        {fromName}{' '}
                        <span className="font-normal text-slate-500">
                          {r.relationshipType === 'parent_child'
                            ? '→ orang tua dari →'
                            : '↔ pasangan ↔'}
                        </span>{' '}
                        {toName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {SUBTYPE_LABELS[r.subtype] ?? r.subtype}
                        {r.startDate ? ` · Mulai ${r.startDate}` : ''}
                        {r.endDate ? ` · Akhir ${r.endDate}` : ''}
                        {r.verificationSource ? ` · Sumber: ${r.verificationSource}` : ''}
                      </p>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onDeleteRelationship(r.id)}
                        aria-label="Hapus relasi"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
