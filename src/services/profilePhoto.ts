import * as SecureStore from 'expo-secure-store';
import { offlineFiles } from './offlineFiles';

const PHOTO_URI_KEY = 'civicpulse_profile_photo_uri';

function photoKey(userId: string): string {
  return `${PHOTO_URI_KEY}_${userId}`;
}

export async function getStoredProfilePhotoUri(userId: string): Promise<string | null> {
  return SecureStore.getItemAsync(photoKey(userId));
}

export async function saveProfilePhoto(userId: string, sourceUri: string): Promise<string> {
  const savedUri = await offlineFiles.importMedia(sourceUri, 'profile-photo.jpg');
  await SecureStore.setItemAsync(photoKey(userId), savedUri);
  return savedUri;
}

export async function removeProfilePhoto(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(photoKey(userId));
}
