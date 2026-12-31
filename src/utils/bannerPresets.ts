import type {
  BannerCategory,
  BannerCtaSection,
  BannerTheme,
  TreeBannerConfig,
} from '../types/domain.ts';

export interface BannerCategoryMeta {
  id: BannerCategory;
  label: string;
  defaultTitle: string;
}

export interface BannerThemeMeta {
  id: BannerTheme;
  label: string;
  cardGradient: string;
  glowColor: string;
  badgeBg: string;
  accentText: string;
  ctaGradient: string;
  ctaArrowBg: string;
  swatchClass: string;
}

export interface BannerTemplatePreset {
  id: string;
  label: string;
  config: TreeBannerConfig;
}

export const BANNER_CATEGORIES: BannerCategoryMeta[] = [
  { id: 'pengumuman', label: 'Pengumuman', defaultTitle: 'Pengumuman Keluarga' },
  { id: 'hari_raya', label: 'Hari Raya', defaultTitle: 'Selamat Hari Raya' },
  { id: 'ucapan', label: 'Ucapan', defaultTitle: 'Ucapan Selamat' },
  { id: 'acara', label: 'Acara Keluarga', defaultTitle: 'Undangan Acara Keluarga' },
  { id: 'lainnya', label: 'Lainnya', defaultTitle: 'Info Keluarga' },
];

export const BANNER_THEMES: Record<BannerTheme, BannerThemeMeta> = {
  navy: {
    id: 'navy',
    label: 'Biru Royal',
    cardGradient: 'from-[#0b1f3f] via-[#102c58] to-[#173f78]',
    glowColor: 'rgba(124, 192, 255, 0.26)',
    badgeBg: 'bg-sky-400/20 text-sky-100 border-sky-300/30',
    accentText: 'text-sky-200',
    ctaGradient: 'from-[#4b95f6] to-[#2367d1]',
    ctaArrowBg: 'bg-[#0b1f3f]',
    swatchClass: 'from-[#0b1f3f] to-[#1d5fd1]',
  },
  emerald: {
    id: 'emerald',
    label: 'Hijau Zamrud',
    cardGradient: 'from-[#06332a] via-[#0b4f41] to-[#12705b]',
    glowColor: 'rgba(110, 231, 183, 0.26)',
    badgeBg: 'bg-emerald-300/20 text-emerald-100 border-emerald-200/30',
    accentText: 'text-emerald-200',
    ctaGradient: 'from-[#34d399] to-[#059669]',
    ctaArrowBg: 'bg-[#06332a]',
    swatchClass: 'from-[#06332a] to-[#10b981]',
  },
  amber: {
    id: 'amber',
    label: 'Emas Hangat',
    cardGradient: 'from-[#451a03] via-[#78350f] to-[#b45309]',
    glowColor: 'rgba(253, 224, 71, 0.24)',
    badgeBg: 'bg-amber-300/20 text-amber-100 border-amber-200/30',
    accentText: 'text-amber-200',
    ctaGradient: 'from-[#fbbf24] to-[#d97706]',
    ctaArrowBg: 'bg-[#451a03]',
    swatchClass: 'from-[#78350f] to-[#f59e0b]',
  },
  rose: {
    id: 'rose',
    label: 'Mawar Cerah',
    cardGradient: 'from-[#4c0519] via-[#881337] to-[#be123c]',
    glowColor: 'rgba(253, 164, 175, 0.26)',
    badgeBg: 'bg-rose-300/20 text-rose-100 border-rose-200/30',
    accentText: 'text-rose-200',
    ctaGradient: 'from-[#fb7185] to-[#e11d48]',
    ctaArrowBg: 'bg-[#4c0519]',
    swatchClass: 'from-[#881337] to-[#f43f5e]',
  },
  indigo: {
    id: 'indigo',
    label: 'Indigo Malam',
    cardGradient: 'from-[#1e1b4b] via-[#312e81] to-[#4338ca]',
    glowColor: 'rgba(165, 180, 252, 0.26)',
    badgeBg: 'bg-indigo-300/20 text-indigo-100 border-indigo-200/30',
    accentText: 'text-indigo-200',
    ctaGradient: 'from-[#818cf8] to-[#4f46e5]',
    ctaArrowBg: 'bg-[#1e1b4b]',
    swatchClass: 'from-[#1e1b4b] to-[#6366f1]',
  },
};

