import {
  BookHeart,
  Download,
  FileSpreadsheet,
  GitBranch,
  Image as ImageIcon,
  Link2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  Users,
} from 'lucide-react';
import type { AppSection } from './DashboardHome.tsx';
import { downloadTextFile, generateMemberCsvTemplate } from '../utils/csv.ts';

interface SectionEmptyStateProps {
  section: Exclude<AppSection, 'dashboard' | 'arisan' | 'audit'>;
  onOpenCreateTree: () => void;
  onSeedDemo: () => Promise<void>;
  seedingDemo: boolean;
}

export function SectionEmptyState({
  section,
  onOpenCreateTree,
  onSeedDemo,
  seedingDemo,
}: SectionEmptyStateProps) {
  const actionButtons = (
    <div className="flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        onClick={onOpenCreateTree}
        className="inline-flex items-center gap-2 rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#174eb0] cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        Buat Pohon Keluarga
      </button>
      <button
        type="button"
        onClick={onSeedDemo}
        disabled={seedingDemo}
        className="inline-flex items-center gap-2 rounded-xl bg-[#dce9ff] px-4 py-2.5 text-xs font-bold text-[#143466] hover:bg-[#c8dfff] disabled:opacity-60 cursor-pointer"
      >
        <Sparkles className="h-4 w-4" />
        {seedingDemo ? 'Memuat Contoh...' : 'Muat Contoh Santoso'}
      </button>
    </div>
  );

  if (section === 'tree') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-4 border border-blue-100 shadow-xs">
          <div className="flex items-center gap-2.5 text-xs font-bold text-[#143466]">
            <GitBranch className="h-4 w-4 text-[#1d5fd1]" />
            <span>Kanvas Pohon Silsilah Interaktif</span>
          </div>
          {actionButtons}
        </div>
        <div className="relative overflow-hidden rounded-3xl border border-dashed border-blue-200 bg-white p-10 text-center min-h-[380px] flex flex-col items-center justify-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#1b4688] to-[#3e85e6] text-white shadow-lg shadow-blue-900/15">
            <GitBranch className="h-7 w-7" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="text-base font-extrabold text-[#0f2444]">
              Kanvas Pohon Silsilah Siap Digunakan
            </h2>
            <p className="text-xs leading-relaxed text-slate-500">
              Visualisasikan generasi leluhur hingga cucu secara interaktif lengkap dengan zoom,
              pencarian cabang, dan garis keturunan otomatis. Buat pohon pertama Anda atau muat data
              contoh 3 generasi untuk langsung melihat tampilannya.
            </p>
          </div>
          {actionButtons}
        </div>
      </div>
    );
  }

  if (section === 'members') {
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-3xl bg-white p-4 border border-blue-100 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              disabled
              placeholder="Cari nama, panggilan, kota asal, atau cabang keluarga..."
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] pl-9 pr-3 text-xs text-slate-400"
            />
          </div>
          {actionButtons}
        </div>
        <div className="rounded-3xl bg-white p-8 border border-blue-100 shadow-xs space-y-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e4efff] text-[#1d5fd1]">
              <Users className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-[#0f2444]">
                Daftar Anggota Keluarga Masih Kosong
              </h2>
              <p className="text-xs leading-relaxed text-slate-500">
                Catat biodata lengkap setiap anggota keluarga termasuk tanggal lahir/wafat, tempat
                tinggal, foto profil, biografi, dan kontrol privasi per anggota.
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['Profil Lengkap', 'Nama, panggilan, cabang, pendidikan, pekerjaan, & biografi'],
              ['Privasi Anggota Hidup', 'Sembunyikan tanggal lahir & domisili saat berbagi layar'],
              ['Arsip Aman', 'Nonaktifkan profil tanpa menghapus riwayat pohon silsilah'],
            ].map(([title, desc]) => (
              <div key={title} className="rounded-2xl bg-[#f6f9ff] p-4 border border-blue-100/70">
                <p className="text-xs font-extrabold text-[#0f2444]">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'relationships') {
    return (
      <div className="space-y-4">
        <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e4efff] text-[#1d5fd1]">
                <Link2 className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0f2444]">
                  Kelola Relasi & Garis Keturunan
                </h2>
                <p className="text-xs text-slate-500">
                  Hubungkan anggota keluarga sebagai Orang Tua–Anak maupun Pasangan dengan validasi
                  anti-siklus otomatis.
                </p>
              </div>
            </div>
            {actionButtons}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl bg-[#f6f9ff] p-4 border border-blue-100/80 space-y-1.5">
              <p className="text-xs font-extrabold text-[#143466]">Relasi Orang Tua – Anak</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Mendukung status Kandung, Angkat, Tiri, dan Wali lengkap dengan sumber verifikasi
                serta pencegahan siklus leluhur yang tidak valid.
              </p>
            </div>
            <div className="rounded-2xl bg-[#f6f9ff] p-4 border border-blue-100/80 space-y-1.5">
              <p className="text-xs font-extrabold text-[#143466]">Relasi Pasangan</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Catat tanggal pernikahan, status hubungan, dan catatan sejarah keluarga secara
                terstruktur tanpa menghapus profil anggota bila relasi diubah.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'stories') {
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-3xl bg-white p-4 sm:p-5 border border-blue-100 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#edf4ff] p-1">
            {['Semua', 'Foto', 'Highlight (0)', 'Cerita', 'Dokumen'].map((label, idx) => (
              <span
                key={label}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  idx === 0 ? 'bg-white text-[#143466] shadow-xs' : 'text-slate-500'
                }`}
              >
                {label}
              </span>
            ))}
          </div>
          {actionButtons}
        </div>

        <div className="rounded-3xl bg-white p-8 border border-blue-100 shadow-xs text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e4efff] text-[#1d5fd1]">
            <BookHeart className="h-7 w-7" />
          </div>
          <div className="mx-auto max-w-md space-y-1.5">
            <h2 className="text-base font-extrabold text-[#0f2444]">
              Album Cerita, Foto & Highlight Galeri
            </h2>
            <p className="text-xs leading-relaxed text-slate-500">
              Simpan foto reuni keluarga, cerita warisan leluhur, dan dokumen penting. Foto yang
              Anda tandai bintang akan otomatis tampil dengan motion slide di Beranda.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-4 pt-1 text-xs font-semibold text-[#143466]">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="h-4 w-4 text-[#1d5fd1]" />
              Foto Keluarga
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Star className="h-4 w-4 text-amber-500" />
              Highlight Slide Beranda
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'access') {
    return (
      <div className="space-y-4">
        <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e4efff] text-[#1d5fd1]">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#0f2444]">
                  Pengaturan Akses, Privasi & Kolaborator
                </h2>
                <p className="text-xs text-slate-500">
                  Buat pohon keluarga terlebih dahulu untuk mengatur tingkat privasi, tautan publik
                  terbatas, dan peran kolaborator keluarga.
                </p>
              </div>
            </div>
            {actionButtons}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['Privat', 'Hanya pemilik dan keluarga yang diundang via email Google.'],
              ['Hanya Anggota', 'Dapat dilihat seluruh kolaborator aktif di pohon keluarga.'],
              ['Publik Terbatas', 'Tautan baca-saja dengan penyamaran otomatis data anggota hidup.'],
            ].map(([title, desc]) => (
              <div key={title} className="rounded-2xl bg-[#f6f9ff] p-4 border border-blue-100/80 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#143466]">
                  <Lock className="h-3.5 w-3.5 text-[#1d5fd1]" />
                  {title}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // section === 'data' (Impor & Ekspor Data)
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white p-6 border border-blue-100 shadow-xs space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e4efff] text-[#1d5fd1]">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0f2444]">
                Impor CSV & Ekspor Cadangan Data
              </h2>
              <p className="text-xs text-slate-500">
                Anda sudah bisa mengunduh template CSV sekarang, lalu buat pohon keluarga untuk
                mengimpor data anggota secara massal atau mengekspor JSON/CSV/PDF.
              </p>
            </div>
          </div>
          {actionButtons}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl bg-[#f6f9ff] p-5 border border-blue-100/80 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#143466]">
              <Upload className="h-4 w-4 text-[#1d5fd1]" />
              Siapkan Data Anggota via CSV
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Unduh format template CSV resmi AkarKeluarga agar seluruh kolom nama, tanggal lahir,
              cabang, dan biografi siap diimpor begitu pohon keluarga dibuat.
            </p>
            <button
              type="button"
              onClick={() =>
                downloadTextFile('template-anggota-akarkeluarga.csv', generateMemberCsvTemplate())
              }
              className="inline-flex items-center gap-2 rounded-xl bg-white border border-blue-200 px-3.5 py-2 text-xs font-bold text-[#143466] hover:bg-[#edf4ff] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#1d5fd1]" />
              Unduh Template CSV
            </button>
          </div>

          <div className="rounded-2xl bg-[#f6f9ff] p-5 border border-blue-100/80 space-y-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#143466]">
              <Download className="h-4 w-4 text-[#1d5fd1]" />
              Ekspor JSON, CSV & Cetak PDF
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Setelah pohon keluarga aktif, Anda dapat mengekspor cadangan lengkap JSON, spreadsheet
              CSV anggota, serta mencetak silsilah rapi ke PDF kapan saja.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
