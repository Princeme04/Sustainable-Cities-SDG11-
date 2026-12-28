import type { CivicReport, SeverityLevel } from '../types/civic';

export interface CategoryDefinition {
  key: string;
  label: string;
  description: string;
  aliases: readonly string[];
}

export interface CategoryGroup {
  key: string;
  label: string;
  description: string;
  rawCategories: string[];
  count: number;
}

/**
 * Canonical SDG-11 urban obstacle, infrastructure, and hazard categories.
 * Users select exclusively from this predefined catalog.
 */
export const CIVIC_CATEGORIES: readonly CategoryDefinition[] = [
  {
    key: 'genangan-banjir',
    label: 'Genangan & Banjir',
    description: 'Banjir jalan, genangan air tinggi, luapan sungai',
    aliases: ['Genangan & Banjir', 'Banjir Lokal'],
  },
  {
    key: 'jalan-rusak',
    label: 'Jalan Rusak & Berlubang',
    description: 'Jalan berlubang, aspal retak, permukaan jalan ambles',
    aliases: ['Jalan Rusak & Berlubang', 'Kerusakan Jalan', 'Jalan Ambles'],
  },
  {
    key: 'trotoar-aksesibilitas',
    label: 'Trotoar & Aksesibilitas',
    description: 'Trotoar rusak, guiding block atau jalur pejalan kaki terhalang',
    aliases: ['Trotoar & Aksesibilitas'],
  },
  {
    key: 'drainase-saluran',
    label: 'Drainase & Saluran Tersumbat',
    description: 'Selokan mampet, gorong-gorong rusak atau meluap',
    aliases: ['Drainase & Saluran Tersumbat'],
  },
  {
    key: 'pohon-tumbang',
    label: 'Pohon Tumbang & Rawan',
    description: 'Pohon tumbang, dahan patah menghalangi ruang jalan',
    aliases: ['Pohon Tumbang & Rawan', 'Pohon & Lingkungan'],
  },
  {
    key: 'longsor-lereng',
    label: 'Longsor & Lereng Rawan',
    description: 'Tanah longsor, tebing rawan runtuh, tanggul retak',
    aliases: ['Longsor & Lereng Rawan', 'Longsor & Lereng'],
  },
  {
    key: 'lampu-penerangan',
    label: 'Lampu Jalan & Penerangan',
    description: 'PJU padam, jalan gelap rawan kecelakaan malam hari',
    aliases: ['Lampu Jalan & Penerangan'],
  },
  {
    key: 'rambu-lalu-lintas',
    label: 'Rambu & Lampu Lalu Lintas',
    description: 'Lampu lalu lintas mati, rambu roboh, marka jalan pudar',
    aliases: ['Rambu & Lampu Lalu Lintas'],
  },
  {
    key: 'kabel-utilitas',
    label: 'Kabel & Utilitas Berbahaya',
    description: 'Kabel menjuntai rendah, tiang miring, pipa air bocor',
    aliases: ['Kabel & Utilitas Berbahaya'],
  },
  {
    key: 'sampah-limbah',
    label: 'Sampah Liar & Limbah',
    description: 'Tumpukan sampah menutup akses jalan, pencemaran limbah',
    aliases: ['Sampah Liar & Limbah'],
  },
  {
    key: 'jembatan-fasum',
    label: 'Jembatan & Fasilitas Umum',
    description: 'Jembatan rusak, halte atau fasilitas publik berbahaya',
    aliases: ['Jembatan & Fasilitas Umum', 'Laporan Lapangan', 'Hambatan Umum'],
  },
  {
    key: 'kebakaran-darurat',
    label: 'Kebakaran & Darurat Kota',
    description: 'Kebakaran lahan atau bangunan, bahaya darurat ruang publik',
    aliases: ['Kebakaran & Darurat Kota'],
  },
];

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; color: string; shortCode: string }
> = {
  LOW: { label: 'Rendah', color: '#22C55E', shortCode: 'R' },
  MEDIUM: { label: 'Sedang', color: '#F59E0B', shortCode: 'S' },
  HIGH: { label: 'Tinggi', color: '#F97316', shortCode: 'T' },
  CRITICAL: { label: 'Kritis', color: '#EF4444', shortCode: 'K' },
};

function normalizeKey(raw: string): string {
  return raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

function findMatchingDefinition(raw: string): CategoryDefinition | undefined {
  const target = normalizeKey(raw);
  return CIVIC_CATEGORIES.find((definition) =>
    definition.aliases.some((alias) => normalizeKey(alias) === target),
  );
}

export type CategoryIconKey =
  | 'fire'
  | 'flood'
  | 'road'
  | 'walk'
  | 'drain'
  | 'tree'
  | 'landslide'
  | 'lamp'
  | 'traffic'
  | 'cable'
  | 'trash'
  | 'bridge';

const CATEGORY_ICON_MAP: Record<string, CategoryIconKey> = {
  'kebakaran-darurat': 'fire',
  'genangan-banjir': 'flood',
  'jalan-rusak': 'road',
  'trotoar-aksesibilitas': 'walk',
  'drainase-saluran': 'drain',
  'pohon-tumbang': 'tree',
  'longsor-lereng': 'landslide',
  'lampu-penerangan': 'lamp',
  'rambu-lalu-lintas': 'traffic',
  'kabel-utilitas': 'cable',
  'sampah-limbah': 'trash',
  'jembatan-fasum': 'bridge',
};

/**
 * Resolves a report category (canonical label or alias) to its map marker icon key.
 */
export function getCategoryIconKey(rawCategory: string): CategoryIconKey {
  const matched = findMatchingDefinition(rawCategory);
  return matched ? (CATEGORY_ICON_MAP[matched.key] ?? 'bridge') : 'bridge';
}

/**
 * Resolves any report category string (including legacy cached values)
 * into its standardized canonical label.
 */
export function formatCategoryLabel(raw: string): string {
  const matched = findMatchingDefinition(raw);
  if (matched) return matched.label;

  const cleaned = raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || CIVIC_CATEGORIES[0].label;
}

/**
 * Builds the complete predefined category list annotated with live report counts.
 */
export function groupRelatedCategories(reports: CivicReport[]): CategoryGroup[] {
  const countsByKey = new Map<string, number>();

  for (const report of reports) {
    const matched = findMatchingDefinition(report.category);
    const key = matched?.key ?? 'jembatan-fasum';
    countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
  }

  return CIVIC_CATEGORIES.map((definition) => ({
    key: definition.key,
    label: definition.label,
    description: definition.description,
    rawCategories: [...definition.aliases],
    count: countsByKey.get(definition.key) ?? 0,
  }));
}
