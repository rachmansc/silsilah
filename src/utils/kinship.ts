import type { FamilyMember, FamilyRelationship } from '../types/domain.ts';

/**
 * Computes generation depth (1-based) for every member in the family graph.
 * Uses topological propagation on parent_child edges and aligns partners to the same generation.
 */
export function computeGenerations(
  members: FamilyMember[],
  relationships: FamilyRelationship[],
): Map<number, number> {
  const activeMembers = members.filter((m) => !m.archivedAt);
  const parentsMap = new Map<number, number[]>();
  const childrenMap = new Map<number, number[]>();
  const partnersMap = new Map<number, number[]>();

  for (const m of activeMembers) {
    parentsMap.set(m.id, []);
    childrenMap.set(m.id, []);
    partnersMap.set(m.id, []);
  }

  for (const rel of relationships) {
    if (rel.relationshipType === 'parent_child') {
      parentsMap.get(rel.toMemberId)?.push(rel.fromMemberId);
      childrenMap.get(rel.fromMemberId)?.push(rel.toMemberId);
    } else if (rel.relationshipType === 'partner') {
      partnersMap.get(rel.fromMemberId)?.push(rel.toMemberId);
      partnersMap.get(rel.toMemberId)?.push(rel.fromMemberId);
    }
  }

  const level = new Map<number, number>();
  const roots = activeMembers.filter((m) => (parentsMap.get(m.id)?.length ?? 0) === 0);

  // Assign level 1 to roots, then BFS downwards
  const queue: number[] = [];
  for (const r of roots) {
    level.set(r.id, 1);
    queue.push(r.id);
  }

  // Fallback for any disconnected/cyclic nodes
  for (const m of activeMembers) {
    if (!level.has(m.id)) {
      level.set(m.id, 1);
      queue.push(m.id);
    }
  }

  // Propagate parent -> child levels iteratively (max N passes to prevent any infinite loop)
  const maxPasses = Math.max(activeMembers.length + 2, 6);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    for (const rel of relationships) {
      if (rel.relationshipType === 'parent_child') {
        const pLvl = level.get(rel.fromMemberId) ?? 1;
        const cLvl = level.get(rel.toMemberId) ?? 1;
        if (cLvl < pLvl + 1) {
          level.set(rel.toMemberId, pLvl + 1);
          changed = true;
        }
      } else if (rel.relationshipType === 'partner') {
        const aLvl = level.get(rel.fromMemberId) ?? 1;
        const bLvl = level.get(rel.toMemberId) ?? 1;
        const hasAParents = (parentsMap.get(rel.fromMemberId)?.length ?? 0) > 0;
        const hasBParents = (parentsMap.get(rel.toMemberId)?.length ?? 0) > 0;
        if (hasAParents && !hasBParents && bLvl !== aLvl) {
          level.set(rel.toMemberId, aLvl);
          changed = true;
        } else if (hasBParents && !hasAParents && aLvl !== bLvl) {
          level.set(rel.fromMemberId, bLvl);
          changed = true;
        } else if (aLvl !== bLvl) {
          const synced = Math.max(aLvl, bLvl);
          level.set(rel.fromMemberId, synced);
          level.set(rel.toMemberId, synced);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return level;
}

/**
 * Derives siblings automatically from shared parents (per PRD FR-REL-03).
 */
export function getDerivedSiblings(
  memberId: number,
  relationships: FamilyRelationship[],
): { siblingId: number; isHalfSibling: boolean }[] {
  const myParents = new Set(
    relationships
      .filter((r) => r.relationshipType === 'parent_child' && r.toMemberId === memberId)
      .map((r) => r.fromMemberId),
  );
  if (myParents.size === 0) return [];

  const sharedParentCount = new Map<number, number>();
  for (const r of relationships) {
    if (
      r.relationshipType === 'parent_child' &&
      myParents.has(r.fromMemberId) &&
      r.toMemberId !== memberId
    ) {
      sharedParentCount.set(r.toMemberId, (sharedParentCount.get(r.toMemberId) ?? 0) + 1);
    }
  }

  return Array.from(sharedParentCount.entries()).map(([siblingId, count]) => ({
    siblingId,
    isHalfSibling: myParents.size >= 2 && count === 1,
  }));
}

/**
 * Returns ancestors and descendants of a given member for Focus Mode (FR-VIS-04).
 */
export function getLineageIds(
  rootId: number,
  relationships: FamilyRelationship[],
  direction: 'ancestors' | 'descendants' | 'both',
): Set<number> {
  const visited = new Set<number>([rootId]);

  const walk = (start: number, mode: 'up' | 'down') => {
    const queue = [start];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const r of relationships) {
        if (r.relationshipType !== 'parent_child') continue;
        if (mode === 'up' && r.toMemberId === curr && !visited.has(r.fromMemberId)) {
          visited.add(r.fromMemberId);
          queue.push(r.fromMemberId);
        }
        if (mode === 'down' && r.fromMemberId === curr && !visited.has(r.toMemberId)) {
          visited.add(r.toMemberId);
          queue.push(r.toMemberId);
        }
      }
    }
  };

  if (direction === 'ancestors' || direction === 'both') walk(rootId, 'up');
  if (direction === 'descendants' || direction === 'both') walk(rootId, 'down');

  // Include direct partner of the focused root for context
  for (const r of relationships) {
    if (r.relationshipType === 'partner') {
      if (r.fromMemberId === rootId) visited.add(r.toMemberId);
      if (r.toMemberId === rootId) visited.add(r.fromMemberId);
    }
  }

  return visited;
}

/**
 * Finds the kinship relationship between two members in Bahasa Indonesia (FR-SEA-03).
 */
export function findKinshipPath(
  sourceId: number,
  targetId: number,
  members: FamilyMember[],
  relationships: FamilyRelationship[],
): { label: string; steps: string[] } | null {
  if (sourceId === targetId) {
    return { label: 'Orang yang sama', steps: [] };
  }

  const memberById = new Map(members.map((m) => [m.id, m]));
  type Edge = { to: number; dir: 'parent' | 'child' | 'partner'; subtype: string };
  const adj = new Map<number, Edge[]>();

  for (const m of members) adj.set(m.id, []);
  for (const r of relationships) {
    if (r.relationshipType === 'parent_child') {
      adj.get(r.fromMemberId)?.push({ to: r.toMemberId, dir: 'child', subtype: r.subtype });
      adj.get(r.toMemberId)?.push({ to: r.fromMemberId, dir: 'parent', subtype: r.subtype });
    } else if (r.relationshipType === 'partner') {
      adj.get(r.fromMemberId)?.push({ to: r.toMemberId, dir: 'partner', subtype: r.subtype });
      adj.get(r.toMemberId)?.push({ to: r.fromMemberId, dir: 'partner', subtype: r.subtype });
    }
  }

  // BFS for shortest path
  const visited = new Set<number>([sourceId]);
  const parentTrace = new Map<number, { prev: number; edge: Edge }>();
  const queue = [sourceId];

  let found = false;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === targetId) {
      found = true;
      break;
    }
    for (const edge of adj.get(curr) ?? []) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        parentTrace.set(edge.to, { prev: curr, edge });
        queue.push(edge.to);
      }
    }
  }

  if (!found) return null;

  const pathEdges: { from: number; to: number; dir: Edge['dir']; subtype: string }[] = [];
  let cursor = targetId;
  while (cursor !== sourceId) {
    const trace = parentTrace.get(cursor)!;
    pathEdges.unshift({
      from: trace.prev,
      to: cursor,
      dir: trace.edge.dir,
      subtype: trace.edge.subtype,
    });
    cursor = trace.prev;
  }

  const pattern = pathEdges.map((e) => e.dir).join('->');
  const targetMember = memberById.get(targetId);
  const isMale = targetMember?.gender === 'male';
  const isFemale = targetMember?.gender === 'female';

  let label = `Kerabat (${pathEdges.length} langkah relasi)`;
  switch (pattern) {
    case 'parent':
      label = isMale ? 'Ayah' : isFemale ? 'Ibu' : 'Orang Tua';
      break;
    case 'child':
      label = isMale ? 'Anak Laki-laki' : isFemale ? 'Anak Perempuan' : 'Anak';
      break;
    case 'partner':
      label = isMale ? 'Suami / Pasangan' : isFemale ? 'Istri / Pasangan' : 'Pasangan';
      break;
    case 'parent->child':
      label = 'Saudara (Sekandung / Tiri)';
      break;
    case 'parent->parent':
      label = isMale ? 'Kakek' : isFemale ? 'Nenek' : 'Kakek / Nenek';
      break;
    case 'child->child':
      label = 'Cucu';
      break;
    case 'parent->parent->parent':
      label = 'Buyut (Leluhur Generasi ke-3)';
      break;
    case 'child->child->child':
      label = 'Cicit';
      break;
    case 'parent->parent->child':
      label = isMale ? 'Paman' : isFemale ? 'Bibi / Tante' : 'Paman / Bibi';
      break;
    case 'parent->child->child':
      label = 'Keponakan';
      break;
    case 'parent->parent->child->child':
      label = 'Sepupu';
      break;
    case 'partner->parent':
      label = isMale ? 'Ayah Mertua' : isFemale ? 'Ibu Mertua' : 'Mertua';
      break;
    case 'child->partner':
      label = 'Menantu';
      break;
    case 'partner->parent->child':
    case 'parent->child->partner':
      label = 'Saudara Ipar';
      break;
  }

  const steps = pathEdges.map((e) => {
    const fromName = memberById.get(e.from)?.fullName ?? `#${e.from}`;
    const toName = memberById.get(e.to)?.fullName ?? `#${e.to}`;
    const verb =
      e.dir === 'parent'
        ? 'memiliki orang tua'
        : e.dir === 'child'
          ? 'memiliki anak'
          : 'berpasangan dengan';
    return `${fromName} ${verb} ${toName}`;
  });

  return { label, steps };
}

