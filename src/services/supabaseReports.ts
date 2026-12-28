import type { CivicReport } from '../types/civic';
import { getValidSupabaseAccessToken } from './supabaseAuth';
import { hasSupabaseConfig } from './supabaseHelpers';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const restUrl = supabaseUrl ? `${supabaseUrl}/rest/v1/reports` : null;
const requestHeaders = {
  apikey: supabasePublishableKey ?? '',
  Authorization: `Bearer ${supabasePublishableKey ?? ''}`,
  'Content-Type': 'application/json',
};
const POLL_INTERVAL_MS = 15_000;
export const isSupabaseConfigured = hasSupabaseConfig(supabaseUrl, supabasePublishableKey);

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
    photoUri: null,
    syncStatus: 'SYNCED',
    isAnonymous: row.is_anonymous,
    reporterLabel: row.reporter_label ?? undefined,
    watermarkMetadata: {
      capturedAt: row.captured_at,
      gpsAccuracy: row.gps_accuracy,
      coordinates,
    },
  };
}

function toReportRow(report: CivicReport): ReportRow {
  return {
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
  const response = await fetch(`${restUrl}?on_conflict=id`, {
    method: 'POST',
    headers: { ...requestHeaders, Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify(toReportRow(report)),
  });
  if (!response.ok) throw new Error(`Gagal mengirim laporan (${response.status}).`);
  const insertedRows = await response.json() as unknown[];
  const accessToken = await getValidSupabaseAccessToken();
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
