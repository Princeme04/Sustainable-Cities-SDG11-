export type CivicRankGrade = 'C' | 'B' | 'A' | 'A+' | 'S';

export interface CivicRankResult {
  grade: CivicRankGrade;
  progress: number;
}

const MS_PER_DAY = 86_400_000;
const MIN_DISPLAY_NAME_LENGTH = 2;
const MIN_PHONE_DIGITS = 8;

/**
 * Masks the local portion of an email address while preserving the domain.
 */
export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '•••••';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visiblePrefix}•••${domain}`;
}

/**
 * Returns true when a signed-in user has completed their required name and phone number.
 */
export function isProfileIdentityComplete(
  account: { displayName?: string | null; phoneNumber?: string | null } | null,
): boolean {
  if (!account) return false;
  const trimmedName = (account.displayName ?? '').trim();
  const digitCount = (account.phoneNumber ?? '').replace(/\D/g, '').length;
  return trimmedName.length >= MIN_DISPLAY_NAME_LENGTH && digitCount >= MIN_PHONE_DIGITS;
}

function toLocalDayStart(timestampMs: number): number {
  const date = new Date(timestampMs);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Calculates consecutive daily report streak ending today or yesterday (local time).
 */
export function calculateDailyReportStreak(
  timestampsMs: number[],
  nowMs = Date.now(),
): number {
  const uniqueDays = new Set<number>();
  for (const timestamp of timestampsMs) {
    if (Number.isFinite(timestamp)) {
      uniqueDays.add(toLocalDayStart(timestamp));
    }
  }
  if (uniqueDays.size === 0) return 0;

  const today = toLocalDayStart(nowMs);
  const yesterday = today - MS_PER_DAY;
  let cursor = uniqueDays.has(today) ? today : uniqueDays.has(yesterday) ? yesterday : null;
  if (cursor === null) return 0;

  let streak = 0;
  while (cursor !== null && uniqueDays.has(cursor)) {
    streak += 1;
    cursor -= MS_PER_DAY;
  }
  return streak;
}

/**
 * Computes a GitHub-stats-style grade and ring fill progress from distinct civic metrics.
 */
export function computeCivicRank(stats: {
  reportsCount: number;
  likesReceived: number;
  streakDays: number;
}): CivicRankResult {
  const reports = Math.max(0, stats.reportsCount);
  const likes = Math.max(0, stats.likesReceived);
  const streak = Math.max(0, stats.streakDays);
  const score = reports * 15 + likes * 5 + streak * 10;

  const grade: CivicRankGrade =
    score >= 120
      ? 'S'
      : score >= 75
        ? 'A+'
        : score >= 40
          ? 'A'
          : score >= 15
            ? 'B'
            : 'C';

  const progress = Math.max(0.12, Math.min(1, score / 120));
  return { grade, progress };
}
