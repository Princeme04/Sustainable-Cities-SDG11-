import type { CivicReport, SeverityLevel } from '../types/civic';

export interface CategoryGroup {
  key: string;
  label: string;
  rawCategories: string[];
  count: number;
}

const STOP_WORDS = new Set([
  'dan',
  'atau',
  'di',
  'ke',
  'dari',
  'yang',
  'and',
  'or',
  'of',
  'the',
  'in',
  'on',
]);

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; color: string; shortCode: string }
> = {
  LOW: { label: 'Rendah', color: '#22C55E', shortCode: 'R' },
  MEDIUM: { label: 'Sedang', color: '#F59E0B', shortCode: 'S' },
  HIGH: { label: 'Tinggi', color: '#F97316', shortCode: 'T' },
  CRITICAL: { label: 'Kritis', color: '#EF4444', shortCode: 'K' },
};

/**
 * Formats a raw category string into a clean human-readable label.
 */
export function formatCategoryLabel(raw: string): string {
  const cleaned = raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Umum';

  return cleaned
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function extractSignificantTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

/**
 * Dynamically extracts and groups related categories from live reports
 * based on shared keyword tokens, without any static category definitions.
 */
export function groupRelatedCategories(reports: CivicReport[]): CategoryGroup[] {
  const rawCounts = new Map<string, number>();

  for (const report of reports) {
    const normalized = formatCategoryLabel(report.category);
    rawCounts.set(normalized, (rawCounts.get(normalized) ?? 0) + 1);
  }

  const groups: {
    tokens: Set<string>;
    rawCategories: string[];
    count: number;
  }[] = [];

  for (const [categoryLabel, count] of rawCounts.entries()) {
    const tokens = extractSignificantTokens(categoryLabel);
    const matchingGroup = groups.find((group) =>
      tokens.some((token) => group.tokens.has(token)),
    );

    if (matchingGroup) {
      matchingGroup.rawCategories.push(categoryLabel);
      matchingGroup.count += count;
      for (const token of tokens) {
        matchingGroup.tokens.add(token);
      }
    } else {
      groups.push({
        tokens: new Set(tokens),
        rawCategories: [categoryLabel],
        count,
      });
    }
  }

  return groups
    .map((group) => {
      const sortedNames = [...group.rawCategories].sort((a, b) =>
        a.localeCompare(b),
      );
      const primaryLabel =
        sortedNames.length === 1
          ? sortedNames[0]
          : `${sortedNames[0]} (+${sortedNames.length - 1} terkait)`;

      return {
        key: sortedNames.join('|').toLowerCase(),
        label: primaryLabel,
        rawCategories: sortedNames,
        count: group.count,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
