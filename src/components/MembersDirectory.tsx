import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Edit3,
  GitFork,
  Plus,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  FamilyMember,
  FamilyRelationship,
  FamilyStory,
  PrivacyLevel,
  DataStatus,
  TreeRole,
} from '../types/domain.ts';
import {
  SUBTYPE_LABELS,
  computeGenerations,
  findKinshipPath,
  formatLifespan,
  getDerivedSiblings,
  getInitials,
} from '../utils/kinship.ts';
import { processUploadedImage } from '../utils/imageUpload.ts';

interface MembersDirectoryProps {
  role: TreeRole;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  stories: FamilyStory[];
  privacyMaskLiving: boolean;
  selectedMember: FamilyMember | null;
  onSelectMember: (member: FamilyMember | null) => void;
  onSaveMember: (memberId: number | null, payload: Record<string, unknown>) => Promise<void>;
  onArchiveMember: (memberId: number, archive: boolean) => Promise<void>;
  onNavigateToRelationships: () => void;
}

const EMPTY_FORM = {
  fullName: '',
  nickname: '',
  gender: '',
  birthDate: '',
  birthDateIsEstimated: false,
  deathDate: '',
  deathDateIsEstimated: false,
  isLiving: true,
  birthPlace: '',
  residence: '',
  occupation: '',
  education: '',
  branchName: '',
  biography: '',
  profilePhotoUrl: '',
  privacyLevel: 'family' as PrivacyLevel,
  dataStatus: 'confirmed' as DataStatus,
  notes: '',
};