export function formatLifespan(
  member: Pick<
    FamilyMember,
    'birthDate' | 'deathDate' | 'isLiving' | 'birthDateIsEstimated' | 'deathDateIsEstimated'
  >,
  hideLivingDetails = false,
): string {
  if (member.isLiving && hideLivingDetails) {
    return 'Masih Hidup (Privasi Aktif)';
  }
  const birthYear = member.birthDate ? member.birthDate.slice(0, 4) : '';
  const deathYear = member.deathDate ? member.deathDate.slice(0, 4) : '';
  const bPrefix = member.birthDateIsEstimated && birthYear ? '±' : '';
  const dPrefix = member.deathDateIsEstimated && deathYear ? '±' : '';

  if (member.isLiving) {
    return birthYear ? `Lahir ${bPrefix}${birthYear} · Masih Hidup` : 'Masih Hidup';
  }
  if (birthYear && deathYear) {
    return `${bPrefix}${birthYear} – ${dPrefix}${deathYear}`;
  }
  if (deathYear) {
    return `Wafat ${dPrefix}${deathYear}`;
  }
  return birthYear ? `${bPrefix}${birthYear} – Wafat` : 'Telah Wafat';
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export const SUBTYPE_LABELS: Record<string, string> = {
  biological: 'Biologis',
  adoptive: 'Adopsi',
  step: 'Tiri',
  guardian: 'Wali',
  married: 'Menikah',
  divorced: 'Bercerai',
  other: 'Lainnya',
};
