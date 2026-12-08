import React, { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Circle, Region } from 'react-native-maps';
import {
  useCivicReports,
  useCivicStore,
  useHazardZones,
  useIsOfflineMode,
  useLocationPermissionStatus,
  useReportsConnection,
  useUserLocation,
} from '../store/useCivicStore';
import {
  requestLocationForMap,
  useLocationTracking,
} from '../hooks/useLocationTracking';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { findNearestReport } from '../utils/spatial';
import { MALANG_CENTER, MAP_DEFAULT_DELTA } from '../constants/map';
import { ReportMarker } from '../components/map/ReportMarker';
import { PermissionDeniedBanner } from '../components/map/PermissionDeniedBanner';
import { NearestReportHUD } from '../components/map/NearestReportHUD';
import { MapLoadingSkeleton } from '../components/map/MapLoadingSkeleton';
import { CreateReportModal } from '../components/map/CreateReportModal';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { CategoryDropdown } from '../components/ui/CategoryDropdown';
import { groupRelatedCategories, SEVERITY_META } from '../utils/categoryGrouping';
import type { CivicReport, RiskLevel } from '../types/civic';
import { reportSearch } from '../services/reportSearch';
import { connectRealtimeReports } from '../services/realtimeReports';

const FOCUS_DELTA = 0.014;
const SKELETON_FALLBACK_TIMEOUT_MS = 1200;

const RISK_LEVEL_COLORS: Record<RiskLevel, string> = {
  MODERATE: 'rgba(255, 193, 7, 0.20)',
  HIGH: 'rgba(255, 87, 34, 0.25)',
  EXTREME: 'rgba(211, 47, 47, 0.30)',
};

const RISK_LEVEL_STROKE_COLORS: Record<RiskLevel, string> = {
  MODERATE: 'rgba(255, 193, 7, 0.60)',
  HIGH: 'rgba(255, 87, 34, 0.65)',
  EXTREME: 'rgba(211, 47, 47, 0.70)',
};

