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
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  FadeOutDown,
  FadeOutUp,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Circle, type MapPressEvent, type Region } from 'react-native-maps';
import { useCivicStore } from '../store/useCivicStore';
import { requestLocationForMap, useLocationTracking } from '../hooks/useLocationTracking';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { calculateHaversineDistance } from '../utils/spatial';
import { ReportMarker } from '../components/map/ReportMarker';
import { PermissionDeniedBanner } from '../components/map/PermissionDeniedBanner';
import { NearestReportHUD } from '../components/map/NearestReportHUD';
import { MapLoadingSkeleton } from '../components/map/MapLoadingSkeleton';
import { CreateReportModal } from '../components/map/CreateReportModal';
import { ReportDetailsModal } from '../components/map/ReportDetailsModal';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { CategoryDropdown } from '../components/ui/CategoryDropdown';
import { groupRelatedCategories, SEVERITY_META } from '../utils/categoryGrouping';
import type { Coordinates, CivicReport, RiskLevel } from '../types/civic';
import { reportSearch } from '../services/reportSearch';
import {
  fetchCivicReports,
  isSupabaseConfigured,
  subscribeToCivicReports,
} from '../services/supabaseReports';

const MALANG_FALLBACK: Coordinates = {
  latitude: -7.9666,
  longitude: 112.6326,
};

const DEFAULT_DELTA = 0.035;
const FOCUS_DELTA = 0.014;
const FOCUS_ANIMATION_MS = 350;
const PICKER_TAP_ANIMATION_MS = 220;
const SKELETON_FALLBACK_TIMEOUT_MS = 1200;
const COORDINATE_DECIMALS = 5;
const MAX_SEARCH_CHIPS = 6;
const LANDSCAPE_HUD_WIDTH = 352;
const HANDLE_HIT_SLOP = { top: 6, bottom: 14, left: 18, right: 18 };
const REPORT_PROXIMITY_RADIUS_METERS = 150;
const REPORT_PROXIMITY_RESET_METERS = 250;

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

/**
 * Finds the report closest to the given coordinates.
 * Returns the report and its distance in meters, or null if no reports exist.
 */
function findNearestReport(
  origin: Coordinates,
  reports: CivicReport[],
): { report: CivicReport; distanceMeters: number } | null {
  if (reports.length === 0) return null;

  let nearestReport = reports[0];
  let shortestDistance = calculateHaversineDistance(origin, nearestReport.coordinates);

  for (let i = 1; i < reports.length; i++) {
    const distance = calculateHaversineDistance(origin, reports[i].coordinates);
    if (distance < shortestDistance) {
      shortestDistance = distance;
      nearestReport = reports[i];
    }
  }

  return { report: nearestReport, distanceMeters: shortestDistance };
}

const ENTER_CUBIC = Easing.out(Easing.cubic);
const EXIT_CUBIC = Easing.in(Easing.cubic);
const DRAWER_ENTER_MS = 220;
const DRAWER_EXIT_MS = 180;
const DRAWER_SLIDE_TIMING = {
  duration: 280,
  easing: Easing.bezier(0.22, 1, 0.36, 1),
  reduceMotion: ReduceMotion.System,
};
const CHEVRON_TIMING = {
  duration: 260,
  easing: Easing.bezier(0.22, 1, 0.36, 1),
  reduceMotion: ReduceMotion.System,
};

function getChevronTargetRotation(isLandscape: boolean, collapsed: boolean): number {
  if (isLandscape) {
    return collapsed ? 90 : -90;
  }
  return collapsed ? 180 : 0;
}

/**
 * Attached pull-tab handle mounted at the center-bottom (portrait) or
 * center-right (landscape) edge of the filter drawer with a smoothly rotating
 * chevron indicator that follows orientation and open/closed state.
 */
