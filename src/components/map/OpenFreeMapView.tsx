import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { SEVERITY_META } from '../../utils/categoryGrouping';
import type { CivicReport, Coordinates, HazardZone, RiskLevel } from '../../types/civic';
import {
  buildBridgeScript,
  createCirclePolygon,
  latitudeDeltaToZoom,
  type MapRegion,
} from './openFreeMapHelpers';

export interface OpenFreeMapHandle {
  animateToRegion: (region: MapRegion, durationMs?: number) => void;
}

interface OpenFreeMapViewProps {
  initialRegion: MapRegion;
  reports: CivicReport[];
  hazardZones: HazardZone[];
  userLocation: Coordinates | null;
  showsUserLocation: boolean;
  isPickingCoordinates: boolean;
  onMapReady?: () => void;
  onMapPress?: (coordinate: Coordinates) => void;
  onRegionChangeComplete?: (region: MapRegion) => void;
  onSelectReport?: (report: CivicReport) => void;
}

type MapProvider = 'openfreemap' | 'carto';

interface SerializedMarker {
  id: string;
  latitude: number;
  longitude: number;
  color: string;
  shortCode: string;
  hasPhoto: boolean;
  label: string;
}

interface SerializedHazardFeature {
  type: 'Feature';
  properties: {
    id: string;
    fillColor: string;
    strokeColor: string;
  };
  geometry: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
}

interface BridgeMessage {
  type: 'ready' | 'moveEnd' | 'mapPress' | 'markerPress' | 'fallback' | 'error';
  region?: MapRegion;
  coordinate?: Coordinates;
  reportId?: string;
  provider?: MapProvider;
  reason?: string;
}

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

const DEFAULT_RECENTER_DELTA = 0.018;
const RECENTER_ANIMATION_MS = 350;
const BASE_URL = 'https://tiles.openfreemap.org';

function buildMapHtml(initialLat: number, initialLng: number, initialZoom: number): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link id="ml-css" rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.3.0/dist/maplibre-gl.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #e2e8f0; }
  .civic-marker {
    position: relative;
    width: 34px;
    height: 34px;
    border-radius: 17px;
    border: 2px solid #ffffff;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.28);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    font: 800 13px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  .civic-photo-dot {
    position: absolute;
    top: -2px;
    right: -2px;
    width: 10px;
    height: 10px;
    border-radius: 5px;
    background: #0f766e;
    border: 1.5px solid #ffffff;
    box-sizing: border-box;
  }
  .civic-user-dot {
    position: relative;
    width: 16px;
    height: 16px;
    border-radius: 8px;
    background: #2563eb;
    border: 2.5px solid #ffffff;
    box-shadow: 0 0 0 6px rgba(37, 99, 235, 0.22);
    pointer-events: none;
  }
