import { useEffect, useRef } from 'react';
import * as Location from 'expo-location';
import {
  useCivicStore,
  useHazardZones,
  useLocationPermissionStatus,
  useUserLocation,
} from '../store/useCivicStore';
import { justInTimePermissions } from '../services/justInTimePermissions';
import { isWithinHazardZone } from '../utils/spatial';

const NORMAL_DISTANCE_INTERVAL_METERS = 10;
const HAZARD_DISTANCE_INTERVAL_METERS = 5;

/** Starts location access only when the user explicitly opens the map feature. */
export async function requestLocationForMap(): Promise<void> {
  const status = await justInTimePermissions.requestLocation();
  const store = useCivicStore.getState();
  store.setPermissionStatus(status);
  if (status !== 'granted') return;

  try {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    store.setUserLocation({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    });
  } catch {
    // Keep the map usable with its fallback center if the fix is unavailable.
  }
}

/**
 * Watches foreground location once permission is granted, tightening distanceInterval
 * inside any hazard zone, and guarantees subscription removal on unmount.
 */
export function useLocationTracking(): void {
  const permissionStatus = useLocationPermissionStatus();
  const userLocation = useUserLocation();
  const hazardZones = useHazardZones();
  const setUserLocation = useCivicStore((s) => s.setUserLocation);

  const isInsideHazard =
    userLocation !== null &&
    hazardZones.some((zone) => isWithinHazardZone(userLocation, zone));
  const distanceInterval = isInsideHazard
    ? HAZARD_DISTANCE_INTERVAL_METERS
    : NORMAL_DISTANCE_INTERVAL_METERS;

  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    if (permissionStatus !== 'granted') return;

    let isActive = true;

    const startWatcher = async () => {
      try {
        const subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            distanceInterval,
          },
          (update) => {
            if (!isActive) return;
            setUserLocation({
              latitude: update.coords.latitude,
              longitude: update.coords.longitude,
            });
          },
        );

        // Guard against unmount completing before watchPositionAsync resolves.
        if (!isActive) {
          subscription.remove();
          return;
        }
        subscriptionRef.current = subscription;
      } catch {
        // Keep last known or fallback location active if GPS watcher fails.
      }
    };

    void startWatcher();

    return () => {
      isActive = false;
      subscriptionRef.current?.remove();
      subscriptionRef.current = null;
    };
  }, [permissionStatus, distanceInterval, setUserLocation]);
}
