import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  Focus,
  Heart,
  List,
  Maximize2,
  Pencil,
  Plus,
  Printer,
  Trash2,
  UserPlus,
  X,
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
import { MagneticButton, SpringModal } from './motion/MotionPrimitives.tsx';

export type QuickRelativeKind = 'parent' | 'partner' | 'child';

export interface QuickAddRelativePayload {
  anchorMemberId: number;
  kind: QuickRelativeKind;
  mode: 'new' | 'existing';
  existingMemberId?: number;
  newMember?: {
    fullName: string;
    gender: string;
    birthDate: string;
    isLiving: boolean;
    branchName: string;
  };
  subtype: string;
  startDate?: string;
  alsoLinkMemberId?: number | null;
}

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
  onQuickAddRelative?: (payload: QuickAddRelativePayload) => Promise<void>;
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
  onQuickAddRelative,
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

  // Inline Quick-Add Relative menu & modal right on the tree canvas
  const [openMenuMemberId, setOpenMenuMemberId] = useState<number | null>(null);
  const [quickAnchor, setQuickAnchor] = useState<FamilyMember | null>(null);
  const [quickKind, setQuickKind] = useState<QuickRelativeKind>('child');
  const [quickMode, setQuickMode] = useState<'new' | 'existing'>('new');
  const [quickExistingId, setQuickExistingId] = useState<string>('');
  const [quickFullName, setQuickFullName] = useState('');
  const [quickGender, setQuickGender] = useState('male');
  const [quickBirthDate, setQuickBirthDate] = useState('');
  const [quickIsLiving, setQuickIsLiving] = useState(true);
  const [quickBranchName, setQuickBranchName] = useState('');
  const [quickSubtype, setQuickSubtype] = useState('biological');
  const [quickStartDate, setQuickStartDate] = useState('');
  const [quickAlsoLink, setQuickAlsoLink] = useState(true);
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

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
    if ((e.target as HTMLElement).closest('button, [data-no-pan]')) return;
    setOpenMenuMemberId(null);
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  // Detect smart companion member for automatic dual-linking (active partner when adding child, or single parent when adding second parent)
  const companionMember = useMemo(() => {
    if (!quickAnchor) return null;
    if (quickKind === 'child') {
      const partnerRel = relationships.find(
        (r) =>
          r.relationshipType === 'partner' &&
          r.subtype !== 'divorced' &&
          (r.fromMemberId === quickAnchor.id || r.toMemberId === quickAnchor.id),
      );
      if (!partnerRel) return null;
      const partnerId =
        partnerRel.fromMemberId === quickAnchor.id
          ? partnerRel.toMemberId
          : partnerRel.fromMemberId;
      return activeMembers.find((m) => m.id === partnerId) ?? null;
    }
    if (quickKind === 'parent') {
      const existingParents = relationships.filter(
        (r) => r.relationshipType === 'parent_child' && r.toMemberId === quickAnchor.id,
      );
      if (existingParents.length === 1) {
        return activeMembers.find((m) => m.id === existingParents[0].fromMemberId) ?? null;
      }
    }
    return null;
  }, [activeMembers, quickAnchor, quickKind, relationships]);

  const existingCandidates = useMemo(() => {
    if (!quickAnchor) return [];
    return activeMembers.filter((m) => m.id !== quickAnchor.id);
  }, [activeMembers, quickAnchor]);

  const openQuickAdd = (member: FamilyMember, kind: QuickRelativeKind) => {
    setOpenMenuMemberId(null);
    setQuickAnchor(member);
    setQuickKind(kind);
    setQuickMode('new');
    setQuickExistingId('');
    setQuickFullName('');
    setQuickGender(
      kind === 'partner'
        ? member.gender === 'male'
          ? 'female'
          : 'male'
        : 'male',
    );
    setQuickBirthDate('');
    setQuickIsLiving(true);
    setQuickBranchName(member.branchName || '');
    setQuickSubtype(kind === 'partner' ? 'married' : 'biological');
    setQuickStartDate('');
    setQuickAlsoLink(true);
    setQuickError(null);
  };

  const switchQuickKind = (nextKind: QuickRelativeKind) => {
    setQuickKind(nextKind);
    setQuickSubtype(nextKind === 'partner' ? 'married' : 'biological');
    setQuickError(null);
  };

  const handleSubmitQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAnchor || !onQuickAddRelative) return;
    if (quickMode === 'new' && !quickFullName.trim()) {
      setQuickError('Nama lengkap anggota baru wajib diisi.');
      return;
    }
    if (quickMode === 'existing' && !quickExistingId) {
      setQuickError('Pilih anggota yang ingin dihubungkan.');
      return;
    }
    setQuickSaving(true);
    setQuickError(null);
    try {
      await onQuickAddRelative({
        anchorMemberId: quickAnchor.id,
        kind: quickKind,
        mode: quickMode,
        existingMemberId: quickMode === 'existing' ? Number(quickExistingId) : undefined,
        newMember:
          quickMode === 'new'
            ? {
                fullName: quickFullName.trim(),
                gender: quickGender,
                birthDate: quickBirthDate.trim(),
                isLiving: quickIsLiving,
                branchName: quickBranchName.trim(),
              }
            : undefined,
        subtype: quickSubtype,
        startDate: quickKind === 'partner' ? quickStartDate.trim() : undefined,
        alsoLinkMemberId: quickAlsoLink && companionMember ? companionMember.id : null,
      });
      setQuickAnchor(null);
    } catch (err) {
      setQuickError(
        err instanceof Error ? err.message : 'Gagal menambahkan anggota dan relasi.',
      );
    } finally {
      setQuickSaving(false);
    }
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

          {/* Member Nodes with Direct Quick-Add Relative (+ Orang Tua / Pasangan / Anak) */}
          {visibleMembers.map((m) => {
            const p = layout.pos.get(m.id);
            if (!p) return null;
            const isFocused = focusMemberId === m.id;
            const menuOpen = openMenuMemberId === m.id;
            return (
              <div
                key={m.id}
                style={{ left: p.x, top: p.y, width: NODE_W, height: NODE_H }}
                className={`absolute ${menuOpen ? 'z-30' : 'z-10 hover:z-20'}`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectMember(m)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMember(m);
                    }
                  }}
                  className={`group flex h-full w-full items-center gap-2.5 rounded-2xl px-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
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

                  {canEdit && onQuickAddRelative ? (
                    <button
                      type="button"
                      data-no-pan="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuMemberId((curr) => (curr === m.id ? null : m.id));
                      }}
                      title={`Tambah orang tua, pasangan, atau anak dari ${m.fullName}`}
                      aria-label={`Tambah kerabat untuk ${m.fullName}`}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition-all cursor-pointer ${
                        menuOpen
                          ? 'bg-[#1d5fd1] text-white shadow-sm rotate-45'
                          : isFocused
                            ? 'bg-white/15 text-white hover:bg-[#2563eb]'
                            : 'bg-[#edf4ff] text-[#1d5fd1] hover:bg-[#1d5fd1] hover:text-white'
                      }`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  ) : (
                    <Eye
                      className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 ${
                        isFocused ? 'text-blue-200' : 'text-slate-400'
                      }`}
                    />
                  )}
                </div>

                {/* Floating Quick-Add Relative Popover anchored to this Member Node */}
                {menuOpen && canEdit && onQuickAddRelative && (
                  <div
                    data-no-pan="true"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-1/2 top-full z-40 mt-2 w-52 -translate-x-1/2 rounded-2xl border border-blue-100 bg-white/95 p-2 shadow-xl shadow-blue-950/15 backdrop-blur-md space-y-1"
                  >
                    <p className="px-2 py-1 text-[10px] font-bold text-slate-400 truncate">
                      Tambah kerabat {m.fullName}
                    </p>
                    <button
                      type="button"
                      onClick={() => openQuickAdd(m, 'parent')}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-[#0f2444] hover:bg-[#edf4ff] hover:text-[#1d5fd1] transition-colors cursor-pointer"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-50 text-[#1d5fd1]">
                        <ArrowUp className="h-3.5 w-3.5" />
                      </span>
                      <span>+ Tambah Orang Tua</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openQuickAdd(m, 'partner')}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-[#0f2444] hover:bg-emerald-50 hover:text-emerald-700 transition-colors cursor-pointer"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                        <Heart className="h-3.5 w-3.5" />
                      </span>
                      <span>+ Tambah Pasangan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openQuickAdd(m, 'child')}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-[#0f2444] hover:bg-sky-50 hover:text-sky-700 transition-colors cursor-pointer"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                        <ArrowDown className="h-3.5 w-3.5" />
                      </span>
                      <span>+ Tambah Anak</span>
                    </button>
                    <div className="border-t border-blue-50 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuMemberId(null);
                          onSelectMember(m);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-50 hover:text-[#0f2444] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Lihat / Edit Profil</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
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
        {canEdit && onQuickAddRelative && (
          <span className="ml-auto text-[11px] font-semibold text-[#1d5fd1]">
            Tip: Klik tombol + pada kartu anggota untuk menambah Orang Tua, Pasangan, atau Anak langsung.
          </span>
        )}
      </div>

      {/* Direct Quick-Add Relative Spring Modal */}
      <SpringModal
        open={Boolean(quickAnchor)}
        onClose={() => {
          if (!quickSaving) setQuickAnchor(null);
        }}
        maxWidthClass="max-w-lg"
      >
        {quickAnchor && (
          <form onSubmit={handleSubmitQuickAdd} className="max-h-[88vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-blue-100 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#edf4ff] text-[#1d5fd1]">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-extrabold text-[#0f2444]">
                    Tambah{' '}
                    {quickKind === 'parent'
                      ? 'Orang Tua'
                      : quickKind === 'partner'
                        ? 'Pasangan'
                        : 'Anak'}
                  </h2>
                  <p className="truncate text-xs text-slate-500">
                    Terhubung langsung dengan <strong className="text-[#0f2444]">{quickAnchor.fullName}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={quickSaving}
                onClick={() => setQuickAnchor(null)}
                aria-label="Tutup form tambah kerabat"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Relation Kind Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#edf4ff] p-1">
              {(
                [
                  { id: 'parent' as const, label: 'Orang Tua', icon: ArrowUp },
                  { id: 'partner' as const, label: 'Pasangan', icon: Heart },
                  { id: 'child' as const, label: 'Anak', icon: ArrowDown },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = quickKind === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchQuickKind(tab.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#143466] text-white shadow-xs'
                        : 'text-[#143466] hover:bg-white/70'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* New Member vs Link Existing Toggle */}
            {existingCandidates.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setQuickMode('new')}
                  className={`rounded-xl px-3 py-1.5 font-bold transition-colors cursor-pointer ${
                    quickMode === 'new'
                      ? 'bg-[#1d5fd1] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Buat Anggota Baru
                </button>
                <button
                  type="button"
                  onClick={() => setQuickMode('existing')}
                  className={`rounded-xl px-3 py-1.5 font-bold transition-colors cursor-pointer ${
                    quickMode === 'existing'
                      ? 'bg-[#1d5fd1] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Pilih Anggota yang Ada
                </button>
              </div>
            )}

            {quickError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {quickError}
              </div>
            )}

            {quickMode === 'new' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    required
                    autoFocus
                    value={quickFullName}
                    onChange={(e) => setQuickFullName(e.target.value)}
                    placeholder={
                      quickKind === 'parent'
                        ? 'Contoh: H. Bambang Santoso'
                        : quickKind === 'partner'
                          ? 'Contoh: Siti Rahmawati'
                          : 'Contoh: Dimas Pratama'
                    }
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Jenis Kelamin
                    </label>
                    <select
                      value={quickGender}
                      onChange={(e) => setQuickGender(e.target.value)}
                      className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    >
                      <option value="male">Laki-laki</option>
                      <option value="female">Perempuan</option>
                      <option value="">Belum diisi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Status Kehidupan
                    </label>
                    <select
                      value={quickIsLiving ? 'living' : 'deceased'}
                      onChange={(e) => setQuickIsLiving(e.target.value === 'living')}
                      className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    >
                      <option value="living">Masih Hidup</option>
                      <option value="deceased">Almarhum / Almarhumah</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Tanggal / Tahun Lahir
                    </label>
                    <input
                      value={quickBirthDate}
                      onChange={(e) => setQuickBirthDate(e.target.value)}
                      placeholder="YYYY atau YYYY-MM-DD"
                      className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Cabang Keluarga
                    </label>
                    <input
                      value={quickBranchName}
                      onChange={(e) => setQuickBranchName(e.target.value)}
                      placeholder="Opsional"
                      className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Pilih Anggota Keluarga *
                </label>
                <select
                  required
                  value={quickExistingId}
                  onChange={(e) => setQuickExistingId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                >
                  <option value="">-- Pilih anggota --</option>
                  {existingCandidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                      {m.birthDate ? ` (${m.birthDate.slice(0, 4)})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Relationship Subtype & Partner Start Date */}
            <div className={`grid gap-3 ${quickKind === 'partner' ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Jenis Hubungan
                </label>
                <select
                  value={quickSubtype}
                  onChange={(e) => setQuickSubtype(e.target.value)}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                >
                  {quickKind === 'partner' ? (
                    <>
                      <option value="married">Menikah</option>
                      <option value="partner">Pasangan</option>
                      <option value="divorced">Bercerai / Berakhir</option>
                    </>
                  ) : (
                    <>
                      <option value="biological">Kandung (Biologis)</option>
                      <option value="adoptive">Adopsi / Angkat</option>
                      <option value="step">Tiri</option>
                      <option value="guardian">Wali / Asuh</option>
                    </>
                  )}
                </select>
              </div>
              {quickKind === 'partner' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tahun / Tanggal Menikah
                  </label>
                  <input
                    value={quickStartDate}
                    onChange={(e) => setQuickStartDate(e.target.value)}
                    placeholder="Contoh: 1998"
                    className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm font-mono-num"
                  />
                </div>
              )}
            </div>

            {/* Smart Auto-Link with Companion Member */}
            {companionMember && (
              <label className="flex items-start gap-2.5 rounded-2xl border border-blue-100 bg-[#f4f8ff] p-3 text-xs text-[#143466] cursor-pointer">
                <input
                  type="checkbox"
                  checked={quickAlsoLink}
                  onChange={(e) => setQuickAlsoLink(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#1d5fd1]"
                />
                <span>
                  {quickKind === 'child' ? (
                    <>
                      Hubungkan juga sebagai anak dari pasangan{' '}
                      <strong>{companionMember.fullName}</strong>
                    </>
                  ) : (
                    <>
                      Hubungkan juga sebagai pasangan dari{' '}
                      <strong>{companionMember.fullName}</strong>
                    </>
                  )}
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2 border-t border-blue-50 pt-3">
              <button
                type="button"
                disabled={quickSaving}
                onClick={() => setQuickAnchor(null)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <MagneticButton
                type="submit"
                strength={4}
                disabled={quickSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d5fd1] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#174eb0] cursor-pointer disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {quickSaving
                  ? 'Menyimpan...'
                  : quickMode === 'new'
                    ? 'Simpan & Hubungkan'
                    : 'Hubungkan Anggota'}
              </MagneticButton>
            </div>
          </form>
        )}
      </SpringModal>
    </div>
  );
}
