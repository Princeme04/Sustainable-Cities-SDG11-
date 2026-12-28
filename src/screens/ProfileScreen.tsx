import React, { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { SkeletonBox } from '../components/ui/SkeletonBox';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useCivicStore, usePendingSyncCount } from '../store/useCivicStore';
import { getStoredProfilePhotoUri, saveProfilePhoto } from '../services/profilePhoto';
import { registerPushNotifications } from '../services/pushNotifications';
import {
  getSupabaseAccount,
  signInWithEmail,
  signOutFromSupabase,
  signUpWithEmail,
  type SupabaseAccount,
} from '../services/supabaseAuth';

type AuthMode = 'sign_in' | 'sign_up';

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'CP';
}

function readableAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email atau password salah.';
  if (/user already registered/i.test(message)) return 'Email ini sudah terdaftar. Silakan masuk.';
  if (/password should be at least/i.test(message)) return 'Password belum memenuhi panjang minimum.';
  return message;
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { horizontalPadding, contentMaxWidth } = useResponsiveLayout();
  const reportsCount = useCivicStore((state) => state.reports.length);
  const pendingCount = usePendingSyncCount();
  const [account, setAccount] = useState<SupabaseAccount | null>(null);
  const [mode, setMode] = useState<AuthMode>('sign_in');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState('');
  const setSharedPhotoUri = useCivicStore((state) => state.setProfilePhotoUri);

  useEffect(() => {
    let mounted = true;
    void getSupabaseAccount()
      .then((savedAccount) => { if (mounted) setAccount(savedAccount); })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? readableAuthError(reason.message) : 'Gagal memuat sesi akun.');
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!account) return undefined;
    let mounted = true;
    void getStoredProfilePhotoUri(account.id)
      .then((uri) => {
        if (mounted) {
          setPhotoUri(uri);
          setSharedPhotoUri(uri);
        }
      })
      .catch(() => {
        if (mounted) {
          setPhotoUri(null);
          setSharedPhotoUri(null);
        }
      });
    return () => { mounted = false; };
  }, [account, setSharedPhotoUri]);

  const chooseProfilePhoto = async () => {
    if (!account) return;
    setPhotoBusy(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      const selected = result.assets?.[0];
      if (result.canceled || !selected) return;
      const savedUri = await saveProfilePhoto(account.id, selected.uri);
      setPhotoUri(savedUri);
      setSharedPhotoUri(savedUri);
    } catch {
      setError('Foto profil gagal disimpan. Coba pilih foto lain.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const submitAuth = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (mode === 'sign_in') {
        const signedInAccount = await signInWithEmail(normalizedEmail, password);
        setAccount(signedInAccount);
      } else {
        const result = await signUpWithEmail(normalizedEmail, password, displayName.trim());
        if (result.account) {
          setAccount(result.account);
        } else if (result.confirmationRequired) {
          setMessage('Akun dibuat. Periksa email untuk konfirmasi, lalu masuk ke aplikasi.');
          setMode('sign_in');
        }
      }
      setPassword('');
    } catch (reason) {
      setError(readableAuthError(reason instanceof Error ? reason.message : 'Gagal masuk ke akun. Silakan coba lagi.'));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    setError('');
    try {
      await signOutFromSupabase();
      setAccount(null);
      setPhotoUri(null);
      setSharedPhotoUri(null);
      setMessage('Kamu sudah keluar dari akun.');
    } catch (reason) {
      setError(readableAuthError(reason instanceof Error ? reason.message : 'Gagal keluar dari akun.'));
    } finally {
      setBusy(false);
    }
  };

  const enablePush = async () => {
    setPushBusy(true);
    setPushMessage('');
    try {
      await registerPushNotifications();
      setPushMessage('Notifikasi aktif di perangkat ini.');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (reason) {
      setPushMessage(reason instanceof Error ? reason.message : 'Notifikasi gagal diaktifkan.');
    } finally {
      setPushBusy(false);
    }
  };

  const accountName = account?.displayName || account?.email?.split('@')[0] || 'Pengguna CivicPulse';

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: 24,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: Math.max(insets.left, insets.right, horizontalPadding),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.inner, { maxWidth: contentMaxWidth }]}>
          <Text style={styles.eyebrow}>AKUN CIVICPULSE</Text>
          <Text style={styles.title}>Profil</Text>
          <View style={styles.profileCard}>
            {loading ? (
              <View style={styles.loadingSkeleton}>
                <View style={styles.profileHeader}>
                  <SkeletonBox width={58} height={58} borderRadius={29} />
                  <View style={styles.skeletonHeading}>
                    <SkeletonBox width="62%" height={18} borderRadius={8} />
                    <SkeletonBox width="44%" height={12} borderRadius={6} />
                  </View>
                </View>
                <SkeletonBox width="100%" height={42} borderRadius={11} />
                <SkeletonBox width="100%" height={42} borderRadius={11} />
              </View>
            ) : account ? (
              <Animated.View
                key="account"
                entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
              >
                <View style={styles.profileHeader}>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Pilih foto profil"
                    disabled={photoBusy}
                    onPress={() => void chooseProfilePhoto()}
                    style={styles.avatar}
                  >
                    {photoUri ? <Image source={{ uri: photoUri }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{initials(accountName)}</Text>}
                    <View style={styles.cameraBadge}><Text style={styles.cameraBadgeText}>+</Text></View>
                  </AnimatedPressable>
                  <View style={styles.profileHeading}>
                    <Text style={styles.name} numberOfLines={1}>{accountName}</Text>
                    <Text style={styles.profileHint}>Akun CivicPulse aktif</Text>
                  </View>
                  <View style={[styles.statusPill, styles.statusActive]}>
                    <Text style={[styles.statusText, styles.statusActiveText]}>MASUK</Text>
                  </View>
                </View>
                <AnimatedPressable accessibilityRole="button" disabled={photoBusy} onPress={() => void chooseProfilePhoto()} style={styles.photoButton}>
                  <Text style={styles.photoButtonText}>{photoBusy ? 'Menyimpan foto…' : photoUri ? 'Ubah foto profil' : 'Tambah foto profil'}</Text>
                </AnimatedPressable>
                <AnimatedPressable accessibilityRole="button" disabled={pushBusy} onPress={() => void enablePush()} style={styles.photoButton}>
                  <Text style={styles.photoButtonText}>{pushBusy ? 'Menyiapkan…' : 'Aktifkan notifikasi'}</Text>
                </AnimatedPressable>
                {pushMessage ? <Text style={styles.pushMessage}>{pushMessage}</Text> : null}
                <View style={styles.divider} />
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Email</Text>
                  <Text style={styles.detailValue} numberOfLines={1}>{account.email}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>User ID</Text>
                  <Text style={styles.detailValue} numberOfLines={1}>{account.id}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Akun dibuat</Text>
                  <Text style={styles.detailValue}>
                    {account.createdAt ? new Date(account.createdAt).toLocaleDateString('id-ID') : '—'}
                  </Text>
                </View>
                <AnimatedPressable accessibilityRole="button" disabled={busy} onPress={() => void signOut()} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>{busy ? 'Memproses…' : 'Keluar'}</Text>
                </AnimatedPressable>
              </Animated.View>
            ) : (
              <Animated.View
                key="auth"
                entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
              >
                <View style={styles.modeSwitch}>
                  <AnimatedPressable accessibilityRole="button" accessibilityState={{ selected: mode === 'sign_in' }} onPress={() => { setMode('sign_in'); setError(''); setMessage(''); }} style={[styles.modeButton, mode === 'sign_in' && styles.modeButtonActive]}>
                    <Text style={[styles.modeText, mode === 'sign_in' && styles.modeTextActive]}>Masuk</Text>
                  </AnimatedPressable>
                  <AnimatedPressable accessibilityRole="button" accessibilityState={{ selected: mode === 'sign_up' }} onPress={() => { setMode('sign_up'); setError(''); setMessage(''); }} style={[styles.modeButton, mode === 'sign_up' && styles.modeButtonActive]}>
                    <Text style={[styles.modeText, mode === 'sign_up' && styles.modeTextActive]}>Daftar</Text>
                  </AnimatedPressable>
                </View>
                <Animated.View
                  key={mode}
                  entering={FadeIn.duration(180).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
                >
                  <Text style={styles.formTitle}>{mode === 'sign_in' ? 'Masuk ke akun' : 'Buat akun baru'}</Text>
                  <Text style={styles.formHint}>
                    {mode === 'sign_in'
                      ? 'Masuk dengan email dan password akun CivicPulse kamu.'
                      : 'Daftar dengan email aktif untuk mulai menggunakan semua fitur.'}
                  </Text>
                  {mode === 'sign_up' ? (
                    <>
                      <Text style={styles.label}>Nama tampilan</Text>
                      <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Nama kamu" placeholderTextColor="#94A3B8" style={styles.input} autoCapitalize="words" returnKeyType="next" />
                    </>
                  ) : null}
                  <Text style={styles.label}>Email</Text>
                  <TextInput value={email} onChangeText={setEmail} placeholder="nama@email.com" placeholderTextColor="#94A3B8" style={styles.input} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
                  <Text style={[styles.label, styles.passwordLabel]}>Password</Text>
                  <TextInput value={password} onChangeText={setPassword} placeholder="Masukkan password" placeholderTextColor="#94A3B8" style={styles.input} secureTextEntry autoCapitalize="none" textContentType={mode === 'sign_in' ? 'password' : 'newPassword'} returnKeyType="done" onSubmitEditing={() => void submitAuth()} />
                  {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
                  {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
                  <AnimatedPressable accessibilityRole="button" disabled={busy} onPress={() => void submitAuth()} style={[styles.primaryButton, busy && styles.disabled]}>
                    <Text style={styles.primaryButtonText}>{busy ? 'Memproses…' : mode === 'sign_in' ? 'Masuk' : 'Buat akun'}</Text>
                  </AnimatedPressable>
                </Animated.View>
              </Animated.View>
            )}
          </View>

          <Text style={styles.sectionHeading}>Aktivitas</Text>
          <View style={styles.statsRow}>
            <View style={styles.statCard}><Text style={styles.statValue}>{reportsCount}</Text><Text style={styles.statLabel}>Laporan terlihat</Text></View>
            <View style={styles.statCard}><Text style={styles.statValue}>{pendingCount}</Text><Text style={styles.statLabel}>Menunggu sinkron</Text></View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { flexGrow: 1 },
  inner: { width: '100%', alignSelf: 'center' },
  eyebrow: { color: '#0F766E', fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  title: { color: '#0F172A', fontSize: 29, lineHeight: 35, fontWeight: '800', marginTop: 5 },
  profileCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: '#E2E8F0' },
  loadingSkeleton: { gap: 14 },
  skeletonHeading: { flex: 1, gap: 8 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#CCFBF1', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  avatarImage: { width: 58, height: 58, borderRadius: 29 },
  cameraBadge: { position: 'absolute', right: -2, bottom: -1, width: 20, height: 20, borderRadius: 10, backgroundColor: '#0F766E', borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  cameraBadgeText: { color: '#FFFFFF', fontSize: 14, lineHeight: 16, fontWeight: '800' },
  avatarText: { color: '#0F766E', fontSize: 19, fontWeight: '800' },
  profileHeading: { flex: 1, minWidth: 0 },
  name: { color: '#0F172A', fontSize: 17, fontWeight: '800' },
  profileHint: { color: '#64748B', fontSize: 12, marginTop: 3 },
  statusPill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  statusActive: { backgroundColor: '#CCFBF1' },
  statusText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  statusActiveText: { color: '#0F766E' },
  divider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 16 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 7 },
  detailLabel: { color: '#64748B', fontSize: 13 },
  detailValue: { color: '#0F172A', fontSize: 13, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  secondaryButton: { marginTop: 14, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#FFF1F2' },
  secondaryButtonText: { color: '#BE123C', fontSize: 13, fontWeight: '700' },
  photoButton: { alignSelf: 'flex-start', paddingVertical: 9, paddingHorizontal: 12, marginTop: 10, borderRadius: 10, backgroundColor: '#F0FDFA' },
  photoButtonText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  pushMessage: { color: '#64748B', fontSize: 12, lineHeight: 17, marginTop: 7 },
  modeSwitch: { flexDirection: 'row', backgroundColor: '#F1F5F9', padding: 4, borderRadius: 12, marginBottom: 18 },
  modeButton: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  modeButtonActive: { backgroundColor: '#FFFFFF' },
  modeText: { color: '#64748B', fontSize: 13, fontWeight: '700' },
  modeTextActive: { color: '#0F766E' },
  formTitle: { color: '#0F172A', fontSize: 16, fontWeight: '700' },
  formHint: { color: '#64748B', fontSize: 12, lineHeight: 18, marginTop: 5, marginBottom: 16 },
  label: { color: '#475569', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  passwordLabel: { marginTop: 13 },
  input: { height: 46, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 11, paddingHorizontal: 12, color: '#0F172A', backgroundColor: '#F8FAFC' },
  error: { color: '#DC2626', fontSize: 12, fontWeight: '600', marginTop: 9 },
  success: { color: '#047857', fontSize: 12, fontWeight: '600', lineHeight: 18, marginTop: 9 },
  primaryButton: { height: 46, borderRadius: 12, backgroundColor: '#0F766E', alignItems: 'center', justifyContent: 'center', marginTop: 17 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  sectionHeading: { color: '#0F172A', fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 10 },
  statsRow: { flexDirection: 'row', gap: 12 },
  statCard: { flex: 1, minHeight: 88, padding: 15, borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF', justifyContent: 'center' },
  statValue: { color: '#0F766E', fontSize: 24, fontWeight: '800' },
  statLabel: { color: '#64748B', fontSize: 12, marginTop: 3 },
});
