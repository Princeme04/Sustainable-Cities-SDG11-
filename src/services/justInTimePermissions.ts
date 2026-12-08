import * as Camera from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';

export type JustInTimePermission = 'granted' | 'denied' | 'restricted';

function normalize(status: string): JustInTimePermission {
  if (status === 'granted') return 'granted';
  return status === 'denied' ? 'denied' : 'restricted';
}

export const justInTimePermissions = {
  async requestCamera(): Promise<JustInTimePermission> {
    try {
      const result = await Camera.Camera.requestCameraPermissionsAsync();
      return normalize(result.status);
    } catch {
      return 'restricted';
    }
  },
  async requestMediaLibrary(): Promise<JustInTimePermission> {
    try {
      const result = await ImagePicker.requestMediaLibraryPermissionsAsync();
      return normalize(result.status);
    } catch {
      return 'restricted';
    }
  },
  async requestLocation(): Promise<JustInTimePermission> {
    try {
      const result = await Location.requestForegroundPermissionsAsync();
      return normalize(result.status);
    } catch {
      return 'restricted';
    }
  },
};
