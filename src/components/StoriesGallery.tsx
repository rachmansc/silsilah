import { useState } from 'react';
import {
  BookHeart,
  FileText,
  Image as ImageIcon,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import type { FamilyMember, FamilyStory, TreeRole } from '../types/domain.ts';
import { processUploadedImage } from '../utils/imageUpload.ts';
import {
  MagneticButton,
  SPRING_SNAPPY,
  SpotlightCard,
} from './motion/MotionPrimitives.tsx';

interface StoriesGalleryProps {
  role: TreeRole;
  members: FamilyMember[];
  stories: FamilyStory[];
  onCreateStory: (payload: Record<string, unknown>) => Promise<void>;
  onToggleHighlight: (storyId: number, isHighlighted: boolean) => Promise<void>;
  onDeleteStory: (storyId: number) => Promise<void>;
}

export function StoriesGallery({
  role,
  members,
  stories,
  onCreateStory,
  onToggleHighlight,
  onDeleteStory,
}: StoriesGalleryProps) {
  const canEdit = role !== 'viewer';
  const memberNameById = new Map(members.map((m) => [m.id, m.fullName]));

  const [filterType, setFilterType] = useState<'all' | 'story' | 'photo' | 'document' | 'highlight'>(
    'all',
  );
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    content: '',
    memberId: '',
    eventDate: '',
    mediaType: 'story' as 'story' | 'photo' | 'document',
    mediaUrl: '',
    mediaCaption: '',
    privacyLevel: 'family',
    isHighlighted: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const highlightedCount = stories.filter((s) => Boolean(s.mediaUrl && s.isHighlighted)).length;
  const visibleStories = stories.filter((s) => {
    if (filterType === 'all') return true;
    if (filterType === 'highlight') return Boolean(s.mediaUrl && s.isHighlighted);
    return s.mediaType === filterType;
  });

  const handleToggleHighlight = async (story: FamilyStory) => {
    if (!canEdit || !story.mediaUrl || togglingId !== null) return;
    setTogglingId(story.id);
    setError(null);
    try {
      await onToggleHighlight(story.id, !story.isHighlighted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status highlight.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const optimizedUrl = await processUploadedImage(file, {
        maxDimension: 1600,
        label: 'Foto galeri',
      });
      setForm((prev) => ({
        ...prev,
        mediaUrl: optimizedUrl,
        mediaType: prev.mediaType === 'story' ? 'photo' : prev.mediaType,
        isHighlighted: true,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gunakan gambar JPG/PNG/WebP maksimal 3 MB.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onCreateStory({
        ...form,
        memberId: form.memberId ? Number(form.memberId) : null,
        isHighlighted: Boolean(form.mediaUrl && form.isHighlighted),
      });
      setModalOpen(false);
      setForm({
        title: '',
        content: '',
        memberId: '',
        eventDate: '',
        mediaType: 'story',
        mediaUrl: '',
        mediaCaption: '',
        privacyLevel: 'family',
        isHighlighted: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kenangan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-3xl bg-white/90 backdrop-blur-md p-4 sm:p-5 border border-blue-100 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <LayoutGroup id="stories-filter-tabs">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#edf4ff] p-1">
            {(
              [
                ['all', 'Semua'],
                ['photo', 'Foto'],
                ['highlight', `Highlight (${highlightedCount})`],
                ['story', 'Cerita'],
                ['document', 'Dokumen'],
              ] as const
            ).map(([val, label]) => {
              const active = filterType === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFilterType(val)}
                  className={`relative z-10 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    active ? 'text-[#143466]' : 'text-slate-600 hover:text-[#143466]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="stories-filter-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-xs"
                    />
                  )}
                  {label}
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        {canEdit && (
          <MagneticButton
            type="button"
            strength={5}
            onClick={() => setModalOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#1d5fd1] px-4 text-xs font-bold text-white hover:bg-[#174eb0] cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Cerita / Media
          </MagneticButton>
        )}
      </div>

      {error && !modalOpen && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {visibleStories.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center border border-blue-100 space-y-2">
          <BookHeart className="mx-auto h-8 w-8 text-[#1d5fd1]" />
          <p className="text-sm font-bold text-[#0f2444]">
            {filterType === 'highlight'
              ? 'Belum ada foto highlight yang dipilih'
              : 'Belum ada cerita atau galeri'}
          </p>
          <p className="text-xs text-slate-500">
            {filterType === 'highlight'
              ? 'Tekan tombol bintang pada foto di galeri untuk menampilkannya di slide highlight beranda.'
              : 'Abadikan kenangan reuni, foto keluarga lama, atau dokumen sejarah keluarga di sini.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleStories.map((st) => (
            <SpotlightCard
              key={st.id}
              glowColor="rgba(59, 130, 246, 0.14)"
              className="rounded-3xl bg-white/95 backdrop-blur-sm border border-blue-100 shadow-xs"
            >
              <article className="flex h-full flex-col overflow-hidden rounded-3xl">
              {st.mediaUrl && (
                <div className="relative aspect-[16/9] w-full bg-[#e6f0ff]">
                  <img
                    src={st.mediaUrl}
                    alt={st.mediaCaption || st.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {canEdit && (
                    <button
                      type="button"
                      disabled={togglingId === st.id}
                      onClick={() => handleToggleHighlight(st)}
                      aria-pressed={st.isHighlighted}
                      className={`absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shadow-md backdrop-blur-xs transition-all cursor-pointer disabled:opacity-60 ${
                        st.isHighlighted
                          ? 'bg-amber-400 text-[#0b1f3f] hover:bg-amber-300'
                          : 'bg-[#0b1f3f]/75 text-white hover:bg-[#0b1f3f]/90'
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${st.isHighlighted ? 'fill-current' : ''}`} />
                      {togglingId === st.id
                        ? 'Menyimpan...'
                        : st.isHighlighted
                          ? 'Highlight Aktif'
                          : 'Jadikan Highlight'}
                    </button>
                  )}
                </div>
              )}
              <div className="flex flex-1 flex-col p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-[#1d5fd1]">
                      {st.mediaType === 'photo'
                        ? 'Foto Keluarga'
                        : st.mediaType === 'document'
                          ? 'Dokumen Sejarah'
                          : 'Cerita Keluarga'}
                      {st.eventDate ? ` · ${st.eventDate}` : ''}
                      {st.memberId && memberNameById.has(st.memberId)
                        ? ` · ${memberNameById.get(st.memberId)}`
                        : ''}
                    </p>
                    <h3 className="mt-0.5 text-base font-extrabold text-[#0f2444]">{st.title}</h3>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onDeleteStory(st.id)}
                      aria-label="Hapus cerita"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {st.content && (
                  <p className="text-sm leading-relaxed text-slate-600 whitespace-pre-line">
                    {st.content}
                  </p>
                )}
                {st.mediaCaption && (
                  <p className="text-xs italic text-slate-500">{st.mediaCaption}</p>
                )}
              </div>
            </article>
            </SpotlightCard>
          ))}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <h3 className="text-base font-extrabold text-[#0f2444]">
                Tambah Cerita, Foto, atau Dokumen
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{error}</div>
            )}

            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#edf4ff] p-1">
              {(
                [
                  ['story', 'Cerita', BookHeart],
                  ['photo', 'Foto', ImageIcon],
                  ['document', 'Dokumen', FileText],
                ] as const
              ).map(([type, label, Icon]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setForm({ ...form, mediaType: type })}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold cursor-pointer ${
                    form.mediaType === type
                      ? 'bg-white text-[#143466] shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Judul cerita atau dokumen *"
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            />

            <div className="grid grid-cols-2 gap-3">
              <select
                value={form.memberId}
                onChange={(e) => setForm({ ...form, memberId: e.target.value })}
                className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
              >
                <option value="">Umum (Seluruh Pohon)</option>
                {members
                  .filter((m) => !m.archivedAt)
                  .map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.fullName}
                    </option>
                  ))}
              </select>
              <input
                type="date"
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs"
              />
            </div>

            <textarea
              rows={4}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Tuliskan cerita, latar belakang, atau keterangan dokumen..."
              className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
            />

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 rounded-xl bg-[#edf4ff] px-3.5 py-2 text-xs font-bold text-[#143466] cursor-pointer hover:bg-[#dce9ff]">
                  <Upload className="h-3.5 w-3.5" />
                  {form.mediaUrl ? 'Ganti Gambar' : 'Lampirkan Gambar (Opsional)'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUpload}
                    className="hidden"
                  />
                </label>
                <span className="text-[11px] font-medium text-slate-400">
                  JPG, PNG, WebP · Maks. 3 MB
                </span>
              </div>
              {form.mediaUrl && (
                <div className="space-y-2.5 rounded-2xl border border-blue-100 bg-[#f8fbff] p-3">
                  <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl bg-[#e6f0ff]">
                    <img
                      src={form.mediaUrl}
                      alt="Pratinjau gambar"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <input
                    value={form.mediaCaption}
                    onChange={(e) => setForm({ ...form, mediaCaption: e.target.value })}
                    placeholder="Keterangan / caption foto..."
                    className="h-9 w-full rounded-xl border border-blue-100 bg-white px-3 text-xs"
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#0f2444] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isHighlighted}
                      onChange={(e) => setForm({ ...form, isHighlighted: e.target.checked })}
                      className="h-4 w-4 rounded border-blue-300 text-[#1d5fd1]"
                    />
                    Tampilkan di Highlight Slide Beranda
                  </label>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#1d5fd1] px-5 py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
