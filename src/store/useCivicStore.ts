import { create } from 'zustand';
import type {
  CivicReport,
  Coordinates,
  HazardZone,
  PermissionStatus,
  RealtimeConnectionStatus,
  ReporterIdentity,
  SyncBatchSummary,
} from '../types/civic';
import {
  getReporterIdentity,
  saveReporterCredentials,
  clearSecurityVault,
} from '../services/security/secureVaultService';
import {
  flushPendingSyncQueue,
  offlineSyncEngine,
  persistReportToOfflineCache,
} from '../services/offlineSyncEngine';
import { offlineFiles, toCivicReport } from '../services/offlineFiles';
import type { SupabaseAccount } from '../services/supabaseAuth';

interface CivicState {
  profilePhotoUri: string | null;
  supabaseAccount: SupabaseAccount | null;
  isAdmin: boolean;
  userLocation: Coordinates | null;
  locationPermissionStatus: PermissionStatus;
  reports: CivicReport[];
  reportsConnection: RealtimeConnectionStatus;
  hazardZones: HazardZone[];
  reporterIdentity: ReporterIdentity | null;
  isVaultUnlocked: boolean;
  isOfflineMode: boolean;
  isSyncingQueue: boolean;
  lastSyncedAt: number | null;
  pendingSyncQueue: CivicReport[];
}

interface CivicActions {
  setProfilePhotoUri: (uri: string | null) => void;
  setSupabaseAccount: (account: SupabaseAccount | null) => void;
  setIsAdmin: (value: boolean) => void;
  setUserLocation: (location: Coordinates) => void;
  setPermissionStatus: (status: PermissionStatus) => void;
  addReport: (report: CivicReport) => void;
  removeReport: (reportId: string) => void;
  hydrateIdentityFromVault: () => Promise<void>;
  hydrateOfflineReports: () => Promise<void>;
  registerReporterSession: (identity: ReporterIdentity, rawNik: string) => Promise<void>;
  logoutAndPurgeVault: () => Promise<void>;
  enqueueOfflineReport: (report: CivicReport) => void;
  markReportSynced: (reportId: string) => void;
  markReportSyncFailed: (reportId: string) => void;
  flushOfflineQueue: () => Promise<SyncBatchSummary>;
  setOfflineMode: (status: boolean) => void;
  setReportsConnection: (status: RealtimeConnectionStatus) => void;
}

export type CivicStore = CivicState & CivicActions;