export function MembersDirectory({
  role,
  members,
  relationships,
  stories,
  privacyMaskLiving,
  selectedMember,
  onSelectMember,
  onSaveMember,
  onArchiveMember,
  onNavigateToRelationships,
}: MembersDirectoryProps) {
  const canEdit = role !== 'viewer';
  const canAdmin = role === 'owner' || role === 'admin';

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'living' | 'deceased' | 'archived'>(
    'all',
  );
  const [genFilter, setGenFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');

  // Kinship Finder (FR-SEA-03)
  const [showKinship, setShowKinship] = useState(false);
  const [kinA, setKinA] = useState<string>('');
  const [kinB, setKinB] = useState<string>('');

  // Member Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeMembers = useMemo(() => members.filter((m) => !m.archivedAt), [members]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const genMap = useMemo(
    () => computeGenerations(activeMembers, relationships),
    [activeMembers, relationships],
  );

  const branches = useMemo(() => {
    const s = new Set<string>();
    for (const m of members) if (m.branchName.trim()) s.add(m.branchName.trim());
    return Array.from(s).sort();
  }, [members]);

  const generations = useMemo(() => {
    const s = new Set<number>();
    for (const m of activeMembers) s.add(genMap.get(m.id) ?? 1);
    return Array.from(s).sort((a, b) => a - b);
  }, [activeMembers, genMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter === 'archived') {
        if (!m.archivedAt) return false;
      } else {
        if (m.archivedAt) return false;
        if (statusFilter === 'living' && !m.isLiving) return false;
        if (statusFilter === 'deceased' && m.isLiving) return false;
      }
      if (genFilter !== 'all' && (genMap.get(m.id) ?? 1) !== Number(genFilter)) return false;
      if (branchFilter !== 'all' && m.branchName !== branchFilter) return false;
      if (q) {
        const hay = `${m.fullName} ${m.nickname} ${m.birthPlace} ${m.branchName} ${m.occupation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branchFilter, genFilter, genMap, members, query, statusFilter]);

  // Duplicate warning in form (FR-MEM-07)
  const duplicateWarning = useMemo(() => {
    const name = form.fullName.trim().toLowerCase();
    if (name.length < 3) return null;
    const birthYear = form.birthDate.slice(0, 4);
    return (
      members.find(
        (m) =>
          m.id !== editingId &&
          m.fullName.toLowerCase() === name &&
          (!birthYear || !m.birthDate || m.birthDate.slice(0, 4) === birthYear),
      ) ?? null
    );
  }, [editingId, form.birthDate, form.fullName, members]);

  const kinshipResult = useMemo(() => {
    if (!kinA || !kinB) return null;
    return findKinshipPath(Number(kinA), Number(kinB), activeMembers, relationships);
  }, [activeMembers, kinA, kinB, relationships]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (m: FamilyMember) => {
    setEditingId(m.id);
    setForm({
      fullName: m.fullName,
      nickname: m.nickname,
      gender: m.gender,
      birthDate: m.birthDate,
      birthDateIsEstimated: m.birthDateIsEstimated,
      deathDate: m.deathDate,
      deathDateIsEstimated: m.deathDateIsEstimated,
      isLiving: m.isLiving,
      birthPlace: m.birthPlace,
      residence: m.residence,
      occupation: m.occupation,
      education: m.education,
      branchName: m.branchName,
      biography: m.biography,
      profilePhotoUrl: m.profilePhotoUrl,
      privacyLevel: m.privacyLevel,
      dataStatus: m.dataStatus,
      notes: m.notes,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const optimizedUrl = await processUploadedImage(file, {
        maxDimension: 900,
        label: 'Foto profil',
      });
      setForm((prev) => ({ ...prev, profilePhotoUrl: optimizedUrl }));
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gunakan gambar JPG/PNG/WebP berukuran maksimal 3 MB.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await onSaveMember(editingId, form);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan profil anggota.');
    } finally {
      setSaving(false);
    }
  };

  // Profile detail relations
  const selectedRelations = useMemo(() => {
    if (!selectedMember) return null;
    const parents = relationships
      .filter((r) => r.relationshipType === 'parent_child' && r.toMemberId === selectedMember.id)
      .map((r) => ({ rel: r, member: memberById.get(r.fromMemberId) }))
      .filter((x) => x.member);
    const children = relationships
      .filter((r) => r.relationshipType === 'parent_child' && r.fromMemberId === selectedMember.id)
      .map((r) => ({ rel: r, member: memberById.get(r.toMemberId) }))
      .filter((x) => x.member);
    const partners = relationships
      .filter(
        (r) =>
          r.relationshipType === 'partner' &&
          (r.fromMemberId === selectedMember.id || r.toMemberId === selectedMember.id),
      )
      .map((r) => ({
        rel: r,
        member: memberById.get(
          r.fromMemberId === selectedMember.id ? r.toMemberId : r.fromMemberId,
        ),
      }))
      .filter((x) => x.member);
    const siblings = getDerivedSiblings(selectedMember.id, relationships)
      .map((s) => ({ ...s, member: memberById.get(s.siblingId) }))
      .filter((x) => x.member);
    const memberStories = stories.filter((s) => s.memberId === selectedMember.id);
    return { parents, children, partners, siblings, memberStories };
  }, [memberById, relationships, selectedMember, stories]);

  return (
    <div className="space-y-5">
      {/* Search, Filter & Kinship Finder Bar */}
      <div className="rounded-3xl bg-white p-4 sm:p-5 border border-blue-100 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama lengkap, panggilan, kota asal, atau cabang..."
              className="h-11 w-full rounded-2xl border border-blue-100 bg-[#f7faff] pl-10 pr-4 text-sm text-[#0f2444] placeholder:text-slate-400 focus:border-[#2563eb] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowKinship((v) => !v)}
              className={`inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                showKinship
                  ? 'bg-[#0f274a] text-white'
                  : 'bg-[#e6f0ff] text-[#143466] hover:bg-[#d6e6ff]'
              }`}
            >
              <GitFork className="h-4 w-4" />
              Cari Hubungan 2 Anggota
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#2563eb] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#1d4ed8] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Tambah Anggota
              </button>
            )}
          </div>
        </div>

        {/* Filter Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-xl bg-[#edf4ff] p-1">
            {(
              [
                ['all', 'Aktif'],
                ['living', 'Masih Hidup'],
                ['deceased', 'Wafat'],
                ['archived', 'Diarsipkan'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  statusFilter === val
                    ? 'bg-white text-[#143466] shadow-xs'
                    : 'text-slate-600 hover:text-[#143466]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={genFilter}
            onChange={(e) => setGenFilter(e.target.value)}
            className="h-9 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
          >
            <option value="all">Semua Generasi</option>
            {generations.map((g) => (
              <option key={g} value={String(g)}>
                Generasi {g}
              </option>
            ))}
          </select>

          {branches.length > 0 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-9 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
            >
              <option value="all">Semua Cabang</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}

          <span className="ml-auto text-xs font-medium text-slate-500 font-mono-num">
            Menampilkan {filtered.length} profil
          </span>
        </div>

        {/* Kinship Finder Panel */}
        {showKinship && (
          <div className="rounded-2xl bg-[#edf4ff] p-4 space-y-3">
            <p className="text-xs font-extrabold text-[#143466]">
              Penelusuran Hubungan Kekerabatan Antar Dua Anggota
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={kinA}
                onChange={(e) => setKinA(e.target.value)}
                className="h-10 rounded-xl border border-blue-200 bg-white px-3 text-xs font-semibold text-[#0f2444]"
              >
                <option value="">Pilih Anggota Pertama...</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.fullName}
                  </option>
                ))}
              </select>
              <select
                value={kinB}
                onChange={(e) => setKinB(e.target.value)}
                className="h-10 rounded-xl border border-blue-200 bg-white px-3 text-xs font-semibold text-[#0f2444]"
              >
                <option value="">Pilih Anggota Kedua...</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            {kinA && kinB && (
              <div className="rounded-xl bg-white p-3.5 border border-blue-100 text-xs space-y-1.5">
                {kinshipResult ? (
                  <>
                    <p className="font-bold text-[#143466]">
                      Hubungan: <span className="text-[#1d5fd1]">{kinshipResult.label}</span>
                    </p>
                    {kinshipResult.steps.length > 0 && (
                      <p className="text-slate-600">{kinshipResult.steps.join(' → ')}</p>
                    )}
                  </>
                ) : (
                  <p className="text-slate-500">
                    Belum ditemukan jalur relasi langsung antara kedua anggota ini.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Member Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center border border-blue-100 space-y-2">
          <p className="text-sm font-bold text-[#0f2444]">Tidak ada anggota yang cocok.</p>
          <p className="text-xs text-slate-500">
            Ubah kata kunci pencarian atau tambahkan anggota keluarga baru.
          </p>
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((m) => {
            const gen = genMap.get(m.id);
            const hideSensitive = m.isLiving && privacyMaskLiving;
            return (
              <div
                key={m.id}
                onClick={() => onSelectMember(m)}
                className="group flex items-start gap-3.5 rounded-2xl bg-white p-4 border border-blue-100/90 shadow-xs hover:border-[#3b82f6] hover:shadow-md transition-all cursor-pointer"
              >
                {m.profilePhotoUrl ? (
                  <img
                    src={m.profilePhotoUrl}
                    alt={m.fullName}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-blue-50"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#dce9ff] text-sm font-extrabold text-[#143466]">
                    {getInitials(m.fullName)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-sm font-extrabold text-[#0f2444] group-hover:text-[#1d5fd1]">
                      {m.fullName}
                    </h3>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(m);
                        }}
                        aria-label={`Ubah profil ${m.fullName}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-[#1d5fd1] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 truncate">
                    {m.nickname ? `${m.nickname} · ` : ''}
                    {formatLifespan(m, privacyMaskLiving)}
                  </p>

                  <p className="mt-1.5 text-[11px] font-medium text-slate-500 truncate">
                    {gen ? `Generasi ${gen}` : 'Arsip'}
                    {m.branchName ? ` · ${m.branchName}` : ''}
                    {!hideSensitive && m.residence ? ` · ${m.residence}` : ''}
                    {m.dataStatus === 'estimated'
                      ? ' · Perkiraan'
                      : m.dataStatus === 'unknown'
                        ? ' · Belum diketahui'
                        : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Member Detail Side Drawer / Modal */}
      {selectedMember && selectedRelations && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#0a1933]/45 backdrop-blur-xs sm:items-stretch"
          onClick={() => onSelectMember(null)}
        >
          <div
            className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:max-h-none sm:max-w-lg sm:rounded-none sm:rounded-l-3xl space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-blue-100 pb-4">
              <div className="flex items-center gap-3.5">
                {selectedMember.profilePhotoUrl ? (
                  <img
                    src={selectedMember.profilePhotoUrl}
                    alt={selectedMember.fullName}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-full object-cover ring-2 ring-blue-100"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#163a72] text-base font-extrabold text-white">
                    {getInitials(selectedMember.fullName)}
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-extrabold text-[#0f2444]">
                    {selectedMember.fullName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedMember.nickname ? `"${selectedMember.nickname}" · ` : ''}
                    {formatLifespan(selectedMember, privacyMaskLiving)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectMember(null)}
                aria-label="Tutup detail profil"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => openEdit(selectedMember)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d5fd1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#174eb0] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Profil
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMember(null);
                      onNavigateToRelationships();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#e6f0ff] px-3.5 py-2 text-xs font-bold text-[#143466] hover:bg-[#d6e6ff] cursor-pointer"
                  >
                    Kelola Hubungan
                  </button>
                </>
              )}
              {canAdmin && (
                <button
                  type="button"
                  onClick={async () => {
                    await onArchiveMember(selectedMember.id, !selectedMember.archivedAt);
                    onSelectMember(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  {selectedMember.archivedAt ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Pulihkan Profil
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      Arsipkan
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Biodata */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#f6f9ff] p-4 text-xs">
              <div>
                <p className="text-slate-400">Status Data</p>
                <p className="mt-0.5 font-bold text-[#0f2444]">
                  {selectedMember.dataStatus === 'confirmed'
                    ? 'Sudah dikonfirmasi'
                    : selectedMember.dataStatus === 'estimated'
                      ? 'Perkiraan'
                      : 'Belum diketahui'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Privasi Profil</p>
                <p className="mt-0.5 font-bold text-[#0f2444] capitalize">
                  {selectedMember.privacyLevel}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Tempat Lahir</p>
                <p className="mt-0.5 font-semibold text-[#0f2444]">
                  {selectedMember.isLiving && privacyMaskLiving
                    ? 'Disamarkan'
                    : selectedMember.birthPlace || 'Belum diketahui'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Domisili</p>
                <p className="mt-0.5 font-semibold text-[#0f2444]">
                  {selectedMember.isLiving && privacyMaskLiving
                    ? 'Disamarkan'
                    : selectedMember.residence || 'Belum diketahui'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Pekerjaan</p>
                <p className="mt-0.5 font-semibold text-[#0f2444]">
                  {selectedMember.occupation || 'Belum diisi'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Pendidikan</p>
                <p className="mt-0.5 font-semibold text-[#0f2444]">
                  {selectedMember.education || 'Belum diisi'}
                </p>
              </div>
            </div>

            {selectedMember.biography && !(selectedMember.isLiving && privacyMaskLiving) && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-extrabold text-[#143466]">Biografi Singkat</h3>
                <p className="text-sm leading-relaxed text-slate-600">{selectedMember.biography}</p>
              </div>
            )}

            {/* Family Relations */}
            <div className="space-y-4">
              <h3 className="text-xs font-extrabold text-[#143466]">Hubungan Keluarga</h3>

              <div className="space-y-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-500">Orang Tua</p>
                  {selectedRelations.parents.length === 0 ? (
                    <p className="text-slate-400">Belum tercatat</p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      {selectedRelations.parents.map(({ rel, member }) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onSelectMember(member!)}
                          className="block font-bold text-[#1d5fd1] hover:underline cursor-pointer"
                        >
                          {member!.fullName} ({SUBTYPE_LABELS[rel.subtype] ?? rel.subtype})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-semibold text-slate-500">Pasangan</p>
                  {selectedRelations.partners.length === 0 ? (
                    <p className="text-slate-400">Belum tercatat</p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      {selectedRelations.partners.map(({ rel, member }) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onSelectMember(member!)}
                          className="block font-bold text-[#1d5fd1] hover:underline cursor-pointer"
                        >
                          {member!.fullName} ({SUBTYPE_LABELS[rel.subtype] ?? rel.subtype}
                          {rel.startDate ? `, sejak ${rel.startDate}` : ''})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-semibold text-slate-500">Saudara (Otomatis dari Orang Tua)</p>
                  {selectedRelations.siblings.length === 0 ? (
                    <p className="text-slate-400">Belum tercatat</p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      {selectedRelations.siblings.map(({ siblingId, isHalfSibling, member }) => (
                        <button
                          key={siblingId}
                          type="button"
                          onClick={() => onSelectMember(member!)}
                          className="block font-bold text-[#1d5fd1] hover:underline cursor-pointer"
                        >
                          {member!.fullName} ({isHalfSibling ? 'Saudara Tiri' : 'Saudara Kandung'})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-semibold text-slate-500">Anak</p>
                  {selectedRelations.children.length === 0 ? (
                    <p className="text-slate-400">Belum tercatat</p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      {selectedRelations.children.map(({ rel, member }) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onSelectMember(member!)}
                          className="block font-bold text-[#1d5fd1] hover:underline cursor-pointer"
                        >
                          {member!.fullName} ({SUBTYPE_LABELS[rel.subtype] ?? rel.subtype})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {selectedRelations.memberStories.length > 0 && (
              <div className="space-y-2 border-t border-blue-100 pt-4">
                <h3 className="text-xs font-extrabold text-[#143466]">Cerita & Kenangan Terkait</h3>
                {selectedRelations.memberStories.map((st) => (
                  <div key={st.id} className="rounded-xl bg-[#f6f9ff] p-3 text-xs space-y-1">
                    <p className="font-bold text-[#0f2444]">{st.title}</p>
                    <p className="text-slate-600 line-clamp-3">{st.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Member Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <h2 className="text-lg font-extrabold text-[#0f2444]">
                {editingId ? 'Ubah Profil Anggota' : 'Tambah Anggota Keluarga Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {duplicateWarning && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Peringatan Duplikasi: Nama <strong>{duplicateWarning.fullName}</strong> dengan
                  tahun lahir serupa sudah ada di pohon ini. Anda tetap dapat menyimpan jika ini
                  orang yang berbeda.
                </span>
              </div>
            )}

            {formError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
                {formError}
              </div>
            )}

            {/* Section 1: Data Dasar */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold text-[#143466]">1. Data Dasar</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    placeholder="Contoh: Hendra Santoso"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nama Panggilan
                  </label>
                  <input
                    value={form.nickname}
                    onChange={(e) => setForm({ ...form, nickname: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    placeholder="Contoh: Pak Hendra"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Jenis Kelamin (Opsional)
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="">Tidak disebutkan</option>
                    <option value="male">Laki-laki</option>
                    <option value="female">Perempuan</option>
                    <option value="other">Lainnya</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cabang Keluarga
                  </label>
                  <input
                    value={form.branchName}
                    onChange={(e) => setForm({ ...form, branchName: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    placeholder="Contoh: Cabang Jakarta"
                  />
                </div>
              </div>

              {/* Photo Upload */}
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 rounded-xl bg-[#edf4ff] px-3.5 py-2 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  Unggah Foto Profil
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                <span className="text-[11px] font-medium text-slate-400">
                  JPG, PNG, WebP · Maks. 3 MB
                </span>
                {form.profilePhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, profilePhotoUrl: '' })}
                    className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>
            </div>

            {/* Section 2: Informasi Kehidupan */}
            <div className="space-y-3 border-t border-blue-100 pt-4">
              <h3 className="text-xs font-extrabold text-[#143466]">2. Informasi Kehidupan</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tanggal Lahir (Kosongkan jika belum tahu)
                  </label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                  <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={form.birthDateIsEstimated}
                      onChange={(e) =>
                        setForm({ ...form, birthDateIsEstimated: e.target.checked })
                      }
                    />
                    Tandai sebagai perkiraan
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Status Kehidupan
                  </label>
                  <select
                    value={form.isLiving ? 'living' : 'deceased'}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        isLiving: e.target.value === 'living',
                        deathDate: e.target.value === 'living' ? '' : form.deathDate,
                      })
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="living">Masih Hidup</option>
                    <option value="deceased">Telah Wafat</option>
                  </select>
                </div>

                {!form.isLiving && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Tanggal Wafat
                    </label>
                    <input
                      type="date"
                      value={form.deathDate}
                      onChange={(e) => setForm({ ...form, deathDate: e.target.value })}
                      className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    />
                    <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={form.deathDateIsEstimated}
                        onChange={(e) =>
                          setForm({ ...form, deathDateIsEstimated: e.target.checked })
                        }
                      />
                      Tandai sebagai perkiraan
                    </label>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tempat Lahir
                  </label>
                  <input
                    value={form.birthPlace}
                    onChange={(e) => setForm({ ...form, birthPlace: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tempat Tinggal
                  </label>
                  <input
                    value={form.residence}
                    onChange={(e) => setForm({ ...form, residence: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Pekerjaan
                  </label>
                  <input
                    value={form.occupation}
                    onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Pendidikan
                  </label>
                  <input
                    value={form.education}
                    onChange={(e) => setForm({ ...form, education: e.target.value })}
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Status Data, Privasi & Biografi */}
            <div className="space-y-3 border-t border-blue-100 pt-4">
              <h3 className="text-xs font-extrabold text-[#143466]">3. Status Data & Privasi</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Status Kelengkapan Data
                  </label>
                  <select
                    value={form.dataStatus}
                    onChange={(e) =>
                      setForm({ ...form, dataStatus: e.target.value as DataStatus })
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="confirmed">Sudah dikonfirmasi</option>
                    <option value="estimated">Perkiraan</option>
                    <option value="unknown">Belum diketahui lengkap</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tingkat Privasi Profil
                  </label>
                  <select
                    value={form.privacyLevel}
                    onChange={(e) =>
                      setForm({ ...form, privacyLevel: e.target.value as PrivacyLevel })
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  >
                    <option value="family">Hanya Anggota Pohon (Bawaan)</option>
                    <option value="private">Privat (Hanya Editor/Admin)</option>
                    <option value="public">Boleh Tampil pada Tautan Berbagi</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Biografi / Catatan Riwayat
                </label>
                <textarea
                  rows={3}
                  value={form.biography}
                  onChange={(e) => setForm({ ...form, biography: e.target.value })}
                  className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
                  placeholder="Kisah hidup singkat, kenangan, atau catatan penting..."
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-blue-100 pt-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#1d5fd1] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#174eb0] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Profil'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
