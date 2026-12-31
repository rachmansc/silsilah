import { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  Focus,
  List,
  Maximize2,
  Pencil,
  Plus,
  Printer,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FamilyMember, FamilyRelationship, TreeRole } from '../types/domain.ts';
import {
  SUBTYPE_LABELS,
  computeGenerations,
  formatLifespan,
  getInitials,
  getLineageIds,
} from '../utils/kinship.ts';

interface FamilyTreeCanvasProps {
  treeName: string;
  role: TreeRole;
  members: FamilyMember[];
  relationships: FamilyRelationship[];
  privacyMaskLiving: boolean;
  onSelectMember: (member: FamilyMember) => void;
  onOpenAddMember: () => void;
  onOpenAddRelationship: () => void;
  onSwitchToList: () => void;
  onEditTree?: () => void;
  onDeleteTree?: () => void;
}

const NODE_W = 204;
const NODE_H = 88;
const COL_GAP = 42;
const ROW_GAP = 104;
const PAD_X = 64;
const PAD_Y = 56;

export function FamilyTreeCanvas({
  treeName,
  role,
  members,
  relationships,
  privacyMaskLiving,
  onSelectMember,
  onOpenAddMember,
  onOpenAddRelationship,
  onSwitchToList,
  onEditTree,
  onDeleteTree,
}: FamilyTreeCanvasProps) {
  const canEdit = role !== 'viewer';
  const canManageTree = role === 'owner' || role === 'admin';
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [focusMemberId, setFocusMemberId] = useState<number | null>(null);
  const [focusMode, setFocusMode] = useState<'both' | 'ancestors' | 'descendants'>('both');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [genFilter, setGenFilter] = useState<string>('all');

  const activeMembers = useMemo(() => members.filter((m) => !m.archivedAt), [members]);

  const genMap = useMemo(
    () => computeGenerations(activeMembers, relationships),
    [activeMembers, relationships],
  );

  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const m of activeMembers) {
      if (m.branchName.trim()) set.add(m.branchName.trim());
    }
    return Array.from(set).sort();
  }, [activeMembers]);

  const allGenerations = useMemo(() => {
    const set = new Set<number>();
    for (const m of activeMembers) set.add(genMap.get(m.id) ?? 1);
    return Array.from(set).sort((a, b) => a - b);
  }, [activeMembers, genMap]);

  const visibleMembers = useMemo(() => {
    let list = activeMembers;
    if (focusMemberId !== null) {
      const lineage = getLineageIds(focusMemberId, relationships, focusMode);
      list = list.filter((m) => lineage.has(m.id));
    }
    if (branchFilter !== 'all') {
      list = list.filter((m) => m.branchName === branchFilter);
    }
    if (genFilter !== 'all') {
      const targetGen = Number(genFilter);
      list = list.filter((m) => (genMap.get(m.id) ?? 1) === targetGen);
    }
    return list;
  }, [activeMembers, branchFilter, focusMemberId, focusMode, genFilter, genMap, relationships]);

  // Compute clean generation-row layout placing partners adjacent to each other
  const layout = useMemo(() => {
    const visibleIds = new Set(visibleMembers.map((m) => m.id));
    const partnerLookup = new Map<number, number[]>();
    for (const r of relationships) {
      if (r.relationshipType === 'partner' && visibleIds.has(r.fromMemberId) && visibleIds.has(r.toMemberId)) {
        partnerLookup.set(r.fromMemberId, [...(partnerLookup.get(r.fromMemberId) ?? []), r.toMemberId]);
        partnerLookup.set(r.toMemberId, [...(partnerLookup.get(r.toMemberId) ?? []), r.fromMemberId]);
      }
    }

    const rows = new Map<number, FamilyMember[]>();
    for (const m of visibleMembers) {
      const g = genMap.get(m.id) ?? 1;
      const arr = rows.get(g) ?? [];
      arr.push(m);
      rows.set(g, arr);
    }

    const sortedGens = Array.from(rows.keys()).sort((a, b) => a - b);
    const orderedRows = new Map<number, FamilyMember[]>();
    let maxCols = 1;

    for (const g of sortedGens) {
      const membersInGen = rows.get(g) ?? [];
      const placed = new Set<number>();
      const ordered: FamilyMember[] = [];
      const byId = new Map(membersInGen.map((m) => [m.id, m]));

      for (const m of membersInGen) {
        if (placed.has(m.id)) continue;
        ordered.push(m);
        placed.add(m.id);
        for (const pId of partnerLookup.get(m.id) ?? []) {
          if (!placed.has(pId) && byId.has(pId)) {
            ordered.push(byId.get(pId)!);
            placed.add(pId);
          }
        }
      }
      orderedRows.set(g, ordered);
      if (ordered.length > maxCols) maxCols = ordered.length;
    }

    const totalW = Math.max(820, maxCols * (NODE_W + COL_GAP) - COL_GAP + PAD_X * 2);
    const totalH = Math.max(460, sortedGens.length * (NODE_H + ROW_GAP) - ROW_GAP + PAD_Y * 2);

    const pos = new Map<number, { x: number; y: number; gen: number }>();
    sortedGens.forEach((g, rowIdx) => {
      const rowMembers = orderedRows.get(g) ?? [];
      const rowW = rowMembers.length * NODE_W + Math.max(0, rowMembers.length - 1) * COL_GAP;
      const startX = (totalW - rowW) / 2;
      const y = PAD_Y + rowIdx * (NODE_H + ROW_GAP);
      rowMembers.forEach((m, colIdx) => {
        pos.set(m.id, {
          x: startX + colIdx * (NODE_W + COL_GAP),
          y,
          gen: g,
        });
      });
    });

    const visibleRels = relationships.filter(
      (r) => pos.has(r.fromMemberId) && pos.has(r.toMemberId),
    );

    return { pos, totalW, totalH, sortedGens, visibleRels };
  }, [genMap, relationships, visibleMembers]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setPan({
      x: dragStart.current.panX + (e.clientX - dragStart.current.x),
      y: dragStart.current.panY + (e.clientY - dragStart.current.y),
    });
  };

  const handlePointerUp = () => setDragging(false);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Export interactive family tree to high-res PNG image (FR-VIS-08)
  const exportPng = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = layout.totalW * scale;
    canvas.height = (layout.totalH + 64) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#f3f7fd';
    ctx.fillRect(0, 0, layout.totalW, layout.totalH + 64);

    // Header
    ctx.fillStyle = '#0f2444';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Silsilah ${treeName}`, 32, 36);
    ctx.fillStyle = '#475569';
    ctx.font = '12px sans-serif';
    ctx.fillText(
      `Diekspor dari AkarKeluarga · ${visibleMembers.length} anggota · ${layout.sortedGens.length} generasi`,
      32,
      54,
    );

    const offsetY = 56;

    // Draw edges
    for (const r of layout.visibleRels) {
      const a = layout.pos.get(r.fromMemberId);
      const b = layout.pos.get(r.toMemberId);
      if (!a || !b) continue;
      ctx.save();
      if (r.relationshipType === 'partner') {
        ctx.strokeStyle = r.subtype === 'divorced' ? '#94a3b8' : '#16a34a';
        ctx.lineWidth = 2.5;
        if (r.subtype === 'divorced') ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x + NODE_W / 2, a.y + NODE_H / 2 + offsetY);
        ctx.lineTo(b.x + NODE_W / 2, b.y + NODE_H / 2 + offsetY);
        ctx.stroke();
      } else {
        ctx.strokeStyle =
          r.subtype === 'adoptive'
            ? '#0d9488'
            : r.subtype === 'step'
              ? '#d97706'
              : r.subtype === 'guardian'
                ? '#6366f1'
                : '#1d4ed8';
        ctx.lineWidth = 2;
        if (r.subtype === 'adoptive') ctx.setLineDash([6, 4]);
        if (r.subtype === 'step') ctx.setLineDash([2, 4]);
        const sx = a.x + NODE_W / 2;
        const sy = a.y + NODE_H + offsetY;
        const tx = b.x + NODE_W / 2;
        const ty = b.y + offsetY;
        const midY = (sy + ty) / 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, midY);
        ctx.lineTo(tx, midY);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw nodes
    for (const m of visibleMembers) {
      const p = layout.pos.get(m.id);
      if (!p) continue;
      const x = p.x;
      const y = p.y + offsetY;
      ctx.fillStyle = m.isLiving ? '#ffffff' : '#f1f5f9';
      ctx.strokeStyle = m.isLiving ? '#2563eb' : '#64748b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, NODE_W, NODE_H, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f2444';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(m.fullName.slice(0, 24), x + 14, y + 32);

      ctx.fillStyle = '#475569';
      ctx.font = '11px sans-serif';
      ctx.fillText(formatLifespan(m, privacyMaskLiving).slice(0, 28), x + 14, y + 52);

      ctx.fillStyle = '#1d4ed8';
      ctx.font = '10px sans-serif';
      ctx.fillText(`Generasi ${p.gen}${m.branchName ? ` · ${m.branchName}` : ''}`, x + 14, y + 70);
    }

    const link = document.createElement('a');
    link.download = `silsilah-${treeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  if (activeMembers.length === 0) {
    return (
      <div className="rounded-3xl bg-white p-10 text-center border border-blue-100 shadow-sm space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#dbeafe] text-[#1d5fd1]">
          <Plus className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-extrabold text-[#0f2444]">Pohon Silsilah Masih Kosong</h2>
        <p className="mx-auto max-w-md text-sm text-slate-600">
          Mulai dengan menambahkan anggota pertama (misalnya kakek/nenek atau orang tua), lalu
          hubungkan dengan pasangan dan anak-anaknya.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {canEdit && (
            <button
              type="button"
              onClick={onOpenAddMember}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1d5fd1] px-5 py-3 text-sm font-bold text-white hover:bg-[#174eb0] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Tambah Anggota Pertama
            </button>
          )}
          {canManageTree && onEditTree && (
            <button
              type="button"
              onClick={onEditTree}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#edf4ff] px-4 py-3 text-sm font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer"
            >
              <Pencil className="h-4 w-4" />
              Edit Pohon
            </button>
          )}
          {role === 'owner' && onDeleteTree && (
            <button
              type="button"
              onClick={onDeleteTree}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Hapus Pohon
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="no-print flex flex-col gap-3 rounded-3xl bg-white p-4 border border-blue-100 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-xl bg-[#edf4ff] p-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
              aria-label="Perkecil pohon"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#143466] hover:bg-white cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="px-2 font-mono-num text-xs font-bold text-[#143466]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
              aria-label="Perbesar pohon"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#143466] hover:bg-white cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              title="Pusatkan tampilan"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#143466] hover:bg-white cursor-pointer"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          {/* Focus Member Selector (FR-VIS-04) */}
          <select
            value={focusMemberId ?? ''}
            onChange={(e) => setFocusMemberId(e.target.value ? Number(e.target.value) : null)}
            className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
          >
            <option value="">Mode Fokus: Semua Pohon</option>
            {activeMembers.map((m) => (
              <option key={m.id} value={m.id}>
                Fokus: {m.fullName}
              </option>
            ))}
          </select>

          {focusMemberId !== null && (
            <select
              value={focusMode}
              onChange={(e) =>
                setFocusMode(e.target.value as 'both' | 'ancestors' | 'descendants')
              }
              className="h-10 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-[#143466]"
            >
              <option value="both">Leluhur & Keturunan</option>
              <option value="ancestors">Leluhur Saja</option>
              <option value="descendants">Keturunan Saja</option>
            </select>
          )}

          {branches.length > 0 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
            >
              <option value="all">Semua Cabang</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}

          <select
            value={genFilter}
            onChange={(e) => setGenFilter(e.target.value)}
            className="h-10 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-xs font-semibold text-[#0f2444]"
          >
            <option value="all">Semua Generasi</option>
            {allGenerations.map((g) => (
              <option key={g} value={String(g)}>
                Generasi {g}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSwitchToList}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#edf4ff] px-3.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap"
          >
            <List className="h-4 w-4" />
            Daftar
          </button>
          <button
            type="button"
            onClick={exportPng}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#edf4ff] px-3.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            PNG
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#edf4ff] px-3.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Cetak / PDF
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={onOpenAddRelationship}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#163a72] px-3.5 text-xs font-bold text-white hover:bg-[#0f2954] cursor-pointer whitespace-nowrap"
              >
                <Focus className="h-4 w-4" />
                Hubungkan
              </button>
              <button
                type="button"
                onClick={onOpenAddMember}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#2563eb] px-3.5 text-xs font-bold text-white hover:bg-[#1d4ed8] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Anggota
              </button>
            </>
          )}
          {canManageTree && onEditTree && (
            <button
              type="button"
              onClick={onEditTree}
              title="Edit Pohon Silsilah"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#edf4ff] px-3.5 text-xs font-bold text-[#143466] hover:bg-[#dce9ff] cursor-pointer whitespace-nowrap"
            >
              <Pencil className="h-4 w-4" />
              Edit Pohon
            </button>
          )}
          {role === 'owner' && onDeleteTree && (
            <button
              type="button"
              onClick={onDeleteTree}
              title="Hapus Pohon Silsilah"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Hapus Pohon
            </button>
          )}
        </div>
      </div>

      {/* Interactive Pan/Zoom Canvas */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`relative h-[540px] w-full overflow-hidden rounded-3xl border border-blue-100 bg-[#f7faff] select-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{
          backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'top center',
            width: layout.totalW,
            height: layout.totalH,
          }}
          className="relative mx-auto transition-transform duration-75"
        >
          {/* SVG Connectors */}
          <svg
            width={layout.totalW}
            height={layout.totalH}
            className="pointer-events-none absolute inset-0"
          >
            {layout.visibleRels.map((r) => {
              const a = layout.pos.get(r.fromMemberId);
              const b = layout.pos.get(r.toMemberId);
              if (!a || !b) return null;

              if (r.relationshipType === 'partner') {
                const x1 = a.x < b.x ? a.x + NODE_W : a.x;
                const x2 = a.x < b.x ? b.x : b.x + NODE_W;
                const y1 = a.y + NODE_H / 2;
                const y2 = b.y + NODE_H / 2;
                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2;
                return (
                  <g key={r.id}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={r.subtype === 'divorced' ? '#94a3b8' : '#16a34a'}
                      strokeWidth={3}
                      strokeDasharray={r.subtype === 'divorced' ? '6 4' : undefined}
                    />
                    <rect
                      x={midX - 24}
                      y={midY - 9}
                      width={48}
                      height={18}
                      rx={6}
                      fill="#ffffff"
                      stroke={r.subtype === 'divorced' ? '#94a3b8' : '#16a34a'}
                      strokeWidth={1}
                    />
                    <text
                      x={midX}
                      y={midY + 3.5}
                      textAnchor="middle"
                      fontSize={9}
                      fontWeight={700}
                      fill={r.subtype === 'divorced' ? '#64748b' : '#15803d'}
                    >
                      {r.startDate ? r.startDate.slice(0, 4) : SUBTYPE_LABELS[r.subtype] ?? 'Pasangan'}
                    </text>
                  </g>
                );
              }

              const sx = a.x + NODE_W / 2;
              const sy = a.y + NODE_H;
              const tx = b.x + NODE_W / 2;
              const ty = b.y;
              const midY = sy + (ty - sy) / 2;

              const stroke =
                r.subtype === 'adoptive'
                  ? '#0d9488'
                  : r.subtype === 'step'
                    ? '#d97706'
                    : r.subtype === 'guardian'
                      ? '#6366f1'
                      : '#2563eb';
              const dash =
                r.subtype === 'adoptive'
                  ? '7 4'
                  : r.subtype === 'step'
                    ? '3 4'
                    : r.subtype === 'guardian'
                      ? '10 3 2 3'
                      : undefined;

              return (
                <g key={r.id}>
                  <path
                    d={`M ${sx} ${sy} L ${sx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={2.2}
                    strokeDasharray={dash}
                  />
                  {r.subtype !== 'biological' && (
                    <text
                      x={(sx + tx) / 2}
                      y={midY - 5}
                      textAnchor="middle"
                      fontSize={9}
                      fontWeight={700}
                      fill={stroke}
                    >
                      {SUBTYPE_LABELS[r.subtype] ?? r.subtype}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Generation labels on left gutter */}
          {layout.sortedGens.map((gen, idx) => (
            <div
              key={`gen-label-${gen}`}
              style={{ top: PAD_Y + idx * (NODE_H + ROW_GAP) + 32, left: 10 }}
              className="pointer-events-none absolute text-[11px] font-bold text-slate-400"
            >
              G{gen}
            </div>
          ))}

          {/* Member Nodes */}
          {visibleMembers.map((m) => {
            const p = layout.pos.get(m.id);
            if (!p) return null;
            const isFocused = focusMemberId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMember(m)}
                style={{ left: p.x, top: p.y, width: NODE_W, height: NODE_H }}
                className={`group absolute flex items-center gap-3 rounded-2xl px-3.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                  isFocused
                    ? 'bg-[#0f274a] text-white ring-2 ring-[#3b82f6] shadow-lg'
                    : m.isLiving
                      ? 'bg-white text-[#0f2444] border border-blue-200/90 shadow-xs'
                      : 'bg-[#f1f5fb] text-[#1e293b] border border-slate-300/90'
                }`}
              >
                {m.profilePhotoUrl ? (
                  <img
                    src={m.profilePhotoUrl}
                    alt={m.fullName}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-blue-100"
                  />
                ) : (
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                      isFocused
                        ? 'bg-[#2563eb] text-white'
                        : m.gender === 'female'
                          ? 'bg-sky-100 text-[#144380]'
                          : 'bg-[#dce9ff] text-[#102d59]'
                    }`}
                  >
                    {getInitials(m.fullName)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold">{m.fullName}</p>
                  <p
                    className={`mt-0.5 truncate text-[11px] font-mono-num ${
                      isFocused ? 'text-blue-200' : 'text-slate-500'
                    }`}
                  >
                    {formatLifespan(m, privacyMaskLiving)}
                  </p>
                  <p
                    className={`mt-1 truncate text-[10px] font-semibold ${
                      isFocused ? 'text-emerald-300' : 'text-[#1d5fd1]'
                    }`}
                  >
                    Gen {p.gen}
                    {m.branchName ? ` · ${m.branchName}` : ''}
                    {m.dataStatus === 'estimated'
                      ? ' · Perkiraan'
                      : m.dataStatus === 'unknown'
                        ? ' · Belum lengkap'
                        : ''}
                  </p>
                </div>
                <Eye
                  className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 ${
                    isFocused ? 'text-blue-200' : 'text-slate-400'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Accessible Relationship Legend (FR-VIS-07: Line Style + Label, not color alone) */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-white px-4 py-3 text-xs text-slate-600 border border-blue-100">
        <span className="font-bold text-[#0f2444]">Legenda Relasi:</span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 bg-[#2563eb]" />
          <span>Orang Tua–Anak (Biologis)</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 border-t-2 border-dashed border-[#0d9488]" />
          <span>Adopsi</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 border-t-2 border-dotted border-[#d97706]" />
          <span>Tiri</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 bg-[#16a34a]" />
          <span>Pasangan (Menikah)</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-6 border-t-2 border-dashed border-slate-400" />
          <span>Pasangan (Berakhir)</span>
        </span>
      </div>
    </div>
  );
}
