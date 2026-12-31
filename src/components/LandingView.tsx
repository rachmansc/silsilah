import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  GitBranch,
  Lock,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { firebaseProjectId, type ParsedAuthError } from '../lib/firebase.ts';
import {
  AmbientGridBackdrop,
  DynamicGlassSurface,
  HudScanOverlay,
  MagneticButton,
  RadarPulseBeacon,
  SPRING_FLUID,
  SPRING_SNAPPY,
  ScrambleText,
  Tilt3DCard,
} from './motion/MotionPrimitives.tsx';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  onSignInRedirect: () => Promise<void>;
  signingIn: boolean;
  authError: ParsedAuthError | null;
}

function GoogleMark({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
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

export function LandingView({
  onSignIn,
  onSignInRedirect,
  signingIn,
  authError,
}: LandingViewProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copiedHost, setCopiedHost] = useState(false);

  const handleCopyDomain = (host: string) => {
    navigator.clipboard.writeText(host);
    setCopiedHost(true);
    setTimeout(() => setCopiedHost(false), 2000);
  };

  return (
    <div className="relative min-h-screen bg-[#f3f7fd] text-[#0f2444]">
      {/* Subtle Ambient Architectural Grid behind page body */}
      <AmbientGridBackdrop variant="light" className="fixed inset-0 z-0 h-full w-full" />

      {/* Top Bar Contract: 3 clean zones with Dynamic Glassmorphism Blur Shift */}
      <DynamicGlassSurface
        tone="light"
        className="sticky top-0 z-30 border-b border-blue-100/80 bg-white/80"
      >
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-5 py-4">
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
          <MagneticButton
            type="button"
            strength={5}
            glowColor="rgba(59, 130, 246, 0.2)"
            onClick={onSignIn}
            disabled={signingIn}
            className="inline-flex items-center gap-2.5 rounded-full bg-white/95 px-4 py-2 text-sm font-bold text-[#0f2444] border border-blue-200 shadow-xs hover:bg-blue-50 transition-all disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GoogleMark className="h-4 w-4 shrink-0" />
            <span>{signingIn ? 'Memproses...' : 'Masuk Google'}</span>
          </MagneticButton>
        </header>
      </DynamicGlassSurface>

      {/* Curved Royal-Blue Hero with Interactive Ambient Particle/Grid Pulse */}
      <section
        id="top"
        className="relative z-10 overflow-hidden rounded-b-[40px] bg-gradient-to-br from-[#163a72] via-[#245cb5] to-[#3c83e4] text-white"
      >
        <AmbientGridBackdrop variant="hero" className="absolute inset-0 h-full w-full" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 bottom-0 h-72 w-72 rounded-full bg-[#0a1d3a]/30 blur-2xl"
        />

        <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 lg:grid-cols-12 lg:py-20">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_FLUID}
            className="lg:col-span-7 space-y-6"
          >
            <p className="text-sm font-medium text-blue-100">
              Platform Silsilah & Arisan Keluarga Digital
            </p>
            <h1 className="max-w-2xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl [text-wrap:balance]">
              <ScrambleText
                text="Jaga Cerita Keluarga, Hubungkan Setiap Generasi."
                durationMs={560}
              />
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-blue-100/95">
              Dokumentasikan pohon silsilah lintas generasi, kenangan, hubungan kekerabatan, hingga
              pencatatan Arisan Keluarga secara rapi, aman, dan dapat dikelola bersama.
            </p>

            {authError && (
              <div className="max-w-xl rounded-2xl bg-[#0b1f3f]/90 border border-amber-300/40 px-4 py-3.5 text-xs text-blue-50 space-y-2.5">
                <p className="leading-relaxed text-amber-200 font-medium">{authError.message}</p>

                {authError.unauthorizedDomain && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleCopyDomain(authError.unauthorizedDomain!)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 font-bold text-white hover:bg-white/25 cursor-pointer"
                    >
                      {copiedHost ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedHost ? 'Domain Tersalin' : `Salin: ${authError.unauthorizedDomain}`}
                    </button>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-500/30"
                    >
                      Buka Firebase Console
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}

                {authError.canUseRedirect && (
                  <button
                    type="button"
                    onClick={onSignInRedirect}
                    disabled={signingIn}
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 font-bold text-[#102b56] hover:bg-blue-50 cursor-pointer"
                  >
                    <GoogleMark className="h-3.5 w-3.5" />
                    Masuk Tanpa Popup (Mode Redirect)
                  </button>
                )}
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              <div className="flex flex-wrap items-center gap-3.5">
                <MagneticButton
                  type="button"
                  strength={7}
                  glowColor="rgba(59, 130, 246, 0.25)"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-3 rounded-full bg-white pl-5 pr-2.5 py-2.5 text-sm font-bold text-[#102b56] shadow-lg shadow-blue-950/25 hover:bg-blue-50 transition-all cursor-pointer disabled:opacity-60"
                >
                  <GoogleMark className="h-5 w-5 shrink-0" />
                  <span>{signingIn ? 'Menghubungkan Akun...' : 'Masuk dengan Google'}</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#102b56] text-white">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </MagneticButton>

                <button
                  type="button"
                  onClick={onSignInRedirect}
                  disabled={signingIn}
                  className="text-xs font-semibold text-blue-100 underline underline-offset-4 hover:text-white cursor-pointer disabled:opacity-60"
                >
                  Popup diblokir? Masuk via Redirect
                </button>
              </div>
              <p className="text-xs text-blue-100/80">
                1 klik dengan akun Google Anda — langsung masuk tanpa perlu membuat kata sandi baru.
              </p>
            </div>
          </motion.div>

          {/* Interactive 3D Tilt Dark Navy Preview Card with HUD Scanline & Radar Pulse */}
          <motion.div
            id="visualisasi"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...SPRING_FLUID, delay: 0.08 }}
            className="lg:col-span-5"
          >
            <Tilt3DCard
              maxTilt={8}
              enableScanline
              glowColor="rgba(124, 192, 255, 0.28)"
              className="rounded-[28px] bg-gradient-to-br from-[#0b1f3f] to-[#173a70] p-6 shadow-2xl shadow-blue-950/40 border border-white/15 backdrop-blur-xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs text-blue-200">Pratinjau Pohon Keluarga</p>
                  <h2 className="text-lg font-bold text-white">Keluarga Besar Santoso</h2>
                </div>
                <span className="inline-flex items-center gap-2 font-mono-num text-xs text-emerald-400 font-semibold">
                  <RadarPulseBeacon color="emerald" size="sm" />
                  <ScrambleText text="3 Generasi · 9 Anggota" durationMs={520} charset="digits" />
                </span>
              </div>

              {/* Clean mini-tree visual with 3D Z-layer depth */}
              <div className="my-5 space-y-4">
                <div className="flex items-center justify-center gap-3">
                  <div className="rounded-xl bg-white/10 backdrop-blur-md px-3.5 py-2 text-center border border-white/15 shadow-sm">
                    <p className="text-xs font-bold text-white">R. Bambang</p>
                    <p className="text-[11px] text-blue-200 font-mono-num">1942–2016</p>
                  </div>
                  <div className="h-0.5 w-6 bg-emerald-400/80" />
                  <div className="rounded-xl bg-white/10 backdrop-blur-md px-3.5 py-2 text-center border border-white/15 shadow-sm">
                    <p className="text-xs font-bold text-white">Hj. Rahmawati</p>
                    <p className="text-[11px] text-emerald-300">Masih Hidup</p>
                  </div>
                </div>

                <div className="mx-auto h-5 w-0.5 bg-blue-300/50" />

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#1d4d97]/75 backdrop-blur-md px-3 py-2 text-center border border-blue-300/25">
                    <p className="text-xs font-bold text-white">Hendra Santoso</p>
                    <p className="text-[11px] text-blue-200">Cabang Jakarta</p>
                  </div>
                  <div className="rounded-xl bg-[#1d4d97]/75 backdrop-blur-md px-3 py-2 text-center border border-blue-300/25">
                    <p className="text-xs font-bold text-white">Siti Nurhaliza</p>
                    <p className="text-[11px] text-blue-200">Cabang Bandung</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  {['Rizki', 'Nadia', 'Fajar'].map((name) => (
                    <div
                      key={name}
                      className="rounded-lg bg-white/8 px-2 py-1.5 text-center border border-white/10"
                    >
                      <p className="text-xs font-semibold text-white">{name}</p>
                      <p className="text-[10px] text-blue-200">Generasi 3</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 text-xs text-blue-200">
                <span>Arisan Trah · Kas Transparan</span>
                <span className="font-mono-num text-emerald-400 font-semibold">
                  <ScrambleText text="Rp 1.150.000" durationMs={560} charset="digits" />
                </span>
              </div>
            </Tilt3DCard>
          </motion.div>
        </div>
      </section>

      {/* Core Features Grid with 3D Tilt & Hover Spotlight */}
      <section id="fitur" className="relative z-10 mx-auto max-w-6xl px-5 py-16">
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
            <Tilt3DCard
              key={item.title}
              maxTilt={6}
              glowColor="rgba(59, 130, 246, 0.16)"
              className="h-full rounded-3xl bg-white/90 backdrop-blur-md p-6 border border-blue-100/90 shadow-sm"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#dbeafe] text-[#1d5fd1]">
                <item.icon className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-[#0f2444]">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
            </Tilt3DCard>
          ))}
        </div>
      </section>

      {/* Privacy & Security Section with Subtle HUD Scanline */}
      <section id="privasi" className="relative z-10 mx-auto max-w-6xl px-5 pb-16">
        <div className="relative overflow-hidden rounded-[32px] bg-[#0f274a] p-8 text-white sm:p-10 grid gap-8 lg:grid-cols-12 items-center shadow-xl shadow-blue-950/15">
          <HudScanOverlay />
          <div className="relative z-10 lg:col-span-7 space-y-4">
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
          <div className="relative z-10 lg:col-span-5 space-y-3 text-sm">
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

      {/* FAQ Section with Spring Physics Accordion */}
      <section id="faq" className="relative z-10 mx-auto max-w-4xl px-5 pb-20">
        <h2 className="text-2xl font-extrabold text-[#0f2444] text-center">
          Pertanyaan yang Sering Diajukan
        </h2>
        <div className="mt-8 space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl bg-white/90 backdrop-blur-sm border border-blue-100 overflow-hidden transition-shadow hover:shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-[#0f2444] hover:bg-blue-50/40 cursor-pointer"
                >
                  <span>{item.q}</span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={SPRING_SNAPPY}
                    className="shrink-0 text-slate-500"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={SPRING_FLUID}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-blue-50 px-5 py-4 text-sm leading-relaxed text-slate-600">
                        {item.a}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-blue-100 bg-white/90 backdrop-blur-md py-8">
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