export const BANNER_CTA_SECTIONS: Array<{
  id: BannerCtaSection;
  label: string;
  defaultCtaLabel: string;
}> = [
  { id: 'tree', label: 'Pohon Silsilah', defaultCtaLabel: 'Buka Pohon' },
  { id: 'arisan', label: 'Arisan Keluarga', defaultCtaLabel: 'Buka Arisan' },
  { id: 'stories', label: 'Cerita & Galeri', defaultCtaLabel: 'Lihat Galeri' },
  { id: 'members', label: 'Daftar Anggota', defaultCtaLabel: 'Lihat Anggota' },
  { id: 'access', label: 'Kelola Akses & Pengaturan', defaultCtaLabel: 'Buka Pengaturan' },
];

export const BANNER_TEMPLATES: BannerTemplatePreset[] = [
  {
    id: 'pengumuman',
    label: 'Pengumuman',
    config: {
      category: 'pengumuman',
      title: 'Pengumuman Keluarga Besar',
      message:
        'Mohon seluruh anggota melengkapi data tanggal lahir, domisili, dan foto terbaru agar silsilah keluarga kita semakin akurat.',
      dateLabel: 'Info Terbaru',
      theme: 'navy',
      ctaLabel: 'Lengkapi Data',
      ctaSection: 'members',
    },
  },
  {
    id: 'idul_fitri',
    label: 'Hari Raya',
    config: {
      category: 'hari_raya',
      title: 'Selamat Hari Raya Idul Fitri',
      message:
        'Taqabbalallahu minna wa minkum. Mohon maaf lahir dan batin untuk seluruh keluarga besar, semoga silaturahmi selalu terjaga.',
      dateLabel: '1 Syawal · Halal Bihalal',
      theme: 'emerald',
      ctaLabel: 'Lihat Galeri',
      ctaSection: 'stories',
    },
  },
  {
    id: 'ucapan',
    label: 'Ucapan',
    config: {
      category: 'ucapan',
      title: 'Selamat Ulang Tahun & Bahagia Selalu',
      message:
        'Doa terbaik untuk anggota keluarga yang sedang merayakan hari spesial bulan ini. Semoga sehat, berkah, dan penuh sukacita.',
      dateLabel: 'Ucapan Bulan Ini',
      theme: 'rose',
      ctaLabel: 'Buka Galeri',
      ctaSection: 'stories',
    },
  },
  {
    id: 'acara',
    label: 'Acara & Arisan',
    config: {
      category: 'acara',
      title: 'Kumpul Keluarga & Arisan Bulanan',
      message:
        'Jangan lupa hadir pada pertemuan rutin keluarga sekaligus pengocokan arisan periode ini. Ditunggu kehadiran semuanya.',
      dateLabel: 'Minggu · Pukul 10.00 WIB',
      theme: 'amber',
      ctaLabel: 'Buka Arisan',
      ctaSection: 'arisan',
    },
  },
  {
    id: 'lainnya',
    label: 'Lainnya',
    config: {
      category: 'lainnya',
      title: 'Arsip Kenangan & Cerita Keluarga',
      message:
        'Bagikan foto lama, kisah kakek-nenek, dan momen kebersamaan keluarga agar tetap abadi untuk generasi berikutnya.',
      dateLabel: 'Catatan Keluarga',
      theme: 'indigo',
      ctaLabel: 'Buka Pohon',
      ctaSection: 'tree',
    },
  },
];

export function getCategoryLabel(category: BannerCategory): string {
  return BANNER_CATEGORIES.find((c) => c.id === category)?.label ?? 'Pengumuman';
}

export function getDefaultBannerConfig(treeName?: string | null): TreeBannerConfig {
  return {
    category: 'pengumuman',
    title: treeName ? `Selamat Datang di ${treeName}` : 'Papan Informasi Keluarga',
    message:
      'Gunakan banner ini untuk menampilkan pengumuman penting, ucapan hari raya, ulang tahun, atau jadwal kumpul keluarga.',
    dateLabel: 'Info Keluarga',
    theme: 'navy',
    ctaLabel: 'Buka Pohon',
    ctaSection: 'tree',
  };
}
