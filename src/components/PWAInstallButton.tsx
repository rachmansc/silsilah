import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'sidebar' | 'settings';
  showGuideFallback?: boolean;
}

export function PWAInstallButton({
  variant = 'hero',
  showGuideFallback = false,
}: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="flex items-center gap-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>Aplikasi AkarKeluarga sudah terpasang di perangkat ini.</span>
        </div>
      );
    }
    return null;
  }

  if (!canInstall && !isIOS && !showGuideFallback) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
    } else {
      setGuideOpen(true);
    }
  };

  return (
    <>
      {variant === 'hero' && (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Pasang AkarKeluarga di ponsel"
          title="Pasang aplikasi AkarKeluarga di ponsel"
          className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-white/15 px-3 text-xs font-bold text-white backdrop-blur-md border border-white/20 hover:bg-white/25 transition-colors cursor-pointer"
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Pasang App</span>
        </button>
      )}

      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={handleClick}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#edf4ff] border border-blue-100 py-2 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] transition-colors cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 text-[#1d5fd1]" />
          <span>Pasang Aplikasi (PWA)</span>
        </button>
      )}

      {variant === 'settings' && (
        <div className="rounded-2xl bg-[#f4f8ff] border border-blue-100 p-4 space-y-2.5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1d5fd1] text-white">
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold text-[#0f2444]">
                Pasang di Ponsel (PWA Mobile)
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Tambahkan AkarKeluarga ke layar utama ponsel Android atau iPhone agar bisa dibuka
                layar penuh seperti aplikasi native dan lebih cepat diakses.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#163a72] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0e264c] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {canInstall ? 'Pasang Sekarang ke Layar Utama' : 'Lihat Panduan Pasang di Ponsel'}
            </span>
          </button>
        </div>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#081733]/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Panduan pemasangan aplikasi di ponsel"
          onClick={() => setGuideOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white p-6 text-[#0f2444] shadow-2xl border border-blue-100 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
                  <Smartphone className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold">Pasang AkarKeluarga di Ponsel</h3>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Tutup panduan pemasangan"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-600 leading-relaxed list-decimal pl-4">
                <li>
                  Buka aplikasi ini menggunakan browser <strong>Safari</strong> di iPhone/iPad.
                </li>
                <li>
                  Ketuk tombol{' '}
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 font-bold text-[#1d5fd1]">
                    <Share className="h-3 w-3" /> Bagikan (Share)
                  </span>{' '}
                  di bagian bawah layar.
                </li>
                <li>
                  Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk{' '}
                  <strong>Tambah</strong>.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                <div className="rounded-2xl bg-[#f4f8ff] p-3 space-y-1">
                  <p className="font-extrabold text-[#143466]">Android (Chrome / Edge)</p>
                  <p>
                    Ketuk ikon menu <strong>⋮</strong> di pojok kanan atas browser, lalu pilih{' '}
                    <strong>Tambahkan ke layar utama</strong> atau <strong>Instal aplikasi</strong>.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f4f8ff] p-3 space-y-1">
                  <p className="font-extrabold text-[#143466]">iPhone / iPad (Safari)</p>
                  <p>
                    Ketuk ikon <strong>Bagikan (Share)</strong> di bar bawah Safari, lalu pilih{' '}
                    <strong>Tambahkan ke Layar Utama</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full rounded-xl bg-[#1d5fd1] py-2.5 text-xs font-bold text-white hover:bg-[#164bb0] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