</style>
</head>
<body>
<div id="map"></div>
<script>
(function () {
  var OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
  var CARTO_STYLE = {
    version: 8,
    sources: {
      carto: {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
          'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png'
        ],
        tileSize: 256
      }
    },
    layers: [{ id: 'carto-tiles', type: 'raster', source: 'carto', minzoom: 0, maxzoom: 20 }]
  };

  var map = null;
  var mapReady = false;
  var usingFallback = false;
  var styleLoaded = false;
  var styleTimeout = null;
  var pickingMode = false;
  var pendingReports = [];
  var pendingZones = { type: 'FeatureCollection', features: [] };
  var pendingUserLocation = null;
  var markerInstances = [];
  var userMarker = null;

  function post(payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function applyHazardZones() {
    if (!map || !map.isStyleLoaded()) return;
    var existing = map.getSource('hazard-zones');
    if (existing) {
      existing.setData(pendingZones);
      return;
    }
    map.addSource('hazard-zones', { type: 'geojson', data: pendingZones });
    map.addLayer({
      id: 'hazard-zones-fill',
      type: 'fill',
      source: 'hazard-zones',
      paint: {
        'fill-color': ['get', 'fillColor'],
        'fill-opacity': 1
      }
    });
    map.addLayer({
      id: 'hazard-zones-line',
      type: 'line',
      source: 'hazard-zones',
      paint: {
        'line-color': ['get', 'strokeColor'],
        'line-width': 2
      }
    });
  }

  function clearMarkers() {
    for (var i = 0; i < markerInstances.length; i += 1) {
      markerInstances[i].remove();
    }
    markerInstances = [];
  }

  function applyReports() {
    if (!map || !window.maplibregl) return;
    clearMarkers();
    for (var i = 0; i < pendingReports.length; i += 1) {
      (function (item) {
        var el = document.createElement('div');
        el.className = 'civic-marker';
        el.style.backgroundColor = item.color;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', item.label || item.shortCode);
        el.textContent = item.shortCode;
        if (item.hasPhoto) {
          var dot = document.createElement('span');
          dot.className = 'civic-photo-dot';
          el.appendChild(dot);
        }
        el.addEventListener('click', function (event) {
          if (pickingMode) return;
          event.stopPropagation();
          post({ type: 'markerPress', reportId: item.id });
        });
        var marker = new window.maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([item.longitude, item.latitude])
          .addTo(map);
        markerInstances.push(marker);
      })(pendingReports[i]);
    }
  }

  function applyUserLocation() {
    if (!map || !window.maplibregl) return;
    if (!pendingUserLocation) {
      if (userMarker) {
        userMarker.remove();
        userMarker = null;
      }
      return;
    }
    if (!userMarker) {
      var dot = document.createElement('div');
      dot.className = 'civic-user-dot';
      userMarker = new window.maplibregl.Marker({ element: dot, anchor: 'center' })
        .setLngLat([pendingUserLocation.longitude, pendingUserLocation.latitude])
        .addTo(map);
    } else {
      userMarker.setLngLat([pendingUserLocation.longitude, pendingUserLocation.latitude]);
    }
  }

  function switchToFallback(reason) {
    if (!map || usingFallback) return;
    usingFallback = true;
    if (styleTimeout) {
      clearTimeout(styleTimeout);
      styleTimeout = null;
    }
    try {
      map.setStyle(CARTO_STYLE);
      post({ type: 'fallback', provider: 'carto', reason: String(reason || '') });
    } catch (err) {
      post({ type: 'error', reason: err && err.message ? err.message : 'fallback_failed' });
    }
  }

  function initMap() {
    if (!window.maplibregl) {
      post({ type: 'error', reason: 'maplibre_unavailable' });
      return;
    }
    try {
      map = new window.maplibregl.Map({
        container: 'map',
        style: OPENFREEMAP_STYLE,
        center: [${initialLng}, ${initialLat}],
        zoom: ${initialZoom},
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false
      });
    } catch (err) {
      post({ type: 'error', reason: err && err.message ? err.message : 'webgl_init_failed' });
      return;
    }

    styleTimeout = setTimeout(function () {
      if (!styleLoaded) switchToFallback('style_timeout');
    }, 8000);

    map.on('style.load', function () {
      styleLoaded = true;
      if (styleTimeout) {
        clearTimeout(styleTimeout);
        styleTimeout = null;
      }
      applyHazardZones();
      applyReports();
      applyUserLocation();
      if (!mapReady) {
        mapReady = true;
        post({ type: 'ready' });
      }
    });

    map.on('error', function (evt) {
      if (!styleLoaded) {
        switchToFallback(evt && evt.error ? evt.error.message : 'style_error');
      }
    });

    map.on('click', function (evt) {
      if (!evt || !evt.lngLat) return;
      post({
        type: 'mapPress',
        coordinate: { latitude: evt.lngLat.lat, longitude: evt.lngLat.lng }
      });
    });

    map.on('moveend', function () {
      if (!map) return;
      var c = map.getCenter();
      var b = map.getBounds();
      post({
        type: 'moveEnd',
        region: {
          latitude: c.lat,
          longitude: c.lng,
          latitudeDelta: Math.abs(b.getNorth() - b.getSouth()),
          longitudeDelta: Math.abs(b.getEast() - b.getWest())
        }
      });
    });

    window.addEventListener('resize', function () {
      if (map) map.resize();
    });
  }

  window.__civicSetReports = function (reports) {
    pendingReports = Array.isArray(reports) ? reports : [];
    applyReports();
  };

  window.__civicSetHazardZones = function (featureCollection) {
    pendingZones = featureCollection || { type: 'FeatureCollection', features: [] };
    applyHazardZones();
  };

  window.__civicSetUserLocation = function (coords) {
    pendingUserLocation = coords || null;
    applyUserLocation();
  };

  window.__civicSetPicking = function (active) {
    pickingMode = Boolean(active);
  };

  window.__civicAnimateTo = function (params) {
    if (!map || !params) return;
    map.easeTo({
      center: [params.longitude, params.latitude],
      zoom: params.zoom,
      duration: typeof params.durationMs === 'number' ? params.durationMs : 300
    });
  };

  function loadScript(src, onSuccess, onFailure) {
    var script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = onSuccess;
    script.onerror = onFailure;
    document.head.appendChild(script);
  }

  loadScript(
    'https://unpkg.com/maplibre-gl@5.3.0/dist/maplibre-gl.js',
    initMap,
    function () {
      var css = document.getElementById('ml-css');
      if (css) css.href = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.3.0/dist/maplibre-gl.css';
      loadScript(
        'https://cdn.jsdelivr.net/npm/maplibre-gl@5.3.0/dist/maplibre-gl.js',
        initMap,
        function () { post({ type: 'error', reason: 'cdn_offline' }); }
      );
    }
  );
})();
</script>
</body>
</html>`;
}

function serializeReports(reports: CivicReport[]): SerializedMarker[] {
  return reports.map((report) => {
    const meta = SEVERITY_META[report.severity];
    return {
      id: report.id,
      latitude: report.coordinates.latitude,
      longitude: report.coordinates.longitude,
      color: meta.color,
      shortCode: meta.shortCode,
      hasPhoto: Boolean(report.photoUri),
      label: report.title,
    };
  });
}

function serializeHazardZones(hazardZones: HazardZone[]) {
  const features: SerializedHazardFeature[] = hazardZones
    .map((zone) => {
      const ring = createCirclePolygon(zone.center, zone.radiusMeters);
      if (ring.length === 0) return null;
      return {
        type: 'Feature' as const,
        properties: {
          id: zone.id,
          fillColor: RISK_LEVEL_COLORS[zone.riskLevel],
          strokeColor: RISK_LEVEL_STROKE_COLORS[zone.riskLevel],
        },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [ring],
        },
      };
    })
    .filter((feature): feature is SerializedHazardFeature => feature !== null);
  return { type: 'FeatureCollection' as const, features };
}

/**
 * Interactive vector map powered by OpenFreeMap + MapLibre GL inside WebView,
 * with automatic Carto Voyager raster fallback and offline retry handling.
 */
export const OpenFreeMapView = forwardRef<OpenFreeMapHandle, OpenFreeMapViewProps>(
  function OpenFreeMapView(
    {
      initialRegion,
      reports,
      hazardZones,
      userLocation,
      showsUserLocation,
      isPickingCoordinates,
      onMapReady,
      onMapPress,
      onRegionChangeComplete,
      onSelectReport,
    },
    ref,
  ) {
    const webViewRef = useRef<WebView<object>>(null);
    const readyRef = useRef(false);
    const hasNotifiedReadyRef = useRef(false);
    const pendingAnimationRef = useRef<{ region: MapRegion; durationMs: number } | null>(null);
    const reportsByIdRef = useRef<Map<string, CivicReport>>(new Map());
    const [webViewKey, setWebViewKey] = useState(0);
    const [mapError, setMapError] = useState(false);
    const [provider, setProvider] = useState<MapProvider>('openfreemap');

    useEffect(() => {
      const nextMap = new Map<string, CivicReport>();
      for (const report of reports) nextMap.set(report.id, report);
      reportsByIdRef.current = nextMap;
    }, [reports]);

    const html = useMemo(
      () =>
        buildMapHtml(
          initialRegion.latitude,
          initialRegion.longitude,
          latitudeDeltaToZoom(initialRegion.latitudeDelta),
        ),
      // Keep HTML immutable across re-renders so WebView never reloads.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [webViewKey],
    );

    const inject = useCallback((functionName: string, payload: unknown) => {
      if (!readyRef.current || !webViewRef.current) return;
      webViewRef.current.injectJavaScript(buildBridgeScript(functionName, payload));
    }, []);

    const notifyReadyOnce = useCallback(() => {
      if (hasNotifiedReadyRef.current) return;
      hasNotifiedReadyRef.current = true;
      onMapReady?.();
    }, [onMapReady]);

    const flushStateToMap = useCallback(() => {
      inject('__civicSetHazardZones', serializeHazardZones(hazardZones));
      inject('__civicSetReports', serializeReports(reports));
      inject('__civicSetUserLocation', showsUserLocation ? userLocation : null);
      inject('__civicSetPicking', isPickingCoordinates);
      if (pendingAnimationRef.current) {
        const { region, durationMs } = pendingAnimationRef.current;
        pendingAnimationRef.current = null;
        inject('__civicAnimateTo', {
          latitude: region.latitude,
          longitude: region.longitude,
          zoom: latitudeDeltaToZoom(region.latitudeDelta),
          durationMs,
        });
      }
    }, [hazardZones, inject, isPickingCoordinates, reports, showsUserLocation, userLocation]);

    useEffect(() => {
      inject('__civicSetReports', serializeReports(reports));
    }, [inject, reports]);

    useEffect(() => {
      inject('__civicSetHazardZones', serializeHazardZones(hazardZones));
    }, [hazardZones, inject]);

    useEffect(() => {
      inject('__civicSetUserLocation', showsUserLocation ? userLocation : null);
    }, [inject, showsUserLocation, userLocation]);

    useEffect(() => {
      inject('__civicSetPicking', isPickingCoordinates);
    }, [inject, isPickingCoordinates]);

    useImperativeHandle(
      ref,
      () => ({
        animateToRegion(region: MapRegion, durationMs = 300) {
          if (!readyRef.current) {
            pendingAnimationRef.current = { region, durationMs };
            return;
          }
          inject('__civicAnimateTo', {
            latitude: region.latitude,
            longitude: region.longitude,
            zoom: latitudeDeltaToZoom(region.latitudeDelta),
            durationMs,
          });
        },
      }),
      [inject],
    );

    const handleMessage = useCallback(
      (event: WebViewMessageEvent) => {
        let message: BridgeMessage;
        try {
          message = JSON.parse(event.nativeEvent.data) as BridgeMessage;
        } catch {
          return;
        }

        if (message.type === 'ready') {
          readyRef.current = true;
          setMapError(false);
          flushStateToMap();
          notifyReadyOnce();
          return;
        }
        if (message.type === 'fallback') {
          setProvider('carto');
          return;
        }
        if (message.type === 'error') {
          setMapError(true);
          notifyReadyOnce();
          return;
        }
        if (message.type === 'mapPress' && message.coordinate) {
          onMapPress?.(message.coordinate);
          return;
        }
        if (message.type === 'moveEnd' && message.region) {
          onRegionChangeComplete?.(message.region);
          return;
        }
        if (message.type === 'markerPress' && message.reportId) {
          const found = reportsByIdRef.current.get(message.reportId);
          if (found) onSelectReport?.(found);
        }
      },
      [flushStateToMap, notifyReadyOnce, onMapPress, onRegionChangeComplete, onSelectReport],
    );

    const handleRetry = useCallback(() => {
      readyRef.current = false;
      setMapError(false);
      setProvider('openfreemap');
      setWebViewKey((current) => current + 1);
    }, []);

    const handleWebViewFailure = useCallback(() => {
      setMapError(true);
      notifyReadyOnce();
    }, [notifyReadyOnce]);

    const handleRecenter = useCallback(() => {
      if (!userLocation) return;
      inject('__civicAnimateTo', {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        zoom: latitudeDeltaToZoom(DEFAULT_RECENTER_DELTA),
        durationMs: RECENTER_ANIMATION_MS,
      });
    }, [inject, userLocation]);

    return (
      <View style={styles.container}>
        <WebView<object>
          key={webViewKey}
          ref={webViewRef}
          source={{ html, baseUrl: BASE_URL }}
          style={styles.webView}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['*']}
          mixedContentMode="compatibility"
          androidLayerType="hardware"
          allowsInlineMediaPlayback
          scrollEnabled={false}
          overScrollMode="never"
          onMessage={handleMessage}
          onError={handleWebViewFailure}
          onRenderProcessGone={handleWebViewFailure}
        />

        {provider === 'carto' && !mapError && (
          <View style={styles.fallbackPill} pointerEvents="none">
            <Text style={styles.fallbackPillText}>Peta cadangan (Carto)</Text>
          </View>
        )}

        <View style={styles.attributionPill} pointerEvents="none">
          <Text style={styles.attributionText}>
            {provider === 'openfreemap' ? 'OpenFreeMap · OpenStreetMap' : 'CARTO · OpenStreetMap'}
          </Text>
        </View>

        {showsUserLocation && userLocation && !isPickingCoordinates && !mapError && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Pusatkan ke lokasi saya"
            onPress={handleRecenter}
            style={styles.recenterButton}
          >
            <Text style={styles.recenterGlyph}>◎</Text>
          </AnimatedPressable>
        )}

        {mapError && (
          <View style={styles.errorOverlay}>
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Peta tidak dapat dimuat</Text>
              <Text style={styles.errorMessage}>
                Periksa koneksi internet perangkat lalu coba muat ulang peta.
              </Text>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Coba muat ulang peta"
                onPress={handleRetry}
                style={styles.retryButton}
              >
                <Text style={styles.retryButtonText}>Coba Muat Ulang</Text>
              </AnimatedPressable>
            </View>
          </View>
        )}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E2E8F0',
  },
  webView: {
    flex: 1,
    backgroundColor: '#E2E8F0',
  },
  fallbackPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
  },
  fallbackPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  attributionPill: {
    position: 'absolute',
    left: 8,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
  },
  attributionText: {
    color: '#475569',
    fontSize: 9,
    fontWeight: '600',
  },
  recenterButton: {
    position: 'absolute',
    right: 12,
    bottom: 112,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 4,
  },
  recenterGlyph: {
    color: '#0F766E',
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '700',
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(241, 245, 249, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  errorCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 18,
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  errorTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  errorMessage: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },
  retryButton: {
    marginTop: 16,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 11,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