export default function MapDashboardScreen() {
  useLocationTracking();

  const insets = useSafeAreaInsets();
  const { isLandscape, isTablet } = useResponsiveLayout();

  const userLocation = useUserLocation();
  const permissionStatus = useLocationPermissionStatus();
  const reports = useCivicReports();
  const reportsConnection = useReportsConnection();
  const isOfflineMode = useIsOfflineMode();
  const hazardZones = useHazardZones();
  const addReport = useCivicStore((s) => s.addReport);
  const enqueueOfflineReport = useCivicStore((s) => s.enqueueOfflineReport);
  const setReportsConnection = useCivicStore((s) => s.setReportsConnection);

  const [searchText, setSearchText] = useState('');
  const [selectedGroupKey, setSelectedGroupKey] = useState('ALL');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [filteredReports, setFilteredReports] = useState(reports);
  const [isMapReady, setIsMapReady] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const categoryGroups = useMemo(() => groupRelatedCategories(reports), [reports]);

  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      setIsMapReady(true);
    }, SKELETON_FALLBACK_TIMEOUT_MS);
    return () => clearTimeout(fallbackTimer);
  }, []);

  useEffect(() => {
    reportSearch.publishReports(reports);
  }, [reports]);

  useEffect(() => {
    reportSearch.publishQuery({
      text: searchText,
      category: selectedGroupKey,
      categories: selectedCategories,
    });
  }, [searchText, selectedGroupKey, selectedCategories]);

  useEffect(() => reportSearch.subscribe(setFilteredReports), []);

  useEffect(
    () =>
      connectRealtimeReports(
        (report) => addReport(report),
        (status) => setReportsConnection(status),
        { isOffline: () => isOfflineMode },
      ),
    [addReport, setReportsConnection, isOfflineMode],
  );

  const mapRef = useRef<MapView>(null);
  const userLocationRef = useRef(userLocation);
  const hasAnimatedToUserRef = useRef(false);

  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  const mapCenter = userLocation ?? MALANG_CENTER;

  // Stable initial region computed once on mount to prevent MapView prop churn
  const initialRegion: Region = useMemo(
    () => ({
      latitude: (userLocation ?? MALANG_CENTER).latitude,
      longitude: (userLocation ?? MALANG_CENTER).longitude,
      latitudeDelta: MAP_DEFAULT_DELTA,
      longitudeDelta: MAP_DEFAULT_DELTA,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const nearestResult = useMemo(
    () =>
      findNearestReport(
        mapCenter,
        filteredReports.length > 0 ? filteredReports : reports,
      ),
    [mapCenter, filteredReports, reports],
  );

  const focusReportOnMap = useCallback((report: CivicReport) => {
    Keyboard.dismiss();
    mapRef.current?.animateToRegion(
      {
        latitude: report.coordinates.latitude,
        longitude: report.coordinates.longitude,
        latitudeDelta: FOCUS_DELTA,
        longitudeDelta: FOCUS_DELTA,
      },
      350,
    );
  }, []);

  const handleCreateReport = useCallback(
    (newReport: CivicReport) => {
      enqueueOfflineReport(newReport);
      setIsCreateModalOpen(false);
      focusReportOnMap(newReport);
    },
    [enqueueOfflineReport, focusReportOnMap],
  );

  const handleOpenCreateModal = useCallback(() => setIsCreateModalOpen(true), []);
  const handleCloseCreateModal = useCallback(() => setIsCreateModalOpen(false), []);
  const handleClearSearch = useCallback(() => setSearchText(''), []);
  const handleRequestLocation = useCallback(() => {
    void requestLocationForMap();
  }, []);

  const handleCategorySelect = useCallback(
    (selection: { key: string; rawCategories: string[] }) => {
      setSelectedGroupKey(selection.key);
      setSelectedCategories(selection.rawCategories);
    },
    [],
  );

  const handleResetFilters = useCallback(() => {
    setSearchText('');
    setSelectedGroupKey('ALL');
    setSelectedCategories([]);
  }, []);

  // Stable onMapReady callback to prevent passing new references on every render
  const handleMapReady = useCallback(() => {
    setIsMapReady(true);
    if (userLocationRef.current && !hasAnimatedToUserRef.current && mapRef.current) {
      hasAnimatedToUserRef.current = true;
      mapRef.current.animateToRegion({
        latitude: userLocationRef.current.latitude,
        longitude: userLocationRef.current.longitude,
        latitudeDelta: MAP_DEFAULT_DELTA,
        longitudeDelta: MAP_DEFAULT_DELTA,
      });
    }
  }, []);

  // Animate once when user location becomes available after map is mounted
  useEffect(() => {
    if (userLocation && !hasAnimatedToUserRef.current && mapRef.current) {
      hasAnimatedToUserRef.current = true;
      mapRef.current.animateToRegion({
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: MAP_DEFAULT_DELTA,
        longitudeDelta: MAP_DEFAULT_DELTA,
      });
    }
  }, [userLocation]);

  // Memoize hazard zone circles to avoid recreating native elements on map renders
  const renderedHazardZones = useMemo(
    () =>
      hazardZones.map((zone) => (
        <Circle
          key={zone.id}
          center={zone.center}
          radius={zone.radiusMeters}
          fillColor={RISK_LEVEL_COLORS[zone.riskLevel]}
          strokeColor={RISK_LEVEL_STROKE_COLORS[zone.riskLevel]}
          strokeWidth={2}
        />
      )),
    [hazardZones],
  );

  // Memoize report markers to prevent re-instantiating marker components when user location moves
  const renderedMarkers = useMemo(
    () => filteredReports.map((report) => <ReportMarker key={report.id} report={report} />),
    [filteredReports],
  );

  const isPermissionDenied =
    permissionStatus === 'denied' || permissionStatus === 'restricted';

  const hasActiveFilter = searchText.trim().length > 0 || selectedGroupKey !== 'ALL';

  const connectionLabel = useMemo(
    () =>
      isOfflineMode
        ? '○ Mode Offline Aktif · laporan disimpan lokal'
        : reportsConnection === 'live'
          ? '● Live WebSocket'
          : reportsConnection === 'simulated'
            ? '● Live Stream (Simulasi Real-Time)'
            : reportsConnection === 'connecting'
              ? '◌ Menghubungkan… · laporan tersimpan tetap tersedia'
              : '○ Offline · menampilkan laporan tersimpan',
    [isOfflineMode, reportsConnection],
  );

  const createFabStyle = useMemo(
    () => [
      styles.createFab,
      {
        right: Math.max(insets.right, 16),
        bottom: nearestResult
          ? Math.max(insets.bottom, 12) + 86
          : Math.max(insets.bottom, 12) + 16,
      },
    ],
    [insets.bottom, insets.right, nearestResult],
  );

  const controlsContent = (
    <>
      <View style={styles.searchPanel}>
        <View style={styles.searchInputWrap}>
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Cari laporan (judul, kategori, keparahan)"
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            returnKeyType="search"
          />
          {searchText.length > 0 && (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
              onPress={handleClearSearch}
              style={styles.clearButton}
            >
              <Text style={styles.clearButtonText}>✕</Text>
            </AnimatedPressable>
          )}
        </View>

        <View style={styles.dropdownWrap}>
          <CategoryDropdown
            groups={categoryGroups}
            selectedKey={selectedGroupKey}
            includeAllOption
            allCount={reports.length}
            onSelect={handleCategorySelect}
          />
        </View>

        <View style={styles.metaRow}>
          <Text style={styles.connectionText} numberOfLines={1}>
            {connectionLabel}
          </Text>
          <Text style={styles.countText}>
            {filteredReports.length}/{reports.length} laporan
          </Text>
        </View>

        {hasActiveFilter && (
          <View style={styles.resultsContainer}>
            {filteredReports.length === 0 ? (
              <View style={styles.emptySearch}>
                <Text style={styles.emptySearchText}>
                  Tidak ada laporan yang cocok.
                </Text>
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={handleResetFilters}
                  style={styles.resetFilterBtn}
                >
                  <Text style={styles.resetFilterText}>Reset Filter</Text>
                </AnimatedPressable>
              </View>
            ) : (
              <ScrollView
                horizontal={!isLandscape}
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={
                  isLandscape ? styles.resultsListVertical : styles.resultsListHorizontal
                }
              >
                {filteredReports.slice(0, 6).map((item) => (
                  <AnimatedPressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => focusReportOnMap(item)}
                    style={[
                      styles.resultChip,
                      isLandscape && styles.resultChipVertical,
                    ]}
                  >
                    <Text style={styles.resultTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.resultMeta} numberOfLines={1}>
                      {SEVERITY_META[item.severity].label} · {item.syncStatus === 'PENDING_UPLOAD' ? 'Antre Sync' : 'Tersinkron'}
                    </Text>
                  </AnimatedPressable>
                ))}
              </ScrollView>
            )}
          </View>
        )}
      </View>

      {permissionStatus === 'undetermined' && userLocation === null && (
        <Animated.View
          entering={FadeIn.duration(240)}
          exiting={FadeOut.duration(180)}
          style={styles.locationPrompt}
        >
          <Text style={styles.promptTitle}>Gunakan lokasi Anda?</Text>
          <Text style={styles.promptBody}>
            Lokasi membantu memusatkan peta dan menghitung laporan terdekat.
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            onPress={handleRequestLocation}
            style={styles.locationButton}
          >
            <Text style={styles.locationButtonText}>Aktifkan lokasi</Text>
          </AnimatedPressable>
          <Text style={styles.fallbackText}>Peta tetap tersedia tanpa lokasi.</Text>
        </Animated.View>
      )}

      {isPermissionDenied && (
        <PermissionDeniedBanner status={permissionStatus as 'denied' | 'restricted'} />
      )}
    </>
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={[styles.responsiveShell, isLandscape && styles.responsiveShellLandscape]}>
        {isLandscape ? (
          <ScrollView
            style={[
              styles.landscapeSidebar,
              {
                width: isTablet ? 360 : 300,
                paddingLeft: insets.left,
              },
            ]}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {controlsContent}
          </ScrollView>
        ) : (
          <View
            style={{
              paddingLeft: insets.left,
              paddingRight: insets.right,
            }}
          >
            {controlsContent}
          </View>
        )}

        <View style={styles.mapContainer}>
          <MapView
            ref={mapRef}
            style={styles.map}
            initialRegion={initialRegion}
            showsUserLocation={!isPermissionDenied}
            showsMyLocationButton
            onMapReady={handleMapReady}
          >
            {renderedHazardZones}
            {renderedMarkers}
          </MapView>

          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Buat laporan baru"
            onPress={handleOpenCreateModal}
            style={createFabStyle}
          >
            <Text style={styles.createFabText}>+ Lapor</Text>
          </AnimatedPressable>

          {nearestResult && (
            <NearestReportHUD
              report={nearestResult.report}
              distanceMeters={nearestResult.distanceMeters}
            />
          )}
        </View>
      </View>

      <CreateReportModal
        visible={isCreateModalOpen}
        initialCoordinates={mapCenter}
        userLocation={userLocation}
        onClose={handleCloseCreateModal}
        onSubmit={handleCreateReport}
      />

      {!isMapReady && (
        <Animated.View exiting={FadeOut.duration(260)} style={styles.skeletonOverlay}>
          <MapLoadingSkeleton />
        </Animated.View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  responsiveShell: {
    flex: 1,
    flexDirection: 'column',
  },
  responsiveShellLandscape: {
    flexDirection: 'row',
  },
  landscapeSidebar: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: '#F8FAFC',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  mapContainer: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  skeletonOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
  },
  locationPrompt: {
    backgroundColor: '#FFFFFF',
    margin: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchPanel: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    paddingRight: 6,
  },
  searchInput: {
    flex: 1,
    height: 42,
    paddingHorizontal: 12,
    color: '#0F172A',
  },
  clearButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  dropdownWrap: {
    paddingVertical: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  connectionText: {
    flex: 1,
    color: '#64748B',
    fontSize: 11,
  },
  countText: {
    color: '#0F766E',
    fontSize: 11,
    fontWeight: '700',
  },
  resultsContainer: {
    marginTop: 8,
  },
  resultsListHorizontal: {
    gap: 8,
    paddingVertical: 2,
  },
  resultsListVertical: {
    gap: 6,
  },
  resultChip: {
    maxWidth: 210,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  resultChipVertical: {
    maxWidth: '100%',
  },
  resultTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  resultMeta: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  emptySearch: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  emptySearchText: {
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '600',
  },
  resetFilterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  resetFilterText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
  createFab: {
    position: 'absolute',
    backgroundColor: '#0F766E',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
  },
  createFabText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  promptTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
  },
  promptBody: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },
  locationButton: {
    backgroundColor: '#0F766E',
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  locationButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  fallbackText: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
});
