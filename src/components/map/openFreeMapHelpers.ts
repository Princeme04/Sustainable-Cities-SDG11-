export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

const EARTH_RADIUS_METERS = 6_371_000;
const MIN_ZOOM = 1;
const MAX_ZOOM = 20;
const DEFAULT_ZOOM = 14;
const DEFAULT_CIRCLE_STEPS = 48;

/**
 * Converts a React Native latitudeDelta into a clamped MapLibre zoom level.
 */
export function latitudeDeltaToZoom(latitudeDelta: number): number {
  if (!Number.isFinite(latitudeDelta) || latitudeDelta <= 0) {
    return DEFAULT_ZOOM;
  }
  const zoom = Math.log2(360 / latitudeDelta);
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

/**
 * Generates a closed GeoJSON [lng, lat] polygon ring approximating a meter-radius circle.
 */
export function createCirclePolygon(
  center: { latitude: number; longitude: number },
  radiusMeters: number,
  steps = DEFAULT_CIRCLE_STEPS,
): [number, number][] {
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0 || steps < 3) {
    return [];
  }
  const angularRadius = radiusMeters / EARTH_RADIUS_METERS;
  const centerLatRad = (center.latitude * Math.PI) / 180;
  const centerLngRad = (center.longitude * Math.PI) / 180;
  const ring: [number, number][] = [];

  for (let index = 0; index <= steps; index += 1) {
    const bearing = (2 * Math.PI * index) / steps;
    const sinLat =
      Math.sin(centerLatRad) * Math.cos(angularRadius) +
      Math.cos(centerLatRad) * Math.sin(angularRadius) * Math.cos(bearing);
    const pointLatRad = Math.asin(Math.max(-1, Math.min(1, sinLat)));
    const pointLngRad =
      centerLngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularRadius) * Math.cos(centerLatRad),
        Math.cos(angularRadius) - Math.sin(centerLatRad) * Math.sin(pointLatRad),
      );
    ring.push([(pointLngRad * 180) / Math.PI, (pointLatRad * 180) / Math.PI]);
  }

  return ring;
}

/**
 * Safely serializes data into an inline JS call for WebView `injectJavaScript`.
 */
export function buildBridgeScript(functionName: string, payload: unknown): string {
  const safeJson = JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `(function(){if(typeof window[${JSON.stringify(functionName)}]==='function'){window[${JSON.stringify(functionName)}](${safeJson});}})();true;`;
}
