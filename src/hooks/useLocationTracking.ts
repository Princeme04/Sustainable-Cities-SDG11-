import * as Location from 'expo-location';
import { useCallback, useEffect, useRef } from 'react';
import { useCivicStore } from '../store/useCivicStore';

const MIN_DISTANCE_METERS = 10;
const MAX_DISTANCE_METERS = 100;

/** Chooses a battery-friendly GPS threshold from the last measured speed. */
export function getAdaptiveDistanceInterval(speedMetersPerSecond: number | null): number {
  if (speedMetersPerSecond === null || !Number.isFinite(speedMetersPerSecond)) return 25;
  if (speedMetersPerSecond < 0.8) return MIN_DISTANCE_METERS;
  if (speedMetersPerSecond < 5) return 25;
  return MAX_DISTANCE_METERS;
}

/** Foreground-only location tracking; permission is requested only on explicit user action. */
export function useLocationTracking() {
  const subscription = useRef<Location.LocationSubscription | null>(null);
  const setLocation = useCivicStore((state) => state.setUserLocation);
  const setPermissionStatus = useCivicStore((state) => state.setPermissionStatus);

  const stopTracking = useCallback(() => {
    subscription.current?.remove();
    subscription.current = null;
  }, []);

  const startTracking = useCallback(async () => {
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (!permission.granted) {
        setPermissionStatus(permission.status === 'denied' ? 'denied' : 'restricted');
        return false;
      }
      setPermissionStatus('granted');
      stopTracking();
      const firstFix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocation({ latitude: firstFix.coords.latitude, longitude: firstFix.coords.longitude });
      let activeInterval = getAdaptiveDistanceInterval(firstFix.coords.speed);
      const watch = async (distanceInterval: number) => {
        subscription.current = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval },
          (position) => {
          setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
          const nextInterval = getAdaptiveDistanceInterval(position.coords.speed);
          if (subscription.current && nextInterval !== activeInterval) {
            activeInterval = nextInterval;
            stopTracking();
            void watch(nextInterval);
          }
          },
        );
      };
      await watch(activeInterval);
      return true;
    } catch {
      setPermissionStatus('restricted');
      return false;
    }
  }, [setLocation, setPermissionStatus, stopTracking]);

  useEffect(() => stopTracking, [stopTracking]);
  return { startTracking, stopTracking };
}

/** Starts location access only when the user explicitly opens the map feature. */
export async function requestLocationForMap(onGranted?: () => void): Promise<void> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      const requested = await Location.requestForegroundPermissionsAsync();
      if (!requested.granted) {
        useCivicStore.getState().setPermissionStatus(requested.status === 'denied' ? 'denied' : 'restricted');
        return;
      }
    }
    useCivicStore.getState().setPermissionStatus('granted');
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const store = useCivicStore.getState();
    store.setUserLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    onGranted?.();
  } catch {
    useCivicStore.getState().setPermissionStatus('restricted');
  }
}
