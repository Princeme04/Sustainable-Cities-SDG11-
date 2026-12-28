import React, { useEffect, useMemo, useState } from 'react';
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
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { SkeletonBox } from '../components/ui/SkeletonBox';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useCivicStore } from '../store/useCivicStore';
import { getStoredProfilePhotoUri, saveProfilePhoto } from '../services/profilePhoto';
import { registerPushNotifications } from '../services/pushNotifications';
import { fetchUserProfileStats, type UserProfileStats } from '../services/supabaseReports';
import {
  getSupabaseAccount,
  signInWithEmail,
  signOutFromSupabase,
  signUpWithEmail,
  type SupabaseAccount,
} from '../services/supabaseAuth';

type AuthMode = 'sign_in' | 'sign_up';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? 'P').concat(parts[1]?.[0] ?? '').toUpperCase();
}

function readableAuthError(raw: string): string {
  const message = raw.toLowerCase();
  if (message.includes('invalid login') || message.includes('invalid_credentials')) return 'Email atau password salah.';
  if (message.includes('email not confirmed')) return 'Konfirmasi email terlebih dahulu sebelum masuk.';
  if (message.includes('already registered') || message.includes('user already exists')) return 'Email ini sudah terdaftar. Silakan masuk.';
  if (message.includes('password should be')) return 'Password terlalu pendek. Gunakan minimal 6 karakter.';
  if (message.includes('invalid email')) return 'Format email tidak valid.';
  if (message.includes('network')) return 'Tidak ada koneksi internet. Coba lagi.';
  return raw;
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, horizontalPadding } = useResponsiveLayout();
  const reports = useCivicStore((state) => state.reports);
  const [account, setAccount] = useState<SupabaseAccount | null>(null);
  const [mode, setMode] = useState<AuthMode>('sign_in');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [serverStats, setServerStats] = useState<UserProfileStats | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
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
    void fetchUserProfileStats().then((stats) => {
      if (mounted) setServerStats(stats);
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
        void registerPushNotifications().catch(() => undefined);
      } else {
        const result = await signUpWithEmail(normalizedEmail, password, displayName.trim());
        if (result.account) {
          setAccount(result.account);
          void registerPushNotifications().catch(() => undefined);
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
      setServerStats(null);
      setSharedPhotoUri(null);
      setMessage('Kamu sudah keluar dari akun.');
    } catch (reason) {
      setError(readableAuthError(reason instanceof Error ? reason.message : 'Gagal keluar dari akun.'));
    } finally {
      setBusy(false);
    }
  };

  const accountName = account?.displayName || account?.email?.split('@')[0] || 'Pengguna';

  const localMyReportsCount = useMemo(() => {
    if (!account) return 0;
    return reports.filter(
      (report) =>
        report.userId === account.id ||
        (!report.isAnonymous && report.reporterLabel === accountName),
    ).length;
  }, [account, accountName, reports]);

  const myReportsCount = serverStats?.reportsCount ?? localMyReportsCount;
  const likesReceived = serverStats?.likesReceived ?? 0;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: 20,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: Math.max(insets.left, insets.right, horizontalPadding),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.inner, { maxWidth: contentMaxWidth }]}>
          <Text style={styles.title}>Profil</Text>

          <View style={styles.profileCard}>
            {loading ? (
              <View style={styles.loadingSkeleton}>
                <View style={styles.profileHeader}>
                  <SkeletonBox width={64} height={64} borderRadius={32} />
                  <View style={styles.skeletonHeading}>
                    <SkeletonBox width="62%" height={18} borderRadius={8} />
                    <SkeletonBox width="48%" height={12} borderRadius={6} />
                  </View>
                </View>
                <SkeletonBox width="100%" height={44} borderRadius={12} />
              </View>
            ) : account ? (
              <Animated.View
                key="account"
                entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
              >
                <View style={styles.profileHeader}>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Ubah foto profil"
                    disabled={photoBusy}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      void chooseProfilePhoto();
                    }}
                    style={styles.avatar}
                  >
                    {photoUri ? (
                      <Image source={{ uri: photoUri }} style={styles.avatarImage} />
                    ) : (
                      <Text style={styles.avatarText}>{initials(accountName)}</Text>
                    )}
                    <View style={styles.cameraBadge}>
                      <Text style={styles.cameraBadgeText}>+</Text>
                    </View>
                  </AnimatedPressable>
                  <View style={styles.profileHeading}>
                    <Text style={styles.name} numberOfLines={1}>{accountName}</Text>
                    <Text style={styles.emailText} numberOfLines={1}>{account.email}</Text>
                    <Text style={styles.joinedText}>
                      Bergabung {account.createdAt ? new Date(account.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      }) : '—'}
                    </Text>
                  </View>
                </View>

                {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

                <AnimatedPressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void signOut()}
                  style={[styles.secondaryButton, busy && styles.disabled]}
                >
                  <Text style={styles.secondaryButtonText}>{busy ? 'Memproses…' : 'Keluar'}</Text>
                </AnimatedPressable>
              </Animated.View>
            ) : (
              <Animated.View
                key="auth"
                entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
              >
                <View style={styles.modeSwitch}>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: mode === 'sign_in' }}
                    onPress={() => { setMode('sign_in'); setError(''); setMessage(''); }}
                    style={[styles.modeButton, mode === 'sign_in' && styles.modeButtonActive]}
                  >
                    <Text style={[styles.modeText, mode === 'sign_in' && styles.modeTextActive]}>Masuk</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: mode === 'sign_up' }}
                    onPress={() => { setMode('sign_up'); setError(''); setMessage(''); }}
                    style={[styles.modeButton, mode === 'sign_up' && styles.modeButtonActive]}
                  >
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
                      <TextInput
                        value={displayName}
                        onChangeText={setDisplayName}
                        placeholder="Nama kamu"
                        placeholderTextColor="#94A3B8"
                        style={styles.input}
                        autoCapitalize="words"
                        returnKeyType="next"
                      />
                    </>
                  ) : null}
                  <Text style={styles.label}>Email</Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="nama@email.com"
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    returnKeyType="next"
                  />
                  <Text style={[styles.label, styles.passwordLabel]}>Password</Text>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Masukkan password"
                    placeholderTextColor="#94A3B8"
                    style={styles.input}
                    secureTextEntry
                    autoCapitalize="none"
                    textContentType={mode === 'sign_in' ? 'password' : 'newPassword'}
                    returnKeyType="done"
                    onSubmitEditing={() => void submitAuth()}
                  />
                  {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
                  {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
                  <AnimatedPressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void submitAuth()}
                    style={[styles.primaryButton, busy && styles.disabled]}
                  >
                    <Text style={styles.primaryButtonText}>{busy ? 'Memproses…' : mode === 'sign_in' ? 'Masuk' : 'Buat akun'}</Text>
                  </AnimatedPressable>
                </Animated.View>
              </Animated.View>
            )}
          </View>

          {account ? (
            <View style={styles.statsSection}>
              <Text style={styles.sectionHeading}>Statistik Saya</Text>
              <View style={styles.statsRow}>
                <View style={[styles.statCard, styles.statCardTeal]}>
                  <View style={[styles.statIconBadge, styles.statIconTeal]}>
                    <Text style={styles.statIconGlyph}>📍</Text>
                  </View>
                  <Text style={[styles.statValue, styles.statValueTeal]}>{myReportsCount}</Text>
                  <Text style={styles.statLabel}>Laporan Dibuat</Text>
                </View>

                <View style={[styles.statCard, styles.statCardRose]}>
                  <View style={[styles.statIconBadge, styles.statIconRose]}>
                    <Text style={styles.statIconGlyph}>👍</Text>
                  </View>
                  <Text style={[styles.statValue, styles.statValueRose]}>{likesReceived}</Text>
                  <Text style={styles.statLabel}>Like Diterima</Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { flexGrow: 1 },
  inner: { width: '100%', alignSelf: 'center' },
  title: { color: '#0F172A', fontSize: 28, lineHeight: 34, fontWeight: '800', marginBottom: 14 },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  loadingSkeleton: { gap: 14 },
  skeletonHeading: { flex: 1, gap: 8 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  avatarImage: { width: 64, height: 64, borderRadius: 32 },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -1,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#0F766E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadgeText: { color: '#FFFFFF', fontSize: 13, lineHeight: 15, fontWeight: '800' },
  avatarText: { color: '#0F766E', fontSize: 21, fontWeight: '800' },
  profileHeading: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: '#0F172A', fontSize: 19, fontWeight: '800' },
  emailText: { color: '#64748B', fontSize: 13, fontWeight: '500' },
  joinedText: { color: '#94A3B8', fontSize: 12, marginTop: 1 },
  secondaryButton: {
    marginTop: 16,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FFE4E6',
  },
  secondaryButtonText: { color: '#BE123C', fontSize: 14, fontWeight: '700' },
  modeSwitch: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 11, padding: 4, marginBottom: 16 },
  modeButton: { flex: 1, minHeight: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  modeButtonActive: { backgroundColor: '#FFFFFF' },
  modeText: { color: '#64748B', fontSize: 13, fontWeight: '700' },
  modeTextActive: { color: '#0F766E' },
  formTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  formHint: { color: '#64748B', fontSize: 12, lineHeight: 18, marginTop: 4, marginBottom: 16 },
  label: { color: '#334155', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  passwordLabel: { marginTop: 12 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 13,
    color: '#0F172A',
    fontSize: 14,
  },
  error: { color: '#B91C1C', fontSize: 12, lineHeight: 17, marginTop: 10 },
  success: { color: '#0F766E', fontSize: 12, lineHeight: 17, marginTop: 10 },
  primaryButton: {
    marginTop: 16,
    minHeight: 46,
    borderRadius: 11,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  statsSection: { marginTop: 22 },
  sectionHeading: { color: '#0F172A', fontSize: 16, fontWeight: '800', marginBottom: 12 },
  statsRow: { flexDirection: 'row', gap: 12 },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  statCardTeal: { borderColor: '#CCFBF1', backgroundColor: '#F0FDFA' },
  statCardRose: { borderColor: '#FFE4E6', backgroundColor: '#FFF1F2' },
  statIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  statIconTeal: { backgroundColor: '#CCFBF1' },
  statIconRose: { backgroundColor: '#FFE4E6' },
  statIconGlyph: { fontSize: 17 },
  statValue: { fontSize: 28, lineHeight: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statValueTeal: { color: '#0F766E' },
  statValueRose: { color: '#BE123C' },
  statLabel: { color: '#475569', fontSize: 12, fontWeight: '700', marginTop: 4 },
});
