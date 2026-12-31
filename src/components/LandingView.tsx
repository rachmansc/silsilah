import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Lock,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
}

const FAQ_ITEMS = [
  {
    q: 'Apakah data keluarga yang masih hidup aman dari publik?',
    a: 'Ya. Secara bawaan pohon keluarga bersifat privat. Jika Anda mengaktifkan tautan berbagi terbatas, data sensitif anggota yang masih hidup (tanggal lahir lengkap, alamat, catatan internal) otomatis disembunyikan.',
  },
  {
    q: 'Apakah AkarKeluarga bisa digunakan untuk mengelola Arisan Keluarga?',
    a: 'Tentu. Modul Arisan Keluarga terhubung langsung dengan daftar anggota pohon keluarga, lengkap dengan pencatatan iuran, status lunas/terlambat, undian transparan, buku kas otomatis, dan laporan ekspor CSV/PDF.',
  },
  {
    q: 'Apakah aplikasi ini memverifikasi dokumen hukum atau waris?',
    a: 'Tidak. AkarKeluarga adalah ruang dokumentasi sejarah dan administrasi keluarga berdasarkan data yang dimasukkan pengguna, bukan verifikasi resmi kependudukan atau lembaga keuangan.',
  },
];

export function LandingView({ onSignIn, signingIn, authError }: LandingViewProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#f3f7fd] text-[#0f2444]">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="sticky top-0 z-30 border-b border-blue-100/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-5 py-4">
          <a
            href="#top"
            className="text-lg font-extrabold tracking-tight text-[#12305c] whitespace-nowrap shrink-0"
          >
            AkarKeluarga
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#fitur" className="hover:text-[#1d56b3] transition-colors whitespace-nowrap shrink-0">
              Fitur Utama
            </a>
            <a href="#visualisasi" className="hover:text-[#1d56b3] transition-colors whitespace-nowrap shrink-0">
              Silsilah
            </a>
            <a href="#privasi" className="hover:text-[#1d56b3] transition-colors whitespace-nowrap shrink-0">
              Privasi
            </a>
            <a href="#faq" className="hover:text-[#1d56b3] transition-colors whitespace-nowrap shrink-0">
              Bantuan
            </a>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="inline-flex items-center gap-2 rounded-full bg-[#1d5fd1] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#174eb0] active:scale-[0.98] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Memproses...' : 'Masuk Google'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Curved Royal-Blue Hero matching the UI design DNA */}
      <section
        id="top"
        className="relative overflow-hidden rounded-b-[40px] bg-gradient-to-br from-[#163a72] via-[#245cb5] to-[#3c83e4] text-white"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 bottom-0 h-72 w-72 rounded-full bg-[#0a1d3a]/30 blur-2xl"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-sm font-medium text-blue-100">
              Platform Silsilah & Arisan Keluarga Digital
            </p>
            <h1 className="max-w-2xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl [text-wrap:balance]">
              Jaga Cerita Keluarga, Hubungkan Setiap Generasi.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-blue-100/95">
              Dokumentasikan pohon silsilah lintas generasi, kenangan, hubungan kekerabatan, hingga
              pencatatan Arisan Keluarga secara rapi, aman, dan dapat dikelola bersama.
            </p>

            {authError && (
              <div className="max-w-lg rounded-2xl bg-red-950/60 border border-red-300/30 px-4 py-3 text-sm text-red-100">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-3 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-[#102b56] shadow-lg shadow-blue-950/25 hover:bg-blue-50 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <span>{signingIn ? 'Menghubungkan Akun...' : 'Mulai Buat Silsilah'}</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#102b56] text-white">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
              <a
                href="#fitur"
                className="text-sm font-semibold text-blue-100 underline-offset-4 hover:underline"
              >
                Pelajari Fitur
              </a>
            </div>
          </div>

          {/* Interactive-style Dark Navy Preview Card echoing the attached UI */}
          <div id="visualisasi" className="lg:col-span-5">
            <div className="rounded-[28px] bg-gradient-to-br from-[#0b1f3f] to-[#173a70] p-6 shadow-2xl shadow-blue-950/40 border border-white/10">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs text-blue-200">Pratinjau Pohon Keluarga</p>
                  <h2 className="text-lg font-bold text-white">Keluarga Besar Santoso</h2>
                </div>
                <span className="font-mono-num text-xs text-emerald-400 font-semibold">
                  3 Generasi · 9 Anggota
                </span>
              </div>

              {/* Clean mini-tree visual SVG */}
              <div className="my-5 space-y-4">
                <div className="flex items-center justify-center gap-3">
                  <div className="rounded-xl bg-white/10 px-3.5 py-2 text-center border border-white/15">
                    <p className="text-xs font-bold text-white">R. Bambang</p>
                    <p className="text-[11px] text-blue-200 font-mono-num">1942–2016</p>
                  </div>
                  <div className="h-0.5 w-6 bg-emerald-400/80" />
                  <div className="rounded-xl bg-white/10 px-3.5 py-2 text-center border border-white/15">
                    <p className="text-xs font-bold text-white">Hj. Rahmawati</p>
                    <p className="text-[11px] text-emerald-300">Masih Hidup</p>
                  </div>
                </div>

                <div className="mx-auto h-5 w-0.5 bg-blue-300/50" />

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#1d4d97]/70 px-3 py-2 text-center border border-blue-300/20">
                    <p className="text-xs font-bold text-white">Hendra Santoso</p>
                    <p className="text-[11px] text-blue-200">Cabang Jakarta</p>
                  </div>
                  <div className="rounded-xl bg-[#1d4d97]/70 px-3 py-2 text-center border border-blue-300/20">
                    <p className="text-xs font-bold text-white">Siti Nurhaliza</p>
                    <p className="text-[11px] text-blue-200">Cabang Bandung</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  {['Rizki', 'Nadia', 'Fajar'].map((name) => (
                    <div
                      key={name}
                      className="rounded-lg bg-white/5 px-2 py-1.5 text-center border border-white/10"
                    >
                      <p className="text-xs font-semibold text-white">{name}</p>
                      <p className="text-[10px] text-blue-200">Generasi 3</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 text-xs text-blue-200">
                <span>Arisan Trah · Kas Transparan</span>
                <span className="font-mono-num text-emerald-400 font-semibold">Rp 1.150.000</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features Grid */}
      <section id="fitur" className="mx-auto max-w-6xl px-5 py-16">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#0f2444] sm:text-3xl">
            Satu Ruang Digital untuk Silsilah dan Kebersamaan Keluarga
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Dirancang agar mudah digunakan oleh orang tua, anak, hingga cucu dengan perlindungan
            privasi yang ketat.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: GitBranch,
              title: 'Pohon Silsilah Interaktif',
              desc: 'Visualisasi zoom, geser, mode fokus leluhur/keturunan, validasi anti-siklus, dan ekspor PNG/PDF.',
            },
            {
              icon: Users,
              title: 'Profil & Pencari Hubungan',
              desc: 'Catat biodata lengkap atau perkiraan, saudara otomatis, peringatan duplikat, dan cari hubungan dua anggota.',
            },
            {
              icon: Wallet,
              title: 'Modul Arisan Keluarga',
              desc: 'Kelola peserta, iuran per periode, undian transparan, buku kas terhitung otomatis, dan laporan CSV/PDF.',
            },
            {
              icon: BookOpen,
              title: 'Cerita, Galeri & Audit',
              desc: 'Simpan kenangan berharga, atur peran Owner/Admin/Editor/Viewer, dan pantau setiap perubahan di Log Audit.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-3xl bg-white p-6 border border-blue-100/90 shadow-sm"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#dbeafe] text-[#1d5fd1]">
                <item.icon className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-[#0f2444]">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy & Security Section */}
      <section id="privasi" className="mx-auto max-w-6xl px-5 pb-16">
        <div className="rounded-[32px] bg-[#0f274a] p-8 text-white sm:p-10 grid gap-8 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              <span>Privasi & Tata Kelola Data Keluarga</span>
            </div>
            <h2 className="text-2xl font-extrabold sm:text-3xl [text-wrap:balance]">
              Kendali Penuh di Tangan Keluarga Anda
            </h2>
            <p className="text-sm leading-relaxed text-blue-100/90">
              Data pribadi anggota keluarga tidak pernah dipublikasikan secara otomatis. Pengelola
              menentukan siapa yang dapat melihat, menyunting, atau mencatat transaksi arisan.
            </p>
          </div>
          <div className="lg:col-span-5 space-y-3 text-sm">
            {[
              'Hak akses per pohon: Owner, Admin, Editor, dan Viewer',
              'Tautan publik otomatis menyembunyikan data anggota masih hidup',
              'Setiap koreksi iuran & kas arisan tercatat di Log Audit',
              'Impor/ekspor CSV dan pencadangan data kapan saja',
            ].map((point) => (
              <div key={point} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span className="text-blue-50">{point}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="mx-auto max-w-4xl px-5 pb-20">
        <h2 className="text-2xl font-extrabold text-[#0f2444] text-center">
          Pertanyaan yang Sering Diajukan
        </h2>
        <div className="mt-8 space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl bg-white border border-blue-100 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-[#0f2444] hover:bg-blue-50/40 cursor-pointer"
                >
                  <span>{item.q}</span>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                  )}
                </button>
                {isOpen && (
                  <div className="border-t border-blue-50 px-5 py-4 text-sm leading-relaxed text-slate-600">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-blue-100 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 font-semibold text-[#12305c]">
            <Lock className="h-3.5 w-3.5" />
            <span>AkarKeluarga</span>
            <span className="font-normal text-slate-400">· Dokumentasi Silsilah & Arisan</span>
          </div>
          <p>
            Catatan silsilah merupakan arsip keluarga yang dimasukkan pengguna, bukan verifikasi
            hukum resmi.
          </p>
        </div>
      </footer>
    </div>
  );
}