function DrawerToggleHandle({
  collapsed,
  hasActiveFilter,
  isLandscape,
  onToggle,
}: {
  collapsed: boolean;
  hasActiveFilter: boolean;
  isLandscape: boolean;
  onToggle: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(getChevronTargetRotation(isLandscape, collapsed));

  useEffect(() => {
    const target = getChevronTargetRotation(isLandscape, collapsed);
    if (reduceMotion) {
      cancelAnimation(rotation);
      rotation.set(target);
      return;
    }
    rotation.set(withTiming(target, CHEVRON_TIMING));
    return () => {
      cancelAnimation(rotation);
    };
  }, [collapsed, isLandscape, reduceMotion, rotation]);

  const chevronRotateStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <AnimatedPressable
      scaleTo={0.96}
      hitSlop={HANDLE_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={
        collapsed ? 'Buka drawer filter pencarian' : 'Tutup drawer filter pencarian'
      }
      accessibilityState={{ expanded: !collapsed }}
      onPress={onToggle}
      style={[
        styles.drawerHandle,
        isLandscape ? styles.drawerHandleLandscape : styles.drawerHandlePortrait,
      ]}
    >
      <Animated.View style={chevronRotateStyle}>
        <View style={[styles.handleChevron, styles.handleChevronUp]} />
      </Animated.View>
      {collapsed && hasActiveFilter && (
        <Animated.View
          entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}
          style={styles.activeFilterDot}
        />
      )}
    </AnimatedPressable>
  );
}

/**
 * Full-map interactive coordinate picker overlay with center pin and confirm/cancel controls.
 */
function MapCoordinatePickerOverlay({
  coordinates,
  bottomInset,
  onCancel,
  onConfirm,
}: {
  coordinates: Coordinates;
  bottomInset: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <Animated.View
        entering={FadeInUp.duration(DRAWER_ENTER_MS).easing(ENTER_CUBIC).reduceMotion(ReduceMotion.System)}
        exiting={FadeOutUp.duration(DRAWER_EXIT_MS).easing(EXIT_CUBIC).reduceMotion(ReduceMotion.System)}
        style={styles.pickerTopCard}
        pointerEvents="none"
      >
        <Text style={styles.pickerTopTitle}>Pilih Titik Lokasi Kejadian</Text>
        <Text style={styles.pickerTopSubtitle}>
          Geser peta atau ketuk titik lokasi ·{' '}
          {coordinates.latitude.toFixed(COORDINATE_DECIMALS)},{' '}
          {coordinates.longitude.toFixed(COORDINATE_DECIMALS)}
        </Text>
      </Animated.View>

      <Animated.View
        entering={FadeIn.duration(200).easing(ENTER_CUBIC).reduceMotion(ReduceMotion.System)}
        exiting={FadeOut.duration(140).easing(EXIT_CUBIC).reduceMotion(ReduceMotion.System)}
        pointerEvents="none"
        style={styles.mapCenterPinWrap}
      >
        <View style={styles.mapPinHead}>
          <View style={styles.mapPinInnerDot} />
        </View>
        <View style={styles.mapPinStem} />
        <View style={styles.mapPinShadow} />
      </Animated.View>

      <Animated.View
        entering={FadeInDown.duration(DRAWER_ENTER_MS).easing(ENTER_CUBIC).reduceMotion(ReduceMotion.System)}
        exiting={FadeOutDown.duration(DRAWER_EXIT_MS).easing(EXIT_CUBIC).reduceMotion(ReduceMotion.System)}
        style={[styles.pickerBottomBar, { bottom: Math.max(bottomInset, 12) + 12 }]}
      >
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Batal memilih titik peta"
          onPress={onCancel}
          style={styles.pickerCancelBtn}
        >
          <Text style={styles.pickerCancelText}>Batal</Text>
        </AnimatedPressable>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Gunakan titik koordinat ini"
          onPress={onConfirm}
          style={styles.pickerConfirmBtn}
        >
          <Text style={styles.pickerConfirmText}>Gunakan Titik Ini</Text>
        </AnimatedPressable>
      </Animated.View>
    </>
  );
}

