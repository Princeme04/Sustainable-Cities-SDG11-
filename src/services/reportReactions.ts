import { getValidSupabaseAccessToken, getSupabaseAccount } from './supabaseAuth';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const reactionsUrl = supabaseUrl ? `${supabaseUrl}/rest/v1/report_reactions` : null;

export type ReportReaction = 'like' | 'dislike';

export interface ReportReactionSummary {
  likes: number;
  dislikes: number;
  didLike: boolean;
  didDislike: boolean;
}

const emptySummary: ReportReactionSummary = {
  likes: 0,
  dislikes: 0,
  didLike: false,
  didDislike: false,
};

async function reactionRequest(path: string, method = 'GET', body?: Record<string, unknown>): Promise<Response> {
  if (!supabaseUrl || !publishableKey) throw new Error('Layanan sedang tidak tersedia. Coba lagi nanti.');
  const token = await getValidSupabaseAccessToken();
  const response = await fetch(path, {
    method,
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token ?? publishableKey}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method === 'POST' ? { Prefer: 'return=minimal' } : {}),
    },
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
  if (!reactionsUrl) return emptySummary;
  const rows = await reactionRequest(`${supabaseUrl}/rest/v1/rpc/get_report_reaction_summary`, 'POST', {
    p_report_id: reportId,
  }).then((response) => response.json() as Promise<Record<string, unknown>[]>);
  const row = rows[0];
  if (!row) return emptySummary;
  const count = (value: unknown) => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return row ? {
    likes: count(row.likes ?? row.appreciations),
    dislikes: count(row.dislikes ?? row.confirmations),
    didLike: Boolean(row.did_like ?? row.did_appreciate),
    didDislike: Boolean(row.did_dislike ?? row.did_confirm),
  } : emptySummary;
}

export async function toggleReportReaction(
  reportId: string,
  reaction: ReportReaction,
  currentlyActive: boolean,
): Promise<ReportReactionSummary> {
  if (!reactionsUrl) throw new Error('Layanan sedang tidak tersedia. Coba lagi nanti.');
  const account = await getSupabaseAccount();
  if (!account) throw new Error('Masuk ke akun dari tab Profil untuk memberi reaksi.');

  const query = `report_id=eq.${encodeURIComponent(reportId)}&user_id=eq.${encodeURIComponent(account.id)}&reaction=eq.${reaction}`;
  if (currentlyActive) {
    await reactionRequest(`${reactionsUrl}?${query}`, 'DELETE');
  } else {
    const userReportQuery = `report_id=eq.${encodeURIComponent(reportId)}&user_id=eq.${encodeURIComponent(account.id)}`;
    await reactionRequest(`${reactionsUrl}?${userReportQuery}`, 'DELETE');
    await reactionRequest(reactionsUrl, 'POST', {
      report_id: reportId,
      user_id: account.id,
      reaction,
    });
  }
  return fetchReportReactionSummary(reportId);
}
