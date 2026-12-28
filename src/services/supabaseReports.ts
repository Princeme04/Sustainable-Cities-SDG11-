import type { CivicReport } from '../types/civic';
import { getSupabaseAccount, getValidSupabaseAccessToken } from './supabaseAuth';
import { hasSupabaseConfig } from './supabaseHelpers';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const restUrl = supabaseUrl ? `${supabaseUrl}/rest/v1/reports` : null;
const REPORT_PHOTOS_BUCKET = 'report-photos';
const requestHeaders = {
  apikey: supabasePublishableKey ?? '',
  Authorization: `Bearer ${supabasePublishableKey ?? ''}`,
  'Content-Type': 'application/json',
};
const POLL_INTERVAL_MS = 15_000;
export const isSupabaseConfigured = hasSupabaseConfig(supabaseUrl, supabasePublishableKey);

export interface UserProfileStats {
  reportsCount: number;
  likesReceived: number;
  reportTimestamps: number[];
}

interface ReportRow {
  id: string;
  title: string;
  category: string;
  severity: CivicReport['severity'];
  latitude: number;
  longitude: number;
  reported_at: string;
  captured_at: string;
  gps_accuracy: number | null;
  is_anonymous: boolean;
  reporter_label: string | null;
  watermark_metadata: CivicReport['watermarkMetadata'];
  photo_url?: string | null;
  user_id?: string | null;
}

function toCivicReport(row: ReportRow): CivicReport {
  const coordinates = { latitude: row.latitude, longitude: row.longitude };
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    severity: row.severity,
    coordinates,
    timestamp: new Date(row.reported_at).getTime(),
    photoUri: row.photo_url ?? null,
    syncStatus: 'SYNCED',
    isAnonymous: row.is_anonymous,
    reporterLabel: row.reporter_label ?? undefined,
    userId: row.user_id ?? undefined,
    watermarkMetadata: {
      capturedAt: row.captured_at,
      gpsAccuracy: row.gps_accuracy,
      coordinates,
    },
  };
}

function toReportRow(
  report: CivicReport,
  extras?: { photoUrl?: string | null; userId?: string | null },
): ReportRow {
  const baseRow: ReportRow = {
    id: report.id,
    title: report.title,
    category: report.category,
    severity: report.severity,
    latitude: report.coordinates.latitude,
    longitude: report.coordinates.longitude,
    reported_at: new Date(report.timestamp).toISOString(),
    captured_at: report.watermarkMetadata.capturedAt,
    gps_accuracy: report.watermarkMetadata.gpsAccuracy,
    is_anonymous: report.isAnonymous ?? true,
    reporter_label: report.isAnonymous ? null : report.reporterLabel ?? null,
    watermark_metadata: report.watermarkMetadata,
  };
  if (!extras) return baseRow;
  return {
    ...baseRow,
    photo_url: extras.photoUrl ?? null,
    user_id: extras.userId ?? null,
  };
}

async function uploadReportPhoto(
  reportId: string,
  localUri: string,
  accessToken: string | null,
): Promise<string | null> {
  if (!supabaseUrl || !supabasePublishableKey) return null;
  try {
    const objectName = `${encodeURIComponent(reportId)}.jpg`;
    const localResponse = await fetch(localUri);
    const photoBlob = await localResponse.blob();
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
        body: photoBlob,
      },
    );
    if (!uploadResponse.ok) return null;
    return `${supabaseUrl}/storage/v1/object/public/${REPORT_PHOTOS_BUCKET}/${objectName}`;
  } catch {
    return null;
  }
}

export async function fetchCivicReports(): Promise<CivicReport[]> {
  if (!isSupabaseConfigured || !restUrl) return [];
  const response = await fetch(`${restUrl}?select=*&order=reported_at.desc&limit=500`, {
    headers: requestHeaders,
  });
  if (!response.ok) throw new Error(`Gagal memuat laporan (${response.status}).`);
  return ((await response.json()) as ReportRow[]).map(toCivicReport);
}

export async function uploadCivicReport(report: CivicReport): Promise<void> {
  if (!isSupabaseConfigured || !restUrl) throw new Error('Layanan laporan sedang tidak tersedia.');
  const accessToken = await getValidSupabaseAccessToken().catch(() => null);
  const account = accessToken ? await getSupabaseAccount().catch(() => null) : null;
  const resolvedPhotoUrl = report.photoUri
    ? report.photoUri.startsWith('http')
      ? report.photoUri
      : await uploadReportPhoto(report.id, report.photoUri, accessToken)
    : null;

  const insertHeaders = {
    ...requestHeaders,
    Prefer: 'resolution=ignore-duplicates,return=representation',
  };
  let response = await fetch(`${restUrl}?on_conflict=id`, {
    method: 'POST',
    headers: insertHeaders,
    body: JSON.stringify(
      toReportRow(report, {
        photoUrl: resolvedPhotoUrl,
        userId: report.userId ?? account?.id ?? null,
      }),
    ),
  });
  if (response.status === 400) {
    // Fallback for deployments where photo_url/user_id migration has not been applied yet.
    response = await fetch(`${restUrl}?on_conflict=id`, {
      method: 'POST',
      headers: insertHeaders,
      body: JSON.stringify(toReportRow(report)),
    });
  }
  if (!response.ok) throw new Error(`Gagal mengirim laporan (${response.status}).`);
  const insertedRows = await response.json() as unknown[];
  if (insertedRows.length > 0 && accessToken && supabaseUrl) {
    try {
      await fetch(`${supabaseUrl}/functions/v1/notify-new-report`, {
        method: 'POST',
        headers: {
          apikey: supabasePublishableKey ?? '',
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reportId: report.id, title: report.title }),
      });
    } catch {
      // Report persistence must succeed even when push delivery is unavailable.
    }
  }
}

export async function fetchUserProfileStats(): Promise<UserProfileStats | null> {
  if (!isSupabaseConfigured || !supabaseUrl || !supabasePublishableKey) return null;
  const accessToken = await getValidSupabaseAccessToken().catch(() => null);
  if (!accessToken) return null;
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_user_profile_stats`, {
      method: 'POST',
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!response.ok) return null;
    const rows = (await response.json()) as {
      reports_count?: unknown;
      likes_received?: unknown;
      report_timestamps?: unknown;
    }[];
    const row = rows[0];
    if (!row) return { reportsCount: 0, likesReceived: 0, reportTimestamps: [] };
    const toFinite = (value: unknown) => {
      const parsed = Number(value ?? 0);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const reportTimestamps = Array.isArray(row.report_timestamps)
      ? row.report_timestamps
          .map((item) => new Date(String(item)).getTime())
          .filter((ms) => Number.isFinite(ms))
      : [];
    return {
      reportsCount: toFinite(row.reports_count),
      likesReceived: toFinite(row.likes_received),
      reportTimestamps,
    };
  } catch {
    return null;
  }
}

export function subscribeToCivicReports(onReport: (report: CivicReport) => void): () => void {
  if (!isSupabaseConfigured) return () => undefined;
  let active = true;
  const knownIds = new Set<string>();
  const poll = async () => {
    try {
      const reports = await fetchCivicReports();
      if (!active) return;
      for (const report of reports) {
        if (!knownIds.has(report.id)) onReport(report);
        knownIds.add(report.id);
      }
    } catch {
      // Keep the current feed available during transient network failures.
    }
  };
  void poll();
  const timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
  return () => {
    active = false;
    clearInterval(timer);
  };
}
