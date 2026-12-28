import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { getSupabaseAccount, getValidSupabaseAccessToken } from './supabaseAuth';

const projectUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

export async function registerPushNotifications(): Promise<string> {
  if (!projectUrl || !publishableKey) throw new Error('Layanan notifikasi sedang tidak tersedia.');
  const account = await getSupabaseAccount();
  if (!account) throw new Error('Masuk terlebih dahulu untuk mengaktifkan notifikasi.');

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new Error('Izin notifikasi belum diberikan.');
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('reports', {
        name: 'Laporan warga',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#0F766E',
      });
    } catch {
      // Continue with the platform default channel if the native module is unavailable.
    }
  }

  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId) throw new Error('Layanan notifikasi belum tersedia pada perangkat ini.');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const accessToken = await getValidSupabaseAccessToken();
  if (!accessToken) throw new Error('Sesi akun berakhir. Silakan masuk kembali.');
  const response = await fetch(`${projectUrl}/rest/v1/push_tokens?on_conflict=user_id,expo_push_token`, {
    method: 'POST',
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ user_id: account.id, expo_push_token: token, updated_at: new Date().toISOString() }),
  });
  if (!response.ok) throw new Error(`Token notifikasi gagal disimpan (${response.status}).`);
  return token;
}