export const useCivicStore = create<CivicStore>((set, get) => ({
  profilePhotoUri: null,
  supabaseAccount: null,
  isAdmin: false,
  userLocation: null,
  locationPermissionStatus: 'undetermined',
  reports: [],
  reportsConnection: 'offline',
  hazardZones: [],
  reporterIdentity: null,
  isVaultUnlocked: false,
  isOfflineMode: false,
  isSyncingQueue: false,
  lastSyncedAt: null,
  pendingSyncQueue: [],

  setUserLocation: (location) =>
    set({ userLocation: location }),

  setProfilePhotoUri: (uri) => set({ profilePhotoUri: uri }),

  setSupabaseAccount: (account) => set({ supabaseAccount: account }),

  setIsAdmin: (value) => set({ isAdmin: value }),

  setPermissionStatus: (status) =>
    set({ locationPermissionStatus: status }),

  addReport: (report) =>
    set((state) => ({
      reports: [...state.reports.filter((item) => item.id !== report.id), report],
    })),

  removeReport: (reportId) =>
    set((state) => ({
      reports: state.reports.filter((item) => item.id !== reportId),
      pendingSyncQueue: state.pendingSyncQueue.filter((item) => item.id !== reportId),
    })),

  hydrateIdentityFromVault: async () => {
    try {
      const identity = await getReporterIdentity();
      set({
        reporterIdentity: identity,
        isVaultUnlocked: identity !== null,
      });
    } catch {
      set({
        reporterIdentity: null,
        isVaultUnlocked: false,
      });
    }
  },

  hydrateOfflineReports: async () => {
    try {
      const docs = await offlineFiles.readReports();
      const restored = docs
        .map(toCivicReport)
        .filter((item): item is CivicReport => item !== null);
      if (restored.length === 0) return;

      set((state) => {
        const restoredIds = new Set(restored.map((item) => item.id));
        const mergedReports = [
          ...restored,
          ...state.reports.filter((item) => !restoredIds.has(item.id)),
        ];
        const pendingRestored = restored.filter(
          (item) => item.syncStatus !== 'SYNCED',
        );
        const pendingIds = new Set(pendingRestored.map((item) => item.id));
        const mergedQueue = [
          ...pendingRestored,
          ...state.pendingSyncQueue.filter((item) => !pendingIds.has(item.id)),
        ];
        return {
          reports: mergedReports,
          pendingSyncQueue: mergedQueue,
        };
      });
    } catch {
      // Keep store functional if local file read fails.
    }
  },

  registerReporterSession: async (identity, rawNik) => {
    await saveReporterCredentials(identity, rawNik);
    set({
      reporterIdentity: identity,
      isVaultUnlocked: true,
    });
  },

  logoutAndPurgeVault: async () => {
    await clearSecurityVault();
    set({
      reporterIdentity: null,
      isVaultUnlocked: false,
    });
  },

  enqueueOfflineReport: (report) => {
    const offlineReport: CivicReport = {
      ...report,
      syncStatus: 'PENDING_UPLOAD',
    };
    void persistReportToOfflineCache(offlineReport);
    set((state) => ({
      reports: [
        ...state.reports.filter((item) => item.id !== offlineReport.id),
        offlineReport,
      ],
      pendingSyncQueue: [
        ...state.pendingSyncQueue.filter((item) => item.id !== offlineReport.id),
        offlineReport,
      ],
    }));

    if (!get().isOfflineMode && get().reportsConnection !== 'offline') {
      offlineSyncEngine.requestSyncFlush();
    }
  },

  markReportSynced: (reportId) =>
    set((state) => ({
      reports: state.reports.map((report) =>
        report.id === reportId ? { ...report, syncStatus: 'SYNCED' } : report,
      ),
      pendingSyncQueue: state.pendingSyncQueue.filter(
        (report) => report.id !== reportId,
      ),
      lastSyncedAt: Date.now(),
    })),

  markReportSyncFailed: (reportId) =>
    set((state) => ({
      reports: state.reports.map((report) =>
        report.id === reportId ? { ...report, syncStatus: 'FAILED' } : report,
      ),
    })),

  flushOfflineQueue: async () => {
    set({ isSyncingQueue: true });
    try {
      const summary = await flushPendingSyncQueue({
        getPendingQueue: () => get().pendingSyncQueue,
        isOfflineMode: () => get().isOfflineMode,
        getConnectionStatus: () => get().reportsConnection,
        onReportSynced: (reportId) => get().markReportSynced(reportId),
        onReportFailed: (reportId) => get().markReportSyncFailed(reportId),
      });
      return summary;
    } finally {
      set({ isSyncingQueue: false });
    }
  },

  setOfflineMode: (status) => {
    set({
      isOfflineMode: status,
      reportsConnection: status ? 'offline' : get().reportsConnection,
    });
    if (!status) {
      offlineSyncEngine.requestSyncFlush();
    }
  },

  setReportsConnection: (status) => {
    set({ reportsConnection: status });
    if (status === 'live' || status === 'simulated') {
      offlineSyncEngine.requestSyncFlush();
    }
  },
}));

// Precision selectors to prevent unnecessary component re-renders (16ms Mandate)
export const usePendingSyncCount = () =>
  useCivicStore((state) => state.pendingSyncQueue.length);

export const useIsSyncingQueue = () =>
  useCivicStore((state) => state.isSyncingQueue);

export const useLastSyncedAt = () =>
  useCivicStore((state) => state.lastSyncedAt);

export const useReportsConnection = () =>
  useCivicStore((state) => state.reportsConnection);

export const useReporterIdentity = () =>
  useCivicStore((state) => state.reporterIdentity);

export const useIsVaultUnlocked = () =>
  useCivicStore((state) => state.isVaultUnlocked);

export const useIsOfflineMode = () =>
  useCivicStore((state) => state.isOfflineMode);

export const useOfflineReports = () =>
  useCivicStore((state) => state.pendingSyncQueue);

export const useUserLocation = () =>
  useCivicStore((state) => state.userLocation);

export const useLocationPermissionStatus = () =>
  useCivicStore((state) => state.locationPermissionStatus);

export const useCivicReports = () =>
  useCivicStore((state) => state.reports);

export const useHazardZones = () =>
  useCivicStore((state) => state.hazardZones);
