import { getValidSupabaseAccessToken, getSupabaseAccount } from './supabaseAuth';
import {
  buildReactionRequestHeaders,
  hasSupabaseConfig,
  parseReactionSummaryRow,
  type ParsedReactionSummary,
} from './supabaseHelpers';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const reactionsUrl = supabaseUrl ? `${supabaseUrl}/rest/v1/report_reactions` : null;

export type ReportReaction = 'like' | 'dislike';
export type ReportReactionSummary = ParsedReactionSummary;

const emptySummary: ReportReactionSummary = {
  likes: 0,
  dislikes: 0,
  didLike: false,
  didDislike: false,
};

async function reactionRequest(
  path: string,
  method = 'GET',
  body?: Record<string, unknown>,
  prefer?: string,
): Promise<Response> {
  if (!hasSupabaseConfig(supabaseUrl, publishableKey)) {
    throw new Error('Layanan sedang tidak tersedia. Coba lagi nanti.');
  }
  const token = await getValidSupabaseAccessToken();
  const response = await fetch(path, {
    method,
    headers: buildReactionRequestHeaders(publishableKey, token, {
      hasBody: Boolean(body),
      prefer,
    }),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
    const message = record.message ?? record.msg ?? record.error;
    throw new Error(typeof message === 'string' ? message : `Reaksi gagal (${response.status}).`);
  }
  return response;
}

export async function fetchReportReactionSummary(reportId: string): Promise<ReportReactionSummary> {
  if (!hasSupabaseConfig(supabaseUrl, publishableKey) || !reactionsUrl) return emptySummary;
  const rows = await reactionRequest(`${supabaseUrl}/rest/v1/rpc/get_report_reaction_summary`, 'POST', {
    p_report_id: reportId,
  }).then((response) => response.json() as Promise<Record<string, unknown>[]>);
  return parseReactionSummaryRow(rows[0]);
}

export async function toggleReportReaction(
  reportId: string,
  reaction: ReportReaction,
  currentlyActive: boolean,
): Promise<ReportReactionSummary> {
  if (!hasSupabaseConfig(supabaseUrl, publishableKey) || !reactionsUrl) {
    throw new Error('Layanan sedang tidak tersedia. Coba lagi nanti.');
  }
  const account = await getSupabaseAccount();
  if (!account) throw new Error('Masuk ke akun dari tab Profil untuk memberi reaksi.');

  if (currentlyActive) {
    const query = `report_id=eq.${encodeURIComponent(reportId)}&user_id=eq.${encodeURIComponent(account.id)}&reaction=eq.${reaction}`;
    await reactionRequest(`${reactionsUrl}?${query}`, 'DELETE');
  } else {
    // Atomic upsert prevents losing the user's previous vote if the request fails.
    try {
      await reactionRequest(
        `${reactionsUrl}?on_conflict=report_id,user_id`,
        'POST',
        {
          report_id: reportId,
          user_id: account.id,
          reaction,
        },
        'resolution=merge-duplicates,return=minimal',
      );
    } catch (reason) {
      const text = reason instanceof Error ? reason.message.toLowerCase() : '';
      const isPermissionError = text.includes('permission denied') || text.includes('403');
      if (!isPermissionError) throw reason;
      // Fallback for deployments where UPDATE grant migration has not run yet.
      const userReportQuery = `report_id=eq.${encodeURIComponent(reportId)}&user_id=eq.${encodeURIComponent(account.id)}`;
      await reactionRequest(`${reactionsUrl}?${userReportQuery}`, 'DELETE');
      await reactionRequest(
        reactionsUrl,
        'POST',
        {
          report_id: reportId,
          user_id: account.id,
          reaction,
        },
        'return=minimal',
      );
    }
  }
  return fetchReportReactionSummary(reportId);
}