export default function MapDashboardScreen() {
  const { startTracking, stopTracking } = useLocationTracking();
  const insets = useSafeAreaInsets();
  const { isLandscape, isTablet } = useResponsiveLayout();

  const userLocation = useCivicStore((state) => state.userLocation);
  const hasUserLocation = userLocation !== null;
  const permissionStatus = useCivicStore((state) => state.locationPermissionStatus);
  const reports = useCivicStore((state) => state.reports);
  const isOfflineMode = useCivicStore((state) => state.isOfflineMode);
  const addReport = useCivicStore((state) => state.addReport);
  const enqueueOfflineReport = useCivicStore((state) => state.enqueueOfflineReport);
  const setReportsConnection = useCivicStore((state) => state.setReportsConnection);
  const hazardZones = useCivicStore((state) => state.hazardZones);

  const [searchText, setSearchText] = useState('');
  const [selectedGroupKey, setSelectedGroupKey] = useState('ALL');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [filteredReports, setFilteredReports] = useState(reports);
  const [isMapReady, setIsMapReady] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isControlsCollapsed, setIsControlsCollapsed] = useState(false);
  const [isPickingCoordinates, setIsPickingCoordinates] = useState(false);
  const [pickedCoordinates, setPickedCoordinates] = useState<Coordinates | null>(null);
  const [pickerDraftCoordinates, setPickerDraftCoordinates] = useState<Coordinates>(MALANG_FALLBACK);
  const [isNearestDetailsOpen, setIsNearestDetailsOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<CivicReport | null>(null);
  const proximityNotifiedIds = useRef(new Set<string>());
  const proximityCheckBusy = useRef(false);
  const selfCreatedReportIds = useRef(new Set<string>());

  const categoryGroups = useMemo(() => groupRelatedCategories(reports), [reports]);

  useEffect(() => {
    if (hasUserLocation) void startTracking();
    else stopTracking();
    return stopTracking;
  }, [hasUserLocation, startTracking, stopTracking]);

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
    if (!userLocation || reports.length === 0 || proximityCheckBusy.current) return;
    proximityCheckBusy.current = true;
    void Notifications.getPermissionsAsync()
      .then(({ granted }) => {
        if (!granted) return;
        for (const report of reports) {
          const distance = calculateHaversineDistance(userLocation, report.coordinates);
          if (distance > REPORT_PROXIMITY_RESET_METERS) {
            proximityNotifiedIds.current.delete(report.id);
          } else if (
            distance <= REPORT_PROXIMITY_RADIUS_METERS &&
            !proximityNotifiedIds.current.has(report.id) &&
            !selfCreatedReportIds.current.has(report.id)
          ) {
            proximityNotifiedIds.current.add(report.id);
            void Notifications.scheduleNotificationAsync({
              content: {
                title: 'Hambatan di sekitar Anda',
                body: report.title,
                data: { reportId: report.id },
                sound: 'default',
              },
              trigger: null,
            });
          }
        }
      })
      .finally(() => { proximityCheckBusy.current = false; });
  }, [reports, userLocation]);

  useEffect(() => {
    reportSearch.publishQuery({
      text: searchText,
      category: selectedGroupKey,
      categories: selectedCategories,
    });
  }, [searchText, selectedGroupKey, selectedCategories]);

  useEffect(() => reportSearch.subscribe(setFilteredReports), []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setReportsConnection('offline');
      return undefined;
    }

    let active = true;
    void fetchCivicReports()
      .then((remoteReports) => {
        if (!active) return;
        remoteReports.forEach(addReport);
        setReportsConnection('live');
      })
      .catch(() => {
        if (active) setReportsConnection('offline');
      });
    const unsubscribe = subscribeToCivicReports((report) => addReport(report));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [addReport, setReportsConnection]);

  const reduceMotion = useReducedMotion();
  const drawerProgress = useSharedValue(1);
  const drawerHeight = useSharedValue(0);
  const sidebarWidth = isTablet ? 360 : 300;
  const shouldShowDrawer = !isControlsCollapsed && !isPickingCoordinates;

  useEffect(() => {
    const target = shouldShowDrawer ? 1 : 0;
    if (reduceMotion) {
      cancelAnimation(drawerProgress);
      drawerProgress.set(target);
      return;
    }
    drawerProgress.set(withTiming(target, DRAWER_SLIDE_TIMING));
    return () => {
      cancelAnimation(drawerProgress);
    };
  }, [drawerProgress, reduceMotion, shouldShowDrawer]);

  const portraitDrawerStyle = useAnimatedStyle(() => {
    const distance = drawerHeight.value;
    return {
      opacity: distance === 0 && drawerProgress.value === 0 ? 0 : 1,
      transform: [{ translateY: -(1 - drawerProgress.value) * distance }],
    };
  });

  const landscapeDrawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -(1 - drawerProgress.value) * sidebarWidth }],
  }));

  const mapRef = useRef<MapView>(null);
  const userLocationRef = useRef(userLocation);
  const hasAnimatedToUserRef = useRef(false);

  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  const mapCenter = userLocation ?? MALANG_FALLBACK;

  // Stable initial region computed once on mount to prevent MapView prop churn
  const initialRegion: Region = useMemo(
    () => ({
      latitude: (userLocation ?? MALANG_FALLBACK).latitude,
      longitude: (userLocation ?? MALANG_FALLBACK).longitude,
      latitudeDelta: DEFAULT_DELTA,
      longitudeDelta: DEFAULT_DELTA,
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
      FOCUS_ANIMATION_MS,
    );
  }, []);

  const handleStartPickFromMap = useCallback((startCoordinates: Coordinates) => {
    Keyboard.dismiss();
    setPickerDraftCoordinates(startCoordinates);
    setIsPickingCoordinates(true);
    mapRef.current?.animateToRegion(
      {
        latitude: startCoordinates.latitude,
        longitude: startCoordinates.longitude,
        latitudeDelta: FOCUS_DELTA,
        longitudeDelta: FOCUS_DELTA,
      },
      FOCUS_ANIMATION_MS,
    );
  }, []);

  const handleMapPress = useCallback(
    (event: MapPressEvent) => {
      if (!isPickingCoordinates) return;
      const tappedCoordinate = event.nativeEvent.coordinate;
      setPickerDraftCoordinates(tappedCoordinate);
      mapRef.current?.animateToRegion(
        {
          latitude: tappedCoordinate.latitude,
          longitude: tappedCoordinate.longitude,
          latitudeDelta: FOCUS_DELTA,
          longitudeDelta: FOCUS_DELTA,
        },
        PICKER_TAP_ANIMATION_MS,
      );
    },
    [isPickingCoordinates],
  );

  const handleConfirmPickedCoordinates = useCallback(() => {
    setPickedCoordinates(pickerDraftCoordinates);
    setIsPickingCoordinates(false);
  }, [pickerDraftCoordinates]);

  const handleCreateReport = useCallback(
    (newReport: CivicReport) => {
      selfCreatedReportIds.current.add(newReport.id);
      enqueueOfflineReport(newReport);
      setPickedCoordinates(null);
      setIsCreateModalOpen(false);
      focusReportOnMap(newReport);
    },
    [enqueueOfflineReport, focusReportOnMap],
  );

  // Stable onMapReady callback to prevent passing new references on every render
  const handleMapReady = useCallback(() => {
    setIsMapReady(true);
    if (userLocationRef.current && !hasAnimatedToUserRef.current && mapRef.current) {
      hasAnimatedToUserRef.current = true;
      mapRef.current.animateToRegion(
        {
          latitude: userLocationRef.current.latitude,
          longitude: userLocationRef.current.longitude,
          latitudeDelta: DEFAULT_DELTA,
          longitudeDelta: DEFAULT_DELTA,
        },
        FOCUS_ANIMATION_MS,
      );
    }
  }, []);

  // Animate once when user location becomes available after map is mounted
  useEffect(() => {
    if (userLocation && !hasAnimatedToUserRef.current && mapRef.current) {
      hasAnimatedToUserRef.current = true;
      mapRef.current.animateToRegion(
        {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
          latitudeDelta: DEFAULT_DELTA,
          longitudeDelta: DEFAULT_DELTA,
        },
        FOCUS_ANIMATION_MS,
      );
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
    () => filteredReports.map((report) => (
      <ReportMarker key={report.id} report={report} onSelect={setSelectedReport} />
    )),
    [filteredReports],
  );

  const isPermissionDenied =
    permissionStatus === 'denied' || permissionStatus === 'restricted';

  const hasActiveFilter = searchText.trim().length > 0 || selectedGroupKey !== 'ALL';

  const offlineStatusLabel = isOfflineMode
    ? '○ Mode Offline Aktif · laporan disimpan lokal'
    : null;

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
            <Animated.View
              entering={FadeIn.duration(150).easing(ENTER_CUBIC).reduceMotion(ReduceMotion.System)}
              exiting={FadeOut.duration(120).easing(EXIT_CUBIC).reduceMotion(ReduceMotion.System)}
            >
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Hapus pencarian"
                onPress={() => setSearchText('')}
                style={styles.clearButton}
              >
                <Text style={styles.clearButtonText}>✕</Text>
              </AnimatedPressable>
            </Animated.View>
          )}
        </View>

        <View style={styles.dropdownWrap}>
          <CategoryDropdown
            groups={categoryGroups}
            selectedKey={selectedGroupKey}
            includeAllOption
            allCount={reports.length}
            menuTitle="Filter Kategori Hambatan"
            onSelect={(selection) => {
              setSelectedGroupKey(selection.key);
              setSelectedCategories(selection.rawCategories);
            }}
          />
        </View>

        <View style={styles.metaRow}>
          {offlineStatusLabel ? (
            <Text style={styles.connectionText} numberOfLines={1}>
              {offlineStatusLabel}
            </Text>
          ) : (
            <View />
          )}
          <Text style={styles.countText}>
            {filteredReports.length}/{reports.length} laporan
          </Text>
        </View>

        {hasActiveFilter && (
          <Animated.View
            entering={FadeIn.duration(200).easing(ENTER_CUBIC).reduceMotion(ReduceMotion.System)}
            exiting={FadeOut.duration(150).easing(EXIT_CUBIC).reduceMotion(ReduceMotion.System)}
            style={styles.resultsContainer}
          >
            {filteredReports.length === 0 ? (
              <View style={styles.emptySearch}>
                <Text style={styles.emptySearchText}>
                  Tidak ada laporan yang cocok.
                </Text>
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSearchText('');
                    setSelectedGroupKey('ALL');
                    setSelectedCategories([]);
                  }}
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
                {filteredReports.slice(0, MAX_SEARCH_CHIPS).map((item) => (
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
                      {SEVERITY_META[item.severity].label} ·{' '}
                      {item.syncStatus === 'PENDING_UPLOAD' ? 'Antre Sync' : 'Tersinkron'}
                    </Text>
                  </AnimatedPressable>
                ))}
              </ScrollView>
            )}
          </Animated.View>
        )}
      </View>

      {permissionStatus === 'undetermined' && userLocation === null && (
        <Animated.View
          entering={FadeIn.duration(240).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(180).easing(Easing.in(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          style={styles.locationPrompt}
        >
          <Text style={styles.promptTitle}>Gunakan lokasi Anda?</Text>
          <Text style={styles.promptBody}>
            Lokasi membantu memusatkan peta dan menghitung laporan terdekat.
          </Text>
          <AnimatedPressable
            accessibilityRole="button"
            onPress={() => void requestLocationForMap(() => { void startTracking(); })}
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
      keyboardVerticalOffset={
        Platform.OS === 'ios'
          ? Math.max(insets.top, 8) + (isLandscape ? 40 : 42)
          : 0
      }
    >
      <View style={styles.responsiveShell}>
        <View style={styles.mapContainer}>
          <MapView
            ref={mapRef}
            style={styles.map}
            initialRegion={initialRegion}
            showsUserLocation={!isPermissionDenied}
            showsMyLocationButton
            onMapReady={handleMapReady}
            onPress={handleMapPress}
            onRegionChangeComplete={(region) => {
              if (isPickingCoordinates) {
                setPickerDraftCoordinates({
                  latitude: region.latitude,
                  longitude: region.longitude,
                });
              }
            }}
          >
            {renderedHazardZones}
            {renderedMarkers}
          </MapView>

          {isLandscape ? (
            <Animated.View
              pointerEvents={isPickingCoordinates ? 'none' : 'box-none'}
              style={[
                styles.landscapeSidebarOverlay,
                landscapeDrawerStyle,
              ]}
            >
              <View
                pointerEvents={shouldShowDrawer ? 'auto' : 'none'}
                accessibilityElementsHidden={!shouldShowDrawer}
                importantForAccessibility={shouldShowDrawer ? 'auto' : 'no-hide-descendants'}
                style={[styles.landscapeSidebar, { width: sidebarWidth, paddingLeft: insets.left }]}
              >
                <ScrollView
                  contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 15) }}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {controlsContent}
                </ScrollView>
              </View>

              {!isPickingCoordinates && (
                <DrawerToggleHandle
                  collapsed={isControlsCollapsed}
                  hasActiveFilter={hasActiveFilter}
                  isLandscape
                  onToggle={() => {
                    if (!isControlsCollapsed) Keyboard.dismiss();
                    setIsControlsCollapsed((collapsed) => !collapsed);
                  }}
                />
              )}
            </Animated.View>
          ) : (
            <Animated.View
              pointerEvents={isPickingCoordinates ? 'none' : 'box-none'}
              style={[styles.topDrawerOverlay, portraitDrawerStyle]}
            >
              <View
                pointerEvents={shouldShowDrawer ? 'auto' : 'none'}
                accessibilityElementsHidden={!shouldShowDrawer}
                importantForAccessibility={shouldShowDrawer ? 'auto' : 'no-hide-descendants'}
                onLayout={(event) => {
                  const nextHeight = event.nativeEvent.layout.height;
                  if (nextHeight > 0) drawerHeight.set(nextHeight);
                }}
                style={[
                  styles.topDrawer,
                  {
                    paddingLeft: insets.left,
                    paddingRight: insets.right,
                  },
                ]}
              >
                {controlsContent}
              </View>

              {!isPickingCoordinates && (
                <DrawerToggleHandle
                  collapsed={isControlsCollapsed}
                  hasActiveFilter={hasActiveFilter}
                  isLandscape={false}
                  onToggle={() => {
                    if (!isControlsCollapsed) Keyboard.dismiss();
                    setIsControlsCollapsed((collapsed) => !collapsed);
                  }}
                />
              )}
            </Animated.View>
          )}

          {isPickingCoordinates ? (
            <MapCoordinatePickerOverlay
              coordinates={pickerDraftCoordinates}
              bottomInset={insets.bottom}
              onCancel={() => setIsPickingCoordinates(false)}
              onConfirm={handleConfirmPickedCoordinates}
            />
          ) : (
            <Animated.View
              entering={FadeInDown.duration(240).easing(ENTER_CUBIC).reduceMotion(ReduceMotion.System)}
              exiting={FadeOutDown.duration(160).easing(EXIT_CUBIC).reduceMotion(ReduceMotion.System)}
              pointerEvents="box-none"
              style={[
                styles.bottomOverlay,
                isLandscape
                  ? {
                      right: Math.max(insets.right, 16),
                      bottom: Math.max(insets.bottom, 12) + 8,
                      width: LANDSCAPE_HUD_WIDTH,
                    }
                  : {
                      left: Math.max(insets.left, 16),
                      right: Math.max(insets.right, 16),
                      bottom: Math.max(insets.bottom, 12) + 8,
                    },
              ]}
            >
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Buat laporan baru"
                onPress={() => setIsCreateModalOpen(true)}
                style={styles.createFab}
              >
                <Text style={styles.createFabText}>+ Lapor</Text>
              </AnimatedPressable>

              {nearestResult && (
                <NearestReportHUD
                  report={nearestResult.report}
                  distanceMeters={nearestResult.distanceMeters}
                  expanded={isNearestDetailsOpen}
                  onToggle={() => setIsNearestDetailsOpen((open) => !open)}
                  onFocusReport={() => focusReportOnMap(nearestResult.report)}
                />
              )}
            </Animated.View>
          )}
        </View>
      </View>

      <CreateReportModal
        visible={isCreateModalOpen && !isPickingCoordinates}
        initialCoordinates={mapCenter}
        userLocation={userLocation}
        pickedCoordinates={pickedCoordinates}
        onPickFromMap={handleStartPickFromMap}
        onClearPickedCoordinates={() => setPickedCoordinates(null)}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateReport}
      />

      <ReportDetailsModal
        key={selectedReport?.id ?? 'closed'}
        report={selectedReport}
        onClose={() => setSelectedReport(null)}
      />

      {!isMapReady && (
        <Animated.View
          exiting={FadeOut.duration(300).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          style={styles.skeletonOverlay}
        >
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
  topDrawerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 12,
  },
  topDrawer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 6,
  },
  landscapeSidebarOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    zIndex: 12,
  },
  landscapeSidebar: {
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#CBD5E1',
    shadowColor: '#000000',
    shadowOffset: { width: 3, height: 0 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 6,
  },
  mapContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  drawerHandle: {
    zIndex: 12,
    elevation: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
  },
  drawerHandlePortrait: {
    marginTop: -1,
    alignSelf: 'center',
    minWidth: 64,
    minHeight: 32,
    paddingTop: 2,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  drawerHandleLandscape: {
    marginLeft: -1,
    alignSelf: 'center',
    minWidth: 32,
    minHeight: 58,
    paddingLeft: 2,
    borderWidth: 1,
    borderLeftWidth: 0,
    borderTopRightRadius: 14,
    borderBottomRightRadius: 14,
  },
  handleChevron: {
    width: 9,
    height: 9,
    borderTopWidth: 2.2,
    borderLeftWidth: 2.2,
    borderColor: '#0F766E',
  },
  handleChevronUp: {
    transform: [{ translateY: 2 }, { rotate: '45deg' }],
  },
  activeFilterDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0F766E',
  },
  bottomOverlay: {
    position: 'absolute',
    gap: 10,
  },
  createFab: {
    alignSelf: 'flex-end',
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
  pickerTopCard: {
    position: 'absolute',
    top: 14,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: 'center',
    maxWidth: '90%',
  },
  pickerTopTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  pickerTopSubtitle: {
    color: '#CCFBF1',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  mapCenterPinWrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 32,
    height: 44,
    marginLeft: -16,
    marginTop: -40,
    alignItems: 'center',
  },
  mapPinHead: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#0F766E',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  mapPinInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  mapPinStem: {
    width: 3,
    height: 12,
    backgroundColor: '#0F766E',
  },
  mapPinShadow: {
    width: 8,
    height: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  pickerBottomBar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
  },
  pickerCancelBtn: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 4,
  },
  pickerCancelText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  pickerConfirmBtn: {
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
  },
  pickerConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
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
    backgroundColor: '#F8FAFC',
    marginHorizontal: 14,
    marginBottom: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchPanel: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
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
  promptTitle: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '700',
  },
  promptBody: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  locationButton: {
    backgroundColor: '#0F766E',
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  locationButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  fallbackText: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 6,
    textAlign: 'center',
  },
});
