import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookHeart,
  CalendarHeart,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  GitBranch,
  History,
  Image as ImageIcon,
  Link2,
  Lock,
  Megaphone,
  MoonStar,
  PartyPopper,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type {
  ArisanGroupSummary,
  AuditLogEntry,
  FamilyStory,
  FamilyTreeSummary,
  UserProfile,
} from '../types/domain.ts';
import { AnimatePresence, motion } from 'motion/react';
import { formatRupiah, getInitials } from '../utils/kinship.ts';
import {
  BANNER_THEMES,
  getCategoryLabel,
  getDefaultBannerConfig,
} from '../utils/bannerPresets.ts';
import {
  AmbientGridBackdrop,
  MagneticButton,
  RadarPulseBeacon,
  SPRING_SNAPPY,
  ScrambleText,
  SpotlightCard,
  SpringModal,
  SpringProgressBar,
  SpringSwitch,
  Tilt3DCard,
} from './motion/MotionPrimitives.tsx';

export type AppSection =
  | 'dashboard'
  | 'tree'
  | 'members'
  | 'relationships'
  | 'arisan'
  | 'stories'
  | 'access'
  | 'data'
  | 'audit';

interface DashboardHomeProps {
  user: UserProfile;
  trees: FamilyTreeSummary[];
  activeTree: FamilyTreeSummary | null;
  stories: FamilyStory[];
  canEditStories: boolean;
  arisanGroups: ArisanGroupSummary[];
  recentActivity: AuditLogEntry[];
  privacyMaskLiving: boolean;
  onTogglePrivacyMask: () => void;
  onOpenNotifications: () => void;
  onNavigate: (section: AppSection) => void;
  onSelectTree: (treeId: number) => void;
  onSelectArisan: (groupId: number) => void;
  onToggleStoryHighlight: (storyId: number, isHighlighted: boolean) => Promise<void>;
  onOpenCreateTree: () => void;
  onOpenBannerSettings: () => void;
  onEditTree: (tree: FamilyTreeSummary) => void;
  onDeleteTree: (tree: FamilyTreeSummary) => void;
  onSeedDemo: () => Promise<void>;
  seedingDemo: boolean;
  pwaInstallSlot?: ReactNode;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Baru Saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

export function DashboardHome({
  user,
  trees,
  activeTree,
  stories,
  canEditStories,
  arisanGroups,
  recentActivity,
  privacyMaskLiving,
  onTogglePrivacyMask,
  onOpenNotifications,
  onNavigate,
  onSelectTree,
  onSelectArisan,
  onToggleStoryHighlight,
  onOpenCreateTree,
  onOpenBannerSettings,
  onEditTree,
  onDeleteTree,
  onSeedDemo,
  seedingDemo,
  pwaInstallSlot,
}: DashboardHomeProps) {
  const galleryPhotos = stories.filter((s) => Boolean(s.mediaUrl));
  const highlightedPhotos = galleryPhotos.filter((s) => s.isHighlighted);
  const sliderPhotos = highlightedPhotos.length > 0 ? highlightedPhotos : galleryPhotos;

  const [slideState, setSlideState] = useState<{ index: number; direction: 1 | -1 }>({
    index: 0,
    direction: 1,
  });
  const [slidePaused, setSlidePaused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [togglingPhotoId, setTogglingPhotoId] = useState<number | null>(null);

  const slideCount = sliderPhotos.length;
  const safeSlideIndex = slideCount > 0 ? ((slideState.index % slideCount) + slideCount) % slideCount : 0;
  const currentSlidePhoto = slideCount > 0 ? sliderPhotos[safeSlideIndex] : null;
  const SLIDE_DURATION_MS = 5000;

  useEffect(() => {
    setSlideState({ index: 0, direction: 1 });
  }, [activeTree?.id, highlightedPhotos.length]);

  useEffect(() => {
    if (slideCount <= 1 || slidePaused || pickerOpen) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setSlideState((prev) => ({
        index: (prev.index + 1) % slideCount,
        direction: 1,
      }));
    }, SLIDE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [slideCount, slidePaused, pickerOpen]);

  const goPrevSlide = () => {
    if (slideCount <= 1) return;
    setSlideState((prev) => ({
      index: (prev.index - 1 + slideCount) % slideCount,
      direction: -1,
    }));
  };

  const goNextSlide = () => {
    if (slideCount <= 1) return;
    setSlideState((prev) => ({
      index: (prev.index + 1) % slideCount,
      direction: 1,
    }));
  };

  const goToSlide = (targetIdx: number) => {
    if (targetIdx === safeSlideIndex || slideCount <= 1) return;
    setSlideState({
      index: targetIdx,
      direction: targetIdx > safeSlideIndex ? 1 : -1,
    });
  };

  const handleToggleHighlightPhoto = async (photo: FamilyStory) => {
    if (!canEditStories || togglingPhotoId !== null) return;
    setTogglingPhotoId(photo.id);
    try {
      await onToggleStoryHighlight(photo.id, !photo.isHighlighted);
    } finally {
      setTogglingPhotoId(null);
    }
  };
  const firstName = user.name.trim().split(/\s+/)[0] || 'Pengguna';
  const totalMembers = activeTree?.memberCount ?? 0;
  const completeMembers = activeTree?.completeCount ?? 0;
  const completenessPct =
    totalMembers > 0 ? Math.min(100, Math.round((completeMembers / totalMembers) * 100)) : 0;

  const canManageBanner = Boolean(
    activeTree && (activeTree.role === 'owner' || activeTree.role === 'admin'),
  );
  const activeBanner = activeTree?.bannerConfig ?? getDefaultBannerConfig(activeTree?.name);
  const bannerTheme = BANNER_THEMES[activeBanner.theme] ?? BANNER_THEMES.navy;
  const BannerCategoryIcon =
    activeBanner.category === 'hari_raya'
      ? MoonStar
      : activeBanner.category === 'ucapan'
        ? PartyPopper
        : activeBanner.category === 'acara'
          ? CalendarHeart
          : activeBanner.category === 'lainnya'
            ? Sparkles
            : Megaphone;
  const bannerCtaSection = activeBanner.ctaSection ?? 'tree';
  const bannerCtaLabel = activeTree
    ? activeBanner.ctaLabel?.trim() || 'Buka Pohon'
    : 'Buat Pohon';

  const menuTiles: Array<{
    id: AppSection;
    label: string;
    icon: typeof GitBranch;
    featured?: boolean;
    count?: number;
  }> = [
    { id: 'tree', label: 'Pohon Silsilah', icon: GitBranch, featured: true },
    { id: 'members', label: 'Daftar Anggota', icon: Users, count: totalMembers },
    { id: 'relationships', label: 'Kelola Relasi', icon: Link2 },
    { id: 'arisan', label: 'Arisan Keluarga', icon: Wallet, count: arisanGroups.length },
    { id: 'stories', label: 'Cerita & Galeri', icon: BookHeart },
    { id: 'access', label: 'Kelola Akses', icon: ShieldCheck },
    { id: 'data', label: 'Impor & Ekspor', icon: Download },
    { id: 'audit', label: 'Log Audit', icon: History },
  ];

  return (
    <div className="space-y-7 pb-6">
      {/* Curved Royal-Blue Hero Header with Ambient Particle Grid & Overlapping 3D Deep-Navy Donut Card */}
      <section className="relative">
        <div className="relative overflow-hidden rounded-b-[34px] lg:rounded-[30px] bg-gradient-to-br from-[#1b4688] via-[#2761bc] to-[#3e85e6] px-5 pt-6 pb-20 text-white shadow-lg shadow-blue-900/10 sm:px-7">
          {/* Interactive Ambient Particle & Architectural Grid Pulse */}
          <AmbientGridBackdrop variant="hero" className="absolute inset-0 h-full w-full" />

          {/* Subtle decorative circular wave matching attached UI */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-10 h-56 w-56 rounded-full border-[26px] border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-20 -bottom-24 h-48 w-48 rounded-full bg-white/10 blur-2xl"
          />

          {/* Top Bar Row: Avatar + Greeting + ON/OFF Spring Privacy Switch + Notification Bell */}
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white/40 bg-[#0d2447]"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0d2447] text-sm font-extrabold text-emerald-300 ring-2 ring-white/30">
                  {getInitials(user.name)}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="truncate text-lg font-extrabold tracking-tight text-white sm:text-xl">
                  <ScrambleText text={`Halo ${firstName},`} durationMs={440} />
                </h1>
                <p className="truncate text-xs font-medium text-blue-100/90">
                  {activeTree
                    ? `${activeTree.name} · Peran ${activeTree.role.toUpperCase()}`
                    : 'Pengelola Silsilah AkarKeluarga'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {pwaInstallSlot}

              {/* Functional ON / OFF Spring Physics Switch (Living Member Privacy Masking) */}
              <SpringSwitch
                checked={privacyMaskLiving}
                onToggle={onTogglePrivacyMask}
                layoutId="privacy-mask-switch"
                title="Mode Privasi Anggota Masih Hidup (menyembunyikan tanggal lahir & alamat saat berbagi layar)"
                ariaLabel="Aktifkan atau matikan Mode Privasi anggota hidup"
              />

              {/* Notification / Activity Drawer Magnetic Button with Radar Pulse */}
              <MagneticButton
                type="button"
                strength={5}
                onClick={onOpenNotifications}
                aria-label="Buka notifikasi aktivitas terbaru"
                className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-[#102b52]/60 backdrop-blur-md text-white hover:bg-[#102b52]/80 transition-colors cursor-pointer"
              >
                <Bell className="h-5 w-5" />
                {recentActivity.length > 0 && (
                  <span className="absolute right-2.5 top-2.5">
                    <RadarPulseBeacon color="rose" size="sm" />
                  </span>
                )}
              </MagneticButton>
            </div>
          </div>

          <div className="relative z-10 mt-2.5 flex items-center justify-between text-[11px] text-blue-100/80">
            <span className="inline-flex items-center gap-2">
              {privacyMaskLiving && <RadarPulseBeacon color="emerald" size="sm" />}
              <span>
                Mode Privasi Anggota Hidup:{' '}
                <strong className="text-white">
                  {privacyMaskLiving ? 'Aktif (Data Sensitif Disamarkan)' : 'Nonaktif'}
                </strong>
              </span>
            </span>
            {activeTree && (
              <span className="hidden sm:inline font-mono-num">
                <ScrambleText
                  text={`${activeTree.generationCount} Generasi · ${activeTree.livingCount} Masih Hidup`}
                  durationMs={420}
                  charset="digits"
                />
              </span>
            )}
          </div>
        </div>

        {/* Overlapping Configurable Family Banner (Pengumuman / Hari Raya / Ucapan / Acara / Lainnya) */}
        <div className="relative -mt-14 px-4 sm:px-6">
          <Tilt3DCard
            maxTilt={4.5}
            enableScanline
            glowColor={bannerTheme.glowColor}
            className={`relative overflow-visible rounded-[26px] bg-gradient-to-br ${bannerTheme.cardGradient} p-5 pb-7 text-white shadow-xl shadow-blue-950/25 border border-white/15`}
          >
            {/* Subtle decorative glow accents inside banner */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]"
            >
              <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
              <div className="absolute -left-10 -bottom-14 h-36 w-36 rounded-full bg-white/5 blur-2xl" />
            </div>

            <div className="relative z-10 flex flex-col gap-3.5">
              {/* Top Row: Category Badge + Date Label + Quick Settings Button */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold tracking-wide ${bannerTheme.badgeBg}`}
                  >
                    <BannerCategoryIcon className="h-3.5 w-3.5" />
                    {getCategoryLabel(activeBanner.category)}
                  </span>
                  {activeBanner.dateLabel && (
                    <span className={`text-xs font-semibold ${bannerTheme.accentText}`}>
                      · {activeBanner.dateLabel}
                    </span>
                  )}
                </div>

                {canManageBanner && (
                  <button
                    type="button"
                    onClick={onOpenBannerSettings}
                    aria-label="Atur banner keluarga"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/12 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm border border-white/15 hover:bg-white/22 transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Atur Banner</span>
                  </button>
                )}
              </div>

              {/* Banner Headline & Message */}
              <div className="flex items-start gap-4">
                <div className="hidden sm:flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/12 border border-white/15 shadow-inner">
                  <BannerCategoryIcon className="h-7 w-7 text-white" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5 sm:pr-40">
                  <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-xl leading-snug">
                    {activeBanner.title}
                  </h2>
                  {activeBanner.message && (
                    <p className="text-xs sm:text-sm text-white/88 leading-relaxed">
                      {activeBanner.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Compact Tree Completeness Footnote */}
              {activeTree && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-white/75 font-mono-num">
                  <span>
                    Profil lengkap:{' '}
                    <strong className="text-white">
                      {completeMembers}/{totalMembers} ({completenessPct}%)
                    </strong>
                  </span>
                  <span className="hidden sm:inline">·</span>
                  <span>{activeTree.generationCount} Generasi</span>
                </div>
              )}
            </div>

            {/* Notched Bottom-Right Magnetic CTA Pill */}
            <div className="relative z-10 mt-4 flex justify-end sm:mt-0 sm:absolute sm:-bottom-4 sm:right-5">
              <div className="rounded-full bg-[#f3f7fd] p-1.5 shadow-sm">
                <MagneticButton
                  type="button"
                  strength={6}
                  glowColor="rgba(255,255,255,0.35)"
                  onClick={() => (activeTree ? onNavigate(bannerCtaSection) : onOpenCreateTree())}
                  className={`inline-flex items-center gap-3 rounded-full bg-gradient-to-r ${bannerTheme.ctaGradient} pl-5 pr-2 py-2 text-sm font-bold text-white shadow-md shadow-blue-950/25 hover:brightness-105 transition-all cursor-pointer`}
                >
                  <span>{bannerCtaLabel}</span>
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${bannerTheme.ctaArrowBg} text-white`}
                  >
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </MagneticButton>
              </div>
            </div>
          </Tilt3DCard>
        </div>
      </section>

      {/* Onboarding CTA Banner if user has no trees yet */}
      {trees.length === 0 && (
        <section className="px-4 sm:px-6">
          <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-sm flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-[#0f2444]">
                Siap Mendokumentasikan Keluarga Anda?
              </h2>
              <p className="text-sm text-slate-600">
                Buat pohon keluarga baru dari awal, atau muat contoh 3 generasi & Arisan Keluarga
                Santoso untuk langsung mencoba seluruh fitur.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onOpenCreateTree}
                className="inline-flex items-center gap-2 rounded-xl bg-[#163a72] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#102b56] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Buat Pohon Baru
              </button>
              <button
                type="button"
                onClick={onSeedDemo}
                disabled={seedingDemo}
                className="inline-flex items-center gap-2 rounded-xl bg-[#dce9ff] px-4 py-2.5 text-sm font-bold text-[#143466] hover:bg-[#c8dfff] disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                {seedingDemo ? 'Memuat Contoh...' : 'Muat Contoh Santoso'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Menu Utama 4x2 Icon Tile Grid matching the attached UI design */}
      <section className="px-4 sm:px-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight text-[#0f2444]">Menu Utama</h2>
          {activeTree && (
            <span className="text-xs font-medium text-slate-500">
              {activeTree.generationCount} generasi · {activeTree.memberCount} anggota
            </span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-3 sm:gap-4">
          {menuTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <SpotlightCard
                key={tile.id}
                magnetic
                glowColor={
                  tile.featured ? 'rgba(124, 192, 255, 0.34)' : 'rgba(29, 95, 209, 0.2)'
                }
                className={`rounded-[20px] ${
                  tile.featured
                    ? 'bg-gradient-to-b from-[#1a3e72] to-[#0e2447] text-white shadow-md shadow-blue-950/20'
                    : 'bg-[#d9e8ff]/90 backdrop-blur-sm text-[#0f2444] hover:bg-[#cbe0ff]'
                }`}
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => onNavigate(tile.id)}
                  className="group relative flex h-full w-full flex-col items-center justify-center gap-2.5 px-2 py-4 text-center cursor-pointer"
                >
                  {tile.count !== undefined && tile.count > 0 && !tile.featured && (
                    <span className="absolute right-2.5 top-2.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e11d48] px-1 font-mono-num text-[10px] font-bold text-white shadow-sm">
                      {tile.count}
                    </span>
                  )}
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-2xl transition-transform duration-200 group-hover:scale-110 ${
                      tile.featured
                        ? 'bg-[#2a73e0]/40 text-[#7cc0ff]'
                        : 'bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-white shadow-sm shadow-blue-600/25'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-bold leading-tight sm:text-xs">
                    {tile.label}
                  </span>
                </motion.button>
              </SpotlightCard>
            );
          })}
        </div>
      </section>

      {/* Horizontal 3D Tilt Gradient Showcase Cards ("Pohon & Arisan Keluarga") */}
      <section className="px-4 sm:px-6 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight text-[#0f2444]">
            Pohon & Arisan Keluarga
          </h2>
          <button
            type="button"
            onClick={onOpenCreateTree}
            className="text-xs font-bold text-[#1d5fd1] underline underline-offset-4 hover:text-[#143d8a] cursor-pointer"
          >
            + Tambah Pohon
          </button>
        </div>

        <div className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar lg:grid lg:grid-cols-3 lg:overflow-visible">
          {trees.map((tree) => {
            const pct =
              tree.memberCount > 0
                ? Math.round((tree.completeCount / tree.memberCount) * 100)
                : 0;
            const isSelected = activeTree?.id === tree.id;
            return (
              <div key={`tree-${tree.id}`} className="min-w-[220px] flex-1">
                <Tilt3DCard
                  maxTilt={6}
                  enableScanline={isSelected}
                  glowColor="rgba(125, 211, 252, 0.25)"
                  onClick={() => {
                    onSelectTree(tree.id);
                    onNavigate('tree');
                  }}
                  className={`relative h-full overflow-hidden rounded-[22px] p-4 text-left text-white cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-br from-[#0c2142] via-[#133568] to-[#1e5094] ring-2 ring-[#3b82f6] shadow-lg shadow-blue-950/20'
                      : 'bg-gradient-to-br from-[#122e59] via-[#1c4b91] to-[#2a6dd4] shadow-md shadow-blue-900/10'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/10 blur-xl"
                  />
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="truncate text-base font-extrabold">{tree.name}</p>
                      {tree.visibility === 'private' && (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      )}
                    </div>
                    {(tree.role === 'owner' || tree.role === 'admin') && (
                      <div className="relative z-10 flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditTree(tree);
                          }}
                          title="Edit Pohon Silsilah"
                          aria-label={`Edit pohon ${tree.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {tree.role === 'owner' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTree(tree);
                            }}
                            title="Hapus Pohon Silsilah"
                            aria-label={`Hapus pohon ${tree.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-rose-200 hover:bg-rose-500/80 hover:text-white transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-blue-100/90 font-mono-num">
                    {tree.memberCount} Anggota · {tree.generationCount} Generasi
                  </p>
                  <div className="mt-5 flex items-center gap-2.5">
                    <SpringProgressBar
                      value={Math.max(pct, 10)}
                      trackClassName="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"
                      fillClassName="h-full rounded-full bg-emerald-400"
                    />
                    <span className="font-mono-num text-xs font-bold text-white">
                      <ScrambleText text={`${pct}%`} durationMs={380} charset="digits" />
                    </span>
                  </div>
                </Tilt3DCard>
              </div>
            );
          })}

          {arisanGroups.map((group) => (
            <div key={`arisan-${group.id}`} className="min-w-[220px] flex-1">
              <Tilt3DCard
                maxTilt={6}
                glowColor="rgba(110, 231, 183, 0.24)"
                onClick={() => {
                  onSelectArisan(group.id);
                  onNavigate('arisan');
                }}
                className="relative h-full overflow-hidden rounded-[22px] bg-gradient-to-br from-[#12428c] via-[#1b5cc4] to-[#2f7ef0] p-4 text-left text-white shadow-md shadow-blue-900/10 cursor-pointer"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-6 -bottom-6 h-24 w-24 rounded-full bg-emerald-300/15 blur-xl"
                />
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-base font-extrabold">{group.name}</p>
                  <Wallet className="h-4 w-4 shrink-0 text-emerald-300" />
                </div>
                <p className="mt-0.5 text-xs text-blue-100/90 font-mono-num">
                  {group.participantCount} Peserta · Kas {formatRupiah(group.cashBalance)}
                </p>
                <div className="mt-5 flex items-center gap-2.5">
                  <SpringProgressBar
                    value={Math.max(group.paidRate, 10)}
                    trackClassName="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"
                    fillClassName="h-full rounded-full bg-emerald-300"
                  />
                  <span className="font-mono-num text-xs font-bold text-white">
                    <ScrambleText text={`${group.paidRate}%`} durationMs={380} charset="digits" />
                  </span>
                </div>
              </Tilt3DCard>
            </div>
          ))}
        </div>
      </section>

      {/* Highlight Galeri Keluarga — Smooth Motion Image Slider */}
      <section className="px-4 sm:px-6 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="truncate text-base font-extrabold tracking-tight text-[#0f2444]">
              Highlight Galeri
            </h2>
            {sliderPhotos.length > 0 && (
              <span className="font-mono-num text-xs font-semibold text-slate-500">
                {sliderPhotos.length} foto
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {canEditStories && galleryPhotos.length > 0 && (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#143466] hover:text-[#1d5fd1] cursor-pointer"
              >
                <Star className="h-3.5 w-3.5 text-amber-500" />
                Pilih Foto
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('stories')}
              className="text-xs font-bold text-[#1d5fd1] hover:underline cursor-pointer"
            >
              Buka Galeri
            </button>
          </div>
        </div>

        {/* Selected Element Container (section:nth-of-type(4) > div:nth-of-type(2)) */}
        <div>
          {currentSlidePhoto ? (
            <div className="space-y-3">
              <div
                onMouseEnter={() => setSlidePaused(true)}
                onMouseLeave={() => setSlidePaused(false)}
                className="group relative aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden rounded-[24px] bg-[#0b1f3f] shadow-lg shadow-blue-950/15 select-none border border-blue-200/30"
              >
                {/* Smooth Auto-Play Progress Line */}
                {slideCount > 1 && (
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-1 bg-white/15">
                    <motion.div
                      key={`progress-${currentSlidePhoto.id}-${safeSlideIndex}-${slidePaused ? 'p' : 'r'}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: slidePaused || pickerOpen ? 0 : 1 }}
                      transition={{
                        duration: slidePaused || pickerOpen ? 0.2 : SLIDE_DURATION_MS / 1000,
                        ease: 'linear',
                      }}
                      style={{ transformOrigin: '0% 50%' }}
                      className="h-full w-full bg-gradient-to-r from-[#7cc0ff] via-white to-[#60a5fa]"
                    />
                  </div>
                )}

                {/* Directional Smooth Parallax Slide Stage */}
                <AnimatePresence initial={false} custom={slideState.direction} mode="popLayout">
                  <motion.div
                    key={`${currentSlidePhoto.id}-${safeSlideIndex}`}
                    custom={slideState.direction}
                    variants={{
                      enter: (dir: number) => ({
                        x: dir > 0 ? '100%' : '-100%',
                        opacity: 0.4,
                        scale: 1.06,
                      }),
                      center: {
                        x: '0%',
                        opacity: 1,
                        scale: 1,
                        zIndex: 2,
                      },
                      exit: (dir: number) => ({
                        x: dir > 0 ? '-32%' : '32%',
                        opacity: 0.25,
                        scale: 0.96,
                        zIndex: 1,
                      }),
                    }}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{
                      x: { duration: 0.72, ease: [0.22, 1, 0.36, 1] },
                      opacity: { duration: 0.58, ease: [0.22, 1, 0.36, 1] },
                      scale: { duration: 0.78, ease: [0.22, 1, 0.36, 1] },
                    }}
                    drag={slideCount > 1 ? 'x' : false}
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.18}
                    onDragStart={() => setSlidePaused(true)}
                    onDragEnd={(_, info) => {
                      setSlidePaused(false);
                      if (info.offset.x < -50 || info.velocity.x < -300) {
                        goNextSlide();
                      } else if (info.offset.x > 50 || info.velocity.x > 300) {
                        goPrevSlide();
                      }
                    }}
                    className={`absolute inset-0 h-full w-full overflow-hidden ${
                      slideCount > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                    }`}
                  >
                    <motion.img
                      src={currentSlidePhoto.mediaUrl}
                      alt={currentSlidePhoto.mediaCaption || currentSlidePhoto.title}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      initial={{ scale: 1.06 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 5.4, ease: [0.25, 0.1, 0.25, 1] }}
                      className="h-full w-full object-cover will-change-transform"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#081733]/90 via-[#081733]/25 to-transparent"
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.52, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:p-5 text-white"
                    >
                      <div className="flex items-end justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[11px] font-semibold text-blue-200/95">
                            {currentSlidePhoto.eventDate
                              ? currentSlidePhoto.eventDate
                              : 'Galeri Keluarga'}
                          </p>
                          <h3 className="truncate text-base font-extrabold tracking-tight text-white sm:text-lg">
                            {currentSlidePhoto.title}
                          </h3>
                          {(currentSlidePhoto.mediaCaption || currentSlidePhoto.content) && (
                            <p className="line-clamp-1 text-xs text-blue-100/90">
                              {currentSlidePhoto.mediaCaption || currentSlidePhoto.content}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-mono-num text-[11px] font-bold text-white/90">
                          {safeSlideIndex + 1} / {slideCount}
                        </span>
                      </div>
                    </motion.div>
                  </motion.div>
                </AnimatePresence>

                {/* Glassmorphic Prev / Next Controls */}
                {slideCount > 1 && (
                  <>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.92 }}
                      transition={SPRING_SNAPPY}
                      onClick={goPrevSlide}
                      aria-label="Slide sebelumnya"
                      className="absolute left-3 top-1/2 z-20 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-[#0b1f3f]/55 text-white backdrop-blur-md border border-white/15 hover:bg-[#0b1f3f]/80 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.92 }}
                      transition={SPRING_SNAPPY}
                      onClick={goNextSlide}
                      aria-label="Slide berikutnya"
                      className="absolute right-3 top-1/2 z-20 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-[#0b1f3f]/55 text-white backdrop-blur-md border border-white/15 hover:bg-[#0b1f3f]/80 transition-colors cursor-pointer"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </motion.button>
                  </>
                )}
              </div>

              {/* Smooth Interactive Dot & Thumbnail Navigation */}
              {slideCount > 1 && (
                <div className="flex flex-col items-center gap-2.5">
                  <div
                    className="flex items-center justify-center gap-1.5"
                    role="tablist"
                    aria-label="Navigasi slide galeri"
                  >
                    {sliderPhotos.map((photo, idx) => {
                      const active = idx === safeSlideIndex;
                      return (
                        <button
                          key={`dot-${photo.id}`}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={`Tampilkan slide ${idx + 1}: ${photo.title}`}
                          onClick={() => goToSlide(idx)}
                          className="relative h-2 rounded-full transition-all duration-300 cursor-pointer"
                          style={{ width: active ? 28 : 8 }}
                        >
                          <span className="block h-full w-full rounded-full bg-blue-200/90 hover:bg-blue-300" />
                          {active && (
                            <motion.span
                              layoutId="highlight-slider-dot"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-full bg-[#1d5fd1]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex w-full items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar justify-start sm:justify-center">
                    {sliderPhotos.map((photo, idx) => {
                      const active = idx === safeSlideIndex;
                      return (
                        <motion.button
                          key={`thumb-${photo.id}`}
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => goToSlide(idx)}
                          aria-label={`Pilih foto ${photo.title}`}
                          className={`relative h-11 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition-all cursor-pointer ${
                            active
                              ? 'border-[#1d5fd1] ring-2 ring-blue-300/60 opacity-100 shadow-sm'
                              : 'border-transparent opacity-60 hover:opacity-95'
                          }`}
                        >
                          <img
                            src={photo.mediaUrl}
                            alt={photo.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-[24px] bg-white p-5 border border-blue-100 shadow-xs flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e4efff] text-[#1d5fd1]">
                  <ImageIcon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-[#0f2444]">
                    Belum ada foto galeri untuk slider
                  </p>
                  <p className="text-xs text-slate-500">
                    Unggah foto keluarga di Cerita & Galeri agar otomatis tampil sebagai slider gambar dengan animasi halus.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stories')}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#dce9ff] px-4 py-2.5 text-xs font-bold text-[#143466] hover:bg-[#c8dfff] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Unggah Foto
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Aktivitas Terbaru Feed matching "Aktifitas Harian" */}
      <section className="px-4 sm:px-6 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight text-[#0f2444]">
            Aktivitas Terbaru
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-bold text-[#1d5fd1] hover:underline cursor-pointer"
          >
            Lihat Log Audit
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <div className="rounded-2xl bg-white/90 backdrop-blur-sm p-5 border border-blue-100 text-sm text-slate-500">
            Belum ada aktivitas tercatat. Tambahkan anggota keluarga atau buat kelompok arisan untuk
            mulai mencatat riwayat.
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentActivity.slice(0, 5).map((item) => (
              <SpotlightCard
                key={item.id}
                glowColor="rgba(59, 130, 246, 0.14)"
                className="rounded-2xl bg-white/90 backdrop-blur-sm border border-blue-100/90 shadow-xs"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e4efff] text-[#1c57b8]">
                      <Clock className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#0f2444]">{item.summary}</p>
                      <p className="truncate text-xs text-slate-500">
                        Oleh {item.actorName} · {item.entityType.replace('_', ' ')}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[#1d5fd1]">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>
              </SpotlightCard>
            ))}
          </div>
        )}
      </section>

      {/* Quick Gallery Highlight Picker Spring Modal */}
      <SpringModal open={pickerOpen} onClose={() => setPickerOpen(false)} maxWidthClass="max-w-lg">
        <div className="max-h-[85vh] overflow-y-auto p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-blue-100 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0f2444]">Pilih Foto Highlight</h3>
              <p className="text-xs text-slate-500">
                Ketuk foto dari galeri untuk ditampilkan di slide highlight beranda.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Tutup pemilih foto highlight"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {galleryPhotos.map((photo) => {
              const selected = photo.isHighlighted;
              const busy = togglingPhotoId === photo.id;
              return (
                <motion.button
                  key={photo.id}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  disabled={busy}
                  onClick={() => handleToggleHighlightPhoto(photo)}
                  className={`group relative overflow-hidden rounded-2xl border-2 text-left transition-all cursor-pointer disabled:opacity-60 ${
                    selected
                      ? 'border-[#1d5fd1] ring-2 ring-blue-200'
                      : 'border-blue-100 hover:border-blue-300'
                  }`}
                >
                  <div className="relative aspect-[16/10] w-full bg-[#e6f0ff]">
                    <img
                      src={photo.mediaUrl}
                      alt={photo.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition-colors ${
                        selected ? 'bg-[#1d5fd1] text-white' : 'bg-white/90 text-slate-400'
                      }`}
                    >
                      {selected ? <Check className="h-4 w-4" /> : <Star className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                  <div className="p-2.5 bg-white">
                    <p className="truncate text-xs font-bold text-[#0f2444]">{photo.title}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {selected ? 'Tampil di slide' : 'Ketuk untuk pilih'}
                    </p>
                  </div>
                </motion.button>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-blue-100 pt-3">
            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                onNavigate('stories');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1d5fd1] hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Unggah Foto Baru
            </button>
            <MagneticButton
              type="button"
              strength={4}
              onClick={() => setPickerOpen(false)}
              className="rounded-xl bg-[#1d5fd1] px-5 py-2 text-xs font-bold text-white hover:bg-[#174eb0] cursor-pointer"
            >
              Selesai
            </MagneticButton>
          </div>
        </div>
      </SpringModal>
    </div>
  );
}
