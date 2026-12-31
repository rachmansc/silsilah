import type {
  ArisanCashTransaction,
  ArisanMember,
  ArisanPayment,
  ArisanPeriod,
  FamilyMember,
} from '../types/domain.ts';

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  let str = val === null || val === undefined ? '' : String(val);
  // Prevent CSV formula injection when opened in Excel/Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob(['\uFEFF' + content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const MEMBER_CSV_HEADERS = [
  'full_name',
  'nickname',
  'gender',
  'birth_date',
  'birth_date_is_estimated',
  'death_date',
  'is_living',
  'birth_place',
  'residence',
  'occupation',
  'education',
  'branch_name',
  'privacy_level',
  'biography',
];

export function generateMemberCsvTemplate(): string {
  const exampleRows = [
    [
      'Raden Bambang Santoso',
      'Mbah Bambang',
      'male',
      '1945-08-17',
      'false',
      '2018-04-12',
      'false',
      'Yogyakarta',
      'Sleman',
      'Pensiunan Guru',
      'IKIP Yogyakarta',
      'Cabang Utama',
      'family',
      'Pendiri keluarga besar Santoso di Yogyakarta.',
    ],
    [
      'Siti Aminah',
      'Bu Aminah',
      'female',
      '1972-03-20',
      'false',
      '',
      'true',
      'Yogyakarta',
      'Bandung',
      'Wiraswasta',
      'S1 Ekonomi',
      'Cabang Bandung',
      'family',
      'Anak pertama dari keluarga besar.',
    ],
  ];
  return [
    MEMBER_CSV_HEADERS.join(','),
    ...exampleRows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
}

export function exportMembersToCsv(members: FamilyMember[], maskLiving = false): string {
  const rows = members.map((m) => [
    m.fullName,
    m.nickname,
    m.gender,
    m.isLiving && maskLiving ? '' : m.birthDate,
    m.birthDateIsEstimated,
    m.deathDate,
    m.isLiving,
    m.birthPlace,
    m.isLiving && maskLiving ? '' : m.residence,
    m.occupation,
    m.education,
    m.branchName,
    m.privacyLevel,
    m.isLiving && maskLiving ? '' : m.biography,
  ]);
  return [
    MEMBER_CSV_HEADERS.join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
}

export interface ParsedCsvMemberRow {
  rowNumber: number;
  fullName: string;
  nickname: string;
  gender: string;
  birthDate: string;
  birthDateIsEstimated: boolean;
  deathDate: string;
  isLiving: boolean;
  birthPlace: string;
  residence: string;
  occupation: string;
  education: string;
  branchName: string;
  privacyLevel: 'public' | 'family' | 'private';
  biography: string;
  warnings: string[];
  errors: string[];
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

export function parseMembersCsv(
  rawText: string,
  existingMembers: FamilyMember[],
): ParsedCsvMemberRow[] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const lines = parseCsvLines(cleaned);
  if (lines.length < 2) return [];

  const headerMap = new Map<string, number>();
  lines[0].forEach((h, idx) => headerMap.set(h.toLowerCase().trim(), idx));

  const getCol = (cols: string[], name: string) => {
    const idx = headerMap.get(name);
    return idx !== undefined ? (cols[idx] ?? '').trim() : '';
  };

  return lines.slice(1).map((cols, idx) => {
    const fullName = getCol(cols, 'full_name') || cols[0] || '';
    const nickname = getCol(cols, 'nickname');
    const genderRaw = getCol(cols, 'gender').toLowerCase();
    const gender = ['male', 'female', 'other'].includes(genderRaw)
      ? genderRaw
      : genderRaw === 'laki-laki' || genderRaw === 'l'
        ? 'male'
        : genderRaw === 'perempuan' || genderRaw === 'p'
          ? 'female'
          : '';
    const birthDate = getCol(cols, 'birth_date');
    const birthDateIsEstimated = getCol(cols, 'birth_date_is_estimated').toLowerCase() === 'true';
    const deathDate = getCol(cols, 'death_date');
    const isLivingRaw = getCol(cols, 'is_living').toLowerCase();
    const isLiving = deathDate ? false : isLivingRaw !== 'false';
    const birthPlace = getCol(cols, 'birth_place');
    const residence = getCol(cols, 'residence');
    const occupation = getCol(cols, 'occupation');
    const education = getCol(cols, 'education');
    const branchName = getCol(cols, 'branch_name');
    const privRaw = getCol(cols, 'privacy_level').toLowerCase();
    const privacyLevel: 'public' | 'family' | 'private' =
      privRaw === 'public' || privRaw === 'private' ? privRaw : 'family';
    const biography = getCol(cols, 'biography');

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!fullName) {
      errors.push('Nama lengkap wajib diisi.');
    }
    if (birthDate && deathDate && deathDate < birthDate) {
      errors.push('Tanggal wafat lebih awal dari tanggal lahir.');
    }

    const dup = existingMembers.find(
      (m) =>
        m.fullName.toLowerCase() === fullName.toLowerCase() &&
        (!birthDate || !m.birthDate || m.birthDate.slice(0, 4) === birthDate.slice(0, 4)),
    );
    if (dup) {
      warnings.push(`Kemungkinan duplikat dengan "${dup.fullName}" yang sudah ada.`);
    }

    return {
      rowNumber: idx + 2,
      fullName,
      nickname,
      gender,
      birthDate,
      birthDateIsEstimated,
      deathDate,
      isLiving,
      birthPlace,
      residence,
      occupation,
      education,
      branchName,
      privacyLevel,
      biography,
      warnings,
      errors,
    };
  });
}

export function exportArisanReportCsv(
  groupName: string,
  members: ArisanMember[],
  periods: ArisanPeriod[],
  payments: ArisanPayment[],
  transactions: ArisanCashTransaction[],
): string {
  const memberName = new Map(members.map((m) => [m.id, m.displayName]));
  const periodTitle = new Map(periods.map((p) => [p.id, p.title]));

  const lines: string[] = [];
  lines.push(`Laporan Arisan Keluarga: ${escapeCsvCell(groupName)}`);
  lines.push('');
  lines.push('REKAP PEMBAYARAN IURAN');
  lines.push(
    ['Periode', 'Peserta', 'Nominal', 'Denda', 'Tanggal Bayar', 'Metode', 'Status', 'Kelebihan Bayar', 'Verifikator', 'Catatan']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const p of payments) {
    if (p.isReversed) continue;
    lines.push(
      [
        periodTitle.get(p.periodId) ?? `Periode #${p.periodId}`,
        memberName.get(p.arisanMemberId) ?? `Peserta #${p.arisanMemberId}`,
        p.amount,
        p.penaltyPaid,
        p.paidAt,
        p.method,
        p.status,
        p.isOverpayment ? 'Ya' : 'Tidak',
        p.verifiedBy,
        p.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push('BUKU KAS ARISAN');
  lines.push(
    ['Tanggal', 'Tipe', 'Kategori', 'Nominal', 'Delta Saldo', 'Keterangan', 'Pencatat']
      .map(escapeCsvCell)
      .join(','),
  );
  for (const t of transactions) {
    lines.push(
      [t.transactionDate, t.type, t.category, t.amount, t.signedDelta, t.description, t.recordedBy]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return lines.join('\n');
}
