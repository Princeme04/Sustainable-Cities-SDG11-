import type { SeverityLevel } from '../types/civic';
import { getValidSupabaseAccessToken } from './supabaseAuth';
import { hasSupabaseConfig } from './supabaseHelpers';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const REPORT_PHOTOS_BUCKET = 'report-photos';

export interface AdminAuditLogItem {
  id: number;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOverview {
  totalUsers: number;
  totalReports: number;
  totalReactions: number;
  totalAdmins: number;
  severityBreakdown: Record<SeverityLevel, number>;
  recentAudits: AdminAuditLogItem[];
}

export interface AdminReportItem {
  id: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  latitude: number;
  longitude: number;
  reportedAt: string;
  isAnonymous: boolean;
  reporterLabel: string | null;
  photoUrl: string | null;
  userId: string | null;
  authorEmail: string | null;
  authorName: string | null;
  authorPhone: string | null;
  likes: number;
  dislikes: number;
}

export interface AdminReportInput {
  id?: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  latitude: number;
  longitude: number;
  isAnonymous: boolean;
  reporterLabel?: string | null;
  photoUrl?: string | null;
}

export interface AdminUserItem {
  id: string;
  email: string;
  displayName: string | null;
  phoneNumber: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  bannedUntil: string | null;
  isAdmin: boolean;
  reportsCount: number;
  likesReceived: number;
  reactionsGiven: number;
}

export interface AdminUserDetail {
  user: AdminUserItem;
  reports: {
    id: string;
    title: string;
    category: string;
    severity: SeverityLevel;
    reportedAt: string;
    isAnonymous: boolean;
    photoUrl: string | null;
  }[];
  reactions: {
    reportId: string;
    reportTitle: string | null;
    reaction: 'like' | 'dislike';
    createdAt: string;
  }[];
  auditLogs: AdminAuditLogItem[];
}

async function callAdminRpc<T>(
  functionName: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  if (!hasSupabaseConfig(supabaseUrl, supabasePublishableKey) || !supabaseUrl) {
    throw new Error('Layanan admin belum dikonfigurasi.');
  }
  const accessToken = await getValidSupabaseAccessToken();
  if (!accessToken) {
    throw new Error('Sesi berakhir. Silakan masuk kembali.');
  }
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
    method: 'POST',
    headers: {
      apikey: supabasePublishableKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    const message = record.message ?? record.msg ?? record.error;
    throw new Error(typeof message === 'string' ? message : `Permintaan admin gagal (${response.status}).`);
  }
  return payload as T;
}

export async function checkIsAdmin(): Promise<boolean> {
  try {
    return Boolean(await callAdminRpc<boolean>('is_current_user_admin'));
  } catch {
    return false;
  }
}

export function fetchAdminOverview(): Promise<AdminOverview> {
  return callAdminRpc<AdminOverview>('admin_get_overview');
}

export function fetchAdminReports(search = '', severity = 'ALL'): Promise<AdminReportItem[]> {
  return callAdminRpc<AdminReportItem[]>('admin_list_reports', {
    p_search: search,
    p_severity: severity,
  });
}

export function saveAdminReport(input: AdminReportInput): Promise<{
  id: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  latitude: number;
  longitude: number;
  reportedAt: string;
  isAnonymous: boolean;
  reporterLabel: string | null;
  photoUrl: string | null;
  userId: string | null;
}> {
  return callAdminRpc('admin_upsert_report', {
    p_id: input.id ?? '',
    p_title: input.title,
    p_category: input.category,
    p_severity: input.severity,
    p_latitude: input.latitude,
    p_longitude: input.longitude,
    p_is_anonymous: input.isAnonymous,
    p_reporter_label: input.reporterLabel ?? null,
    p_photo_url: input.photoUrl ?? null,
  });
}

export function deleteAdminReport(reportId: string): Promise<boolean> {
  return callAdminRpc<boolean>('admin_delete_report', { p_report_id: reportId });
}

export function fetchAdminUsers(search = ''): Promise<AdminUserItem[]> {
  return callAdminRpc<AdminUserItem[]>('admin_list_users', { p_search: search });
}

export function fetchAdminUserDetail(userId: string): Promise<AdminUserDetail> {
  return callAdminRpc<AdminUserDetail>('admin_get_user_detail', { p_user_id: userId });
}

export function updateAdminUserProfile(
  userId: string,
  displayName: string,
  phoneNumber: string,
): Promise<{ id: string; displayName: string; phoneNumber: string }> {
  return callAdminRpc('admin_update_user_profile', {
    p_user_id: userId,
    p_display_name: displayName,
    p_phone_number: phoneNumber,
  });
}

export function setAdminUserRole(userId: string, isAdmin: boolean): Promise<boolean> {
  return callAdminRpc<boolean>('admin_set_user_role', {
    p_user_id: userId,
    p_is_admin: isAdmin,
  });
}

export function setAdminUserBan(userId: string, banned: boolean): Promise<boolean> {
  return callAdminRpc<boolean>('admin_set_user_ban', {
    p_user_id: userId,
    p_banned: banned,
  });
}

export function deleteAdminUser(userId: string): Promise<boolean> {
  return callAdminRpc<boolean>('admin_delete_user', { p_user_id: userId });
}

export function fetchAdminAuditLogs(limit = 100): Promise<AdminAuditLogItem[]> {
  return callAdminRpc<AdminAuditLogItem[]>('admin_list_audit_logs', { p_limit: limit });
}

export async function uploadAdminReportPhoto(
  reportId: string,
  localUri: string,
): Promise<string | null> {
  if (!hasSupabaseConfig(supabaseUrl, supabasePublishableKey) || !supabaseUrl) return null;
  try {
    const accessToken = await getValidSupabaseAccessToken();
    const objectName = `${encodeURIComponent(reportId)}.jpg`;
    const blob = await fetch(localUri).then((res) => res.blob());
    const uploadResponse = await fetch(
      `${supabaseUrl}/storage/v1/object/${REPORT_PHOTOS_BUCKET}/${objectName}`,
      {
        method: 'POST',
        headers: {
          apikey: supabasePublishableKey,
          Authorization: `Bearer ${accessToken ?? supabasePublishableKey}`,
          'Content-Type': 'image/jpeg',
          'x-upsert': 'true',
        },
        body: blob,
      },
    );
    if (!uploadResponse.ok) return null;
    return `${supabaseUrl}/storage/v1/object/public/${REPORT_PHOTOS_BUCKET}/${objectName}`;
  } catch {
    return null;
  }
}
