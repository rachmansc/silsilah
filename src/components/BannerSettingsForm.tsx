import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarHeart,
  Check,
  Megaphone,
  MoonStar,
  PartyPopper,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  BannerCategory,
  BannerCtaSection,
  BannerTheme,
  TreeBannerConfig,
} from '../types/domain.ts';
import {
  BANNER_CATEGORIES,
  BANNER_CTA_SECTIONS,
  BANNER_TEMPLATES,
  BANNER_THEMES,
  getCategoryLabel,
  getDefaultBannerConfig,
} from '../utils/bannerPresets.ts';

interface BannerSettingsFormProps {
  treeName: string;
  initialConfig?: TreeBannerConfig | null;
  canEdit: boolean;
  onSave: (config: TreeBannerConfig | null) => Promise<void>;
  onCancel?: () => void;
  compact?: boolean;
}

export function BannerSettingsForm({
  treeName,
  initialConfig,
  canEdit,
  onSave,
  onCancel,
  compact = false,
}: BannerSettingsFormProps) {
  const base = initialConfig ?? getDefaultBannerConfig(treeName);
  const [category, setCategory] = useState<BannerCategory>(base.category);
  const [theme, setTheme] = useState<BannerTheme>(base.theme);
  const [title, setTitle] = useState(base.title);
  const [message, setMessage] = useState(base.message);
  const [dateLabel, setDateLabel] = useState(base.dateLabel ?? '');
  const [ctaLabel, setCtaLabel] = useState(base.ctaLabel ?? 'Buka Pohon');
  const [ctaSection, setCtaSection] = useState<BannerCtaSection>(base.ctaSection ?? 'tree');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const next = initialConfig ?? getDefaultBannerConfig(treeName);
    setCategory(next.category);
    setTheme(next.theme);
    setTitle(next.title);
    setMessage(next.message);
    setDateLabel(next.dateLabel ?? '');
    setCtaLabel(next.ctaLabel ?? 'Buka Pohon');
    setCtaSection(next.ctaSection ?? 'tree');
  }, [initialConfig, treeName]);

  const previewTheme = BANNER_THEMES[theme] ?? BANNER_THEMES.navy;
  const PreviewIcon =
    category === 'hari_raya'
      ? MoonStar
      : category === 'ucapan'
        ? PartyPopper
        : category === 'acara'
          ? CalendarHeart
          : category === 'lainnya'
            ? Sparkles
            : Megaphone;

  const applyTemplate = (tpl: TreeBannerConfig) => {
    if (!canEdit) return;
    setCategory(tpl.category);
    setTheme(tpl.theme);
    setTitle(tpl.title);
    setMessage(tpl.message);
    setDateLabel(tpl.dateLabel ?? '');
    setCtaLabel(tpl.ctaLabel ?? 'Buka Pohon');
    setCtaSection(tpl.ctaSection ?? 'tree');
    setSavedNotice(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Judul banner tidak boleh kosong.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(null);
    try {
      await onSave({
        category,
        theme,
        title: cleanTitle,
        message: message.trim(),
        dateLabel: dateLabel.trim() || undefined,
        ctaLabel: ctaLabel.trim() || undefined,
        ctaSection,
      });
      setSavedNotice('Banner beranda berhasil diperbarui untuk semua anggota pohon.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan banner.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(null);
    try {
      await onSave(null);
      const def = getDefaultBannerConfig(treeName);
      setCategory(def.category);
      setTheme(def.theme);
      setTitle(def.title);
      setMessage(def.message);
      setDateLabel(def.dateLabel ?? '');
      setCtaLabel(def.ctaLabel ?? 'Buka Pohon');
      setCtaSection(def.ctaSection ?? 'tree');
      setSavedNotice('Banner dikembalikan ke pengaturan default.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mereset banner.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Live Miniature Preview */}
      <div
        className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${previewTheme.cardGradient} p-4 text-white shadow-md border border-white/15`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${previewTheme.badgeBg}`}
          >
            <PreviewIcon className="h-3 w-3" />
            {getCategoryLabel(category)}
          </span>
          {dateLabel.trim() && (
            <span className={`text-[11px] font-semibold ${previewTheme.accentText}`}>
              · {dateLabel.trim()}
            </span>
          )}
        </div>
        <p className="mt-2 text-sm font-extrabold leading-snug">
          {title.trim() || 'Judul Banner Keluarga'}
        </p>
        {message.trim() && (
          <p className="mt-1 text-xs text-white/85 line-clamp-2 leading-relaxed">
            {message.trim()}
          </p>
        )}
        <div className="mt-3 flex justify-end">
          <span
            className={`inline-flex items-center gap-2 rounded-full bg-gradient-to-r ${previewTheme.ctaGradient} pl-3.5 pr-1.5 py-1 text-[11px] font-bold text-white shadow-sm`}
          >
            <span>{ctaLabel.trim() || 'Buka Pohon'}</span>
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full ${previewTheme.ctaArrowBg}`}
            >
              <ArrowRight className="h-3 w-3" />
            </span>
          </span>
        </div>
      </div>

      {/* 1-Click Templates */}
      {canEdit && (
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-600">
            Template Cepat (1 Klik)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {BANNER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl.config)}
                className="rounded-xl border border-blue-100 bg-[#f4f8ff] px-3 py-1.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] transition-colors cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Category & Theme Swatches */}
      <div className={`grid gap-3 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-12'}`}>
        <div className={compact ? '' : 'sm:col-span-5'}>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Jenis Banner
          </label>
          <select
            disabled={!canEdit}
            value={category}
            onChange={(e) => setCategory(e.target.value as BannerCategory)}
            className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
          >
            {BANNER_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div className={compact ? '' : 'sm:col-span-7'}>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Tema Warna Banner
          </label>
          <div className="flex items-center gap-2 pt-0.5 flex-wrap">
            {(Object.values(BANNER_THEMES) as Array<(typeof BANNER_THEMES)[BannerTheme]>).map(
              (t) => {
                const selected = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setTheme(t.id)}
                    title={t.label}
                    aria-label={`Pilih tema ${t.label}`}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${t.swatchClass} text-white transition-all cursor-pointer disabled:opacity-60 ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-[#1d5fd1] scale-105'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    {selected && <Check className="h-4 w-4" />}
                  </button>
                );
              },
            )}
          </div>
        </div>
      </div>

      {/* Title & Date Label */}
      <div className="grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Judul Banner *
          </label>
          <input
            required
            disabled={!canEdit}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Mis. Selamat Hari Raya Idul Fitri 1447 H"
            className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm text-[#0f2444]"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Tanggal / Label (Opsional)
          </label>
          <input
            disabled={!canEdit}
            maxLength={80}
            value={dateLabel}
            onChange={(e) => setDateLabel(e.target.value)}
            placeholder="Mis. 1 Syawal · Minggu"
            className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs text-[#0f2444]"
          />
        </div>
      </div>

      {/* Message */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-1">
          Isi Pengumuman / Ucapan
        </label>
        <textarea
          rows={3}
          disabled={!canEdit}
          maxLength={400}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Tulis pengumuman, ucapan hari raya, ucapan ulang tahun, atau jadwal kumpul keluarga..."
          className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm text-[#0f2444]"
        />
      </div>

      {/* CTA Button Label & Target */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Teks Tombol Aksi
          </label>
          <input
            disabled={!canEdit}
            maxLength={40}
            value={ctaLabel}
            onChange={(e) => setCtaLabel(e.target.value)}
            placeholder="Mis. Lihat Galeri"
            className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs text-[#0f2444]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Tujuan Tombol Aksi
          </label>
          <select
            disabled={!canEdit}
            value={ctaSection}
            onChange={(e) => {
              const nextSec = e.target.value as BannerCtaSection;
              setCtaSection(nextSec);
              const meta = BANNER_CTA_SECTIONS.find((s) => s.id === nextSec);
              if (meta && !ctaLabel.trim()) {
                setCtaLabel(meta.defaultCtaLabel);
              }
            }}
            className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
          >
            {BANNER_CTA_SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg && (
        <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </p>
      )}
      {savedNotice && (
        <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700">
          {savedNotice}
        </p>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Default
          </button>

          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                disabled={saving}
                onClick={onCancel}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#1d5fd1] px-5 py-2 text-xs font-bold text-white hover:bg-[#164bb0] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Banner'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
