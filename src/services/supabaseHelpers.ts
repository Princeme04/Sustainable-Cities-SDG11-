export interface ParsedReactionSummary {
  likes: number;
  dislikes: number;
  didLike: boolean;
  didDislike: boolean;
}

const EMPTY_SUMMARY: ParsedReactionSummary = {
  likes: 0,
  dislikes: 0,
  didLike: false,
  didDislike: false,
};

/**
 * Verifies that both the Supabase project URL and publishable key are present.
 */
export function hasSupabaseConfig(url?: string, publishableKey?: string): boolean {
  return Boolean(url?.trim() && publishableKey?.trim());
}

/**
 * Builds PostgREST/RPC headers without sending `Prefer: return=minimal` to RPC calls.
 */
export function buildReactionRequestHeaders(
  publishableKey: string,
  token: string | null,
  options: { hasBody: boolean; prefer?: string },
): Record<string, string> {
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${token ?? publishableKey}`,
    ...(options.hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(options.prefer ? { Prefer: options.prefer } : {}),
  };
}

/**
 * Normalizes a reaction summary RPC row into finite counts and boolean flags.
 */
export function parseReactionSummaryRow(
  row?: Record<string, unknown> | null,
): ParsedReactionSummary {
  if (!row) return { ...EMPTY_SUMMARY };
  const toCount = (value: unknown) => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return {
    likes: toCount(row.likes ?? row.appreciations),
    dislikes: toCount(row.dislikes ?? row.confirmations),
    didLike: Boolean(row.did_like ?? row.did_appreciate),
    didDislike: Boolean(row.did_dislike ?? row.did_confirm),
  };
}

/**
 * Deduplicates concurrent async calls so they share a single in-flight promise.
 */
export function createSingleFlight<T>(): { run: (factory: () => Promise<T>) => Promise<T> } {
  let activePromise: Promise<T> | null = null;
  return {
    run(factory: () => Promise<T>): Promise<T> {
      if (activePromise) return activePromise;
      activePromise = factory().finally(() => {
        activePromise = null;
      });
      return activePromise;
    },
  };
}
