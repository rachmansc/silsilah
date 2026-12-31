import { useEffect, useState } from 'react';
import { ArrowLeft, Lock, ShieldCheck, Users } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { PublicTreePayload } from '../types/domain.ts';
import { computeGenerations, formatLifespan, getInitials } from '../utils/kinship.ts';

interface PublicTreeViewProps {
  shareToken: string;
  onExitPublic: () => void;
}

export function PublicTreeView({ shareToken, onExitPublic }: PublicTreeViewProps) {
  const [data, setData] = useState<PublicTreePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getPublicTree(shareToken)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat tautan berbagi.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareToken]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f3f7fd] p-6">
        <div className="rounded-3xl bg-white px-8 py-6 text-sm font-medium text-slate-600 shadow-sm border border-blue-100">
          Memuat silsilah keluarga berbagi...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f3f7fd] p-6">
        <div className="max-w-md rounded-3xl bg-white p-8 text-center shadow-sm border border-blue-100 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-[#0f2444]">Tautan Tidak Tersedia</h1>
          <p className="text-sm text-slate-600">{error ?? 'Tautan tidak ditemukan.'}</p>
          <button
            type="button"
            onClick={onExitPublic}
            className="inline-flex items-center gap-2 rounded-full bg-[#1d5fd1] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Beranda
          </button>
        </div>
      </div>
    );
  }

  const genMap = computeGenerations(data.members, data.relationships);
  const grouped = new Map<number, typeof data.members>();
  for (const m of data.members) {
    const g = genMap.get(m.id) ?? 1;
    const arr = grouped.get(g) ?? [];
    arr.push(m);
    grouped.set(g, arr);
  }
  const sortedGens = Array.from(grouped.keys()).sort((a, b) => a - b);

  return (
    <div className="min-h-screen bg-[#f3f7fd] pb-16">
      <div className="rounded-b-[36px] bg-gradient-to-br from-[#163a72] via-[#245cb5] to-[#3c83e4] px-5 py-8 text-white">
        <div className="mx-auto max-w-5xl space-y-4">
          <button
            type="button"
            onClick={onExitPublic}
            className="inline-flex items-center gap-2 text-xs font-semibold text-blue-100 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Buka Aplikasi AkarKeluarga
          </button>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-blue-200">Tampilan Berbagi Terbatas</p>
              <h1 className="text-2xl font-extrabold sm:text-3xl">{data.tree.name}</h1>
              {data.tree.description && (
                <p className="mt-1 max-w-2xl text-sm text-blue-100">{data.tree.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-emerald-200">
              <ShieldCheck className="h-4 w-4" />
              <span>Data sensitif anggota yang masih hidup dilindungi</span>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-5 pt-8 space-y-8">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Users className="h-4 w-4 text-[#1d5fd1]" />
          <span className="font-semibold text-[#0f2444]">{data.members.length} Anggota</span>
          <span>·</span>
          <span>{sortedGens.length} Generasi</span>
        </div>

        {sortedGens.map((gen) => (
          <section key={gen} className="space-y-3">
            <h2 className="text-sm font-bold text-[#143466]">Generasi {gen}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(grouped.get(gen) ?? []).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-3.5 rounded-2xl bg-white p-4 border border-blue-100 shadow-sm"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#dbeafe] font-bold text-sm text-[#163a72]">
                    {getInitials(m.fullName)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#0f2444]">{m.fullName}</p>
                    <p className="truncate text-xs text-slate-500">
                      {formatLifespan(m, true)}
                      {m.branchName ? ` · ${m.branchName}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
