import { Directory, File, Paths } from 'expo-file-system';
import type {
  CivicReport,
  Coordinates,
  DisasterCategory,
  SeverityLevel,
  SyncStatus,
  WatermarkMetadata,
} from '../types/civic';

const documentsDirectory = new Directory(Paths.document, 'civic-reports');
const metadataFile = new File(documentsDirectory, 'reports.json');

export interface OfflineReportDocument {
  id: string;
  title: string;
  createdAt: number;
  mediaUri?: string;
  category?: DisasterCategory;
  severity?: SeverityLevel;
  coordinates?: Coordinates;
  syncStatus?: SyncStatus;
  isAnonymous?: boolean;
  reporterLabel?: string;
  watermarkMetadata?: WatermarkMetadata;
}

async function ensureDirectory(): Promise<void> {
  if (!documentsDirectory.exists) {
    documentsDirectory.create({ idempotent: true, intermediates: true });
  }
}

/**
 * Converts a stored offline document back into a CivicReport if it has spatial fields.
 */
export function toCivicReport(doc: OfflineReportDocument): CivicReport | null {
  if (!doc.coordinates || !doc.category || !doc.severity) {
    return null;
  }

  return {
    id: doc.id,
    title: doc.title,
    category: doc.category,
    severity: doc.severity,
    coordinates: doc.coordinates,
    timestamp: doc.createdAt,
    photoUri: doc.mediaUri ?? null,
    localVaultUri: doc.mediaUri,
    syncStatus: doc.syncStatus ?? 'PENDING_UPLOAD',
    isAnonymous: doc.isAnonymous,
    reporterLabel: doc.reporterLabel,
    watermarkMetadata: doc.watermarkMetadata ?? {
      capturedAt: new Date(doc.createdAt).toISOString(),
      gpsAccuracy: null,
      coordinates: doc.coordinates,
    },
  };
}

/** Persists non-secret report drafts and media in the app's private Documents sandbox. */
export const offlineFiles = {
  async readReports(): Promise<OfflineReportDocument[]> {
    await ensureDirectory();
    if (!metadataFile.exists) return [];
    try {
      const parsed: unknown = JSON.parse(await metadataFile.text());
      return Array.isArray(parsed) ? (parsed as OfflineReportDocument[]) : [];
    } catch {
      return [];
    }
  },

  async saveReport(report: OfflineReportDocument): Promise<void> {
    const existing = await this.readReports();
    const next = [report, ...existing.filter((item) => item.id !== report.id)];
    await metadataFile.write(JSON.stringify(next));
  },

  async deleteReport(id: string): Promise<void> {
    const existing = await this.readReports();
    const next = existing.filter((item) => item.id !== id);
    await metadataFile.write(JSON.stringify(next));
  },

  async importMedia(sourceUri: string, fileName: string): Promise<string> {
    await ensureDirectory();
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const destination = new File(documentsDirectory, `${Date.now()}-${safeName}`);
    await new File(sourceUri).copy(destination);
    return destination.uri;
  },
};
