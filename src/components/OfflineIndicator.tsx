import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall.ts';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed top-3 left-1/2 z-[65] -translate-x-1/2 flex items-center gap-2 rounded-full bg-[#0f2444] px-4 py-2 text-xs font-bold text-amber-200 shadow-lg border border-amber-400/30"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
      <span>Mode Offline — Data yang sudah tersimpan tetap bisa dilihat</span>
    </div>
  );
}
