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
import { checkIsAdmin } from '../services/adminApi';
import { fetchUserProfileStats, type UserProfileStats } from '../services/supabaseReports';
import {
  calculateDailyReportStreak,
  computeCivicRank,
  isProfileIdentityComplete,
  maskEmail,
} from '../utils/profileStats';
import {
  getSupabaseAccount,
  signInWithEmail,
  signUpWithEmail,
  updateSupabaseProfile,
} from '../services/supabaseAuth';

type AuthMode = 'sign_in' | 'sign_up';

interface ProfileScreenProps {
  onBack: () => void;
}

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

/**
 * Pure React Native circular rank ring inspired by GitHub Stats.
 */
function RankRing({ grade, progress }: { grade: string; progress: number }) {
  const clamped = Math.max(0.05, Math.min(1, progress));
  const firstHalfDeg = Math.min(clamped, 0.5) * 360 - 180;
  const secondHalfDeg = Math.max(clamped - 0.5, 0) * 360 - 180;

  return (
    <View style={styles.ringOuter} accessibilityLabel={`Peringkat ${grade}`}>
      <View style={styles.ringHalfClipRight}>
        <View
          style={[
            styles.ringArcRight,
            { transform: [{ rotate: `${firstHalfDeg}deg` }] },
          ]}
        />
      </View>
      <View style={styles.ringHalfClipLeft}>
        {clamped > 0.5 ? (
          <View
            style={[
              styles.ringArcLeft,
              { transform: [{ rotate: `${secondHalfDeg}deg` }] },
            ]}
          />
        ) : null}
      </View>
      <View style={styles.ringInner}>
        <Text style={styles.ringGrade}>{grade}</Text>
      </View>
    </View>
  );
}

export default function ProfileScreen({ onBack }: ProfileScreenProps) {
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, horizontalPadding } = useResponsiveLayout();
  const reports = useCivicStore((state) => state.reports);
  const account = useCivicStore((state) => state.supabaseAccount);
  const setAccount = useCivicStore((state) => state.setSupabaseAccount);
  const setIsAdmin = useCivicStore((state) => state.setIsAdmin);
  const setSharedPhotoUri = useCivicStore((state) => state.setProfilePhotoUri);

  const [mode, setMode] = useState<AuthMode>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoRecord, setPhotoRecord] = useState<{ accountId: string; uri: string | null } | null>(null);
  const [statsRecord, setStatsRecord] = useState<{ accountId: string; data: UserProfileStats | null } | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const photoUri = account && photoRecord?.accountId === account.id ? photoRecord.uri : null;
  const serverStats = account && statsRecord?.accountId === account.id ? statsRecord.data : null;

  useEffect(() => {
    let mounted = true;
    void getSupabaseAccount()
      .then((savedAccount) => {
        if (mounted) {
          setAccount(savedAccount);
          setNameInput(savedAccount?.displayName ?? '');
          setPhoneInput(savedAccount?.phoneNumber ?? '');
        }
      })
      .catch((reason: unknown) => {
        if (mounted) setError(reason instanceof Error ? readableAuthError(reason.message) : 'Gagal memuat sesi akun.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [setAccount]);

  useEffect(() => {
    if (!account) return undefined;
    const currentAccountId = account.id;
    let mounted = true;
    void getStoredProfilePhotoUri(currentAccountId)
      .then((uri) => {
        if (mounted) {
          setPhotoRecord({ accountId: currentAccountId, uri });
          setSharedPhotoUri(uri);
        }
      })
      .catch(() => {
        if (mounted) {
          setPhotoRecord({ accountId: currentAccountId, uri: null });
          setSharedPhotoUri(null);
        }
      });
    void fetchUserProfileStats().then((stats) => {
      if (mounted) setStatsRecord({ accountId: currentAccountId, data: stats });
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
      setPhotoRecord({ accountId: account.id, uri: savedUri });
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
        setNameInput(signedInAccount.displayName ?? '');
        setPhoneInput(signedInAccount.phoneNumber ?? '');
        void registerPushNotifications().catch(() => undefined);
        void checkIsAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
      } else {
        const result = await signUpWithEmail(normalizedEmail, password);
        if (result.account) {
          setAccount(result.account);
          setNameInput(result.account.displayName ?? '');
          setPhoneInput(result.account.phoneNumber ?? '');
          setEditingIdentity(true);
          void registerPushNotifications().catch(() => undefined);
          void checkIsAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
        } else if (result.confirmationRequired) {
          setMessage('Akun dibuat. Periksa email untuk konfirmasi, lalu masuk.');
          setMode('sign_in');
        }
      }
      setPassword('');
    } catch (reason) {
      setError(readableAuthError(reason instanceof Error ? reason.message : 'Gagal memproses akun.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveIdentity = async () => {
    const trimmedName = nameInput.trim();
    const trimmedPhone = phoneInput.trim();
    if (trimmedName.length < 2) {
      setError('Masukkan nama lengkap minimal 2 karakter.');
      return;
    }
    if (trimmedPhone.replace(/\D/g, '').length < 8) {
      setError('Masukkan nomor telepon yang valid (minimal 8 digit).');
      return;
    }
    setSavingIdentity(true);
    setError('');
    setMessage('');
    try {
      const updated = await updateSupabaseProfile({
        displayName: trimmedName,
        phoneNumber: trimmedPhone,
      });
      setAccount(updated);
      setEditingIdentity(false);
      setMessage('Identitas tersimpan.');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal menyimpan identitas.');
    } finally {
      setSavingIdentity(false);
    }
  };

  const accountName = account?.displayName || account?.email?.split('@')[0] || 'Pengguna';
  const identityComplete = isProfileIdentityComplete(account);
  const showIdentityForm = !identityComplete || editingIdentity;

  const localMyReports = useMemo(() => {
    if (!account) return [];
    return reports.filter(
      (report) =>
        report.userId === account.id ||
        (!report.isAnonymous && report.reporterLabel === accountName),
    );
  }, [account, accountName, reports]);

  const myReportsCount = serverStats?.reportsCount ?? localMyReports.length;
  const likesReceived = serverStats?.likesReceived ?? 0;
  const reportTimestamps = useMemo(
    () =>
      serverStats && serverStats.reportTimestamps.length > 0
        ? serverStats.reportTimestamps
        : localMyReports.map((item) => item.timestamp),
    [localMyReports, serverStats],
  );
  const streakDays = useMemo(
    () => calculateDailyReportStreak(reportTimestamps),
    [reportTimestamps],
  );
  const rank = useMemo(
    () => computeCivicRank({ reportsCount: myReportsCount, likesReceived, streakDays }),
    [likesReceived, myReportsCount, streakDays],
  );

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: 14,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: Math.max(insets.left, insets.right, horizontalPadding),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.inner, { maxWidth: contentMaxWidth }]}>
          <View style={styles.topNavRow}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Kembali ke peta"
              onPress={() => {
                void Haptics.selectionAsync();
                onBack();
              }}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>← Kembali</Text>
            </AnimatedPressable>
            <Text style={styles.title}>Profil</Text>
          </View>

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
                    <Text style={styles.name} numberOfLines={1}>
                      {account.displayName || 'Lengkapi Identitas'}
                    </Text>
                    <Text style={styles.joinedText}>
                      Bergabung {account.createdAt ? new Date(account.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      }) : '—'}
                    </Text>
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoRow}>
                  <View style={styles.infoTextCol}>
                    <Text style={styles.infoLabel}>Email</Text>
                    <Text style={styles.infoValue} numberOfLines={1}>
                      {showEmail ? account.email : maskEmail(account.email)}
                    </Text>
                  </View>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={showEmail ? 'Sembunyikan email' : 'Tampilkan email'}
                    onPress={() => setShowEmail((visible) => !visible)}
                    style={styles.eyeButton}
                  >
                    <Text style={styles.eyeGlyph}>{showEmail ? '🙈' : '👁'}</Text>
                  </AnimatedPressable>
                </View>

                {showIdentityForm ? (
                  <View style={styles.identityForm}>
                    {!identityComplete ? (
                      <Text style={styles.identityHint}>
                        Lengkapi nama dan nomor telepon agar tombol + Lapor aktif.
                      </Text>
                    ) : null}
                    <Text style={styles.label}>Nama lengkap</Text>
                    <TextInput
                      value={nameInput}
                      onChangeText={setNameInput}
                      placeholder="Nama kamu"
                      placeholderTextColor="#94A3B8"
                      style={styles.input}
                      autoCapitalize="words"
                      returnKeyType="next"
                    />
                    <Text style={[styles.label, styles.fieldGap]}>No. Telepon</Text>
                    <TextInput
                      value={phoneInput}
                      onChangeText={setPhoneInput}
                      placeholder="0812xxxxxxxx"
                      placeholderTextColor="#94A3B8"
                      style={styles.input}
                      keyboardType="phone-pad"
                      returnKeyType="done"
                      onSubmitEditing={() => void handleSaveIdentity()}
                    />
                    {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
                    {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
                    <View style={styles.formActionRow}>
                      {identityComplete ? (
                        <AnimatedPressable
                          accessibilityRole="button"
                          onPress={() => {
                            setNameInput(account.displayName ?? '');
                            setPhoneInput(account.phoneNumber ?? '');
                            setEditingIdentity(false);
                            setError('');
                          }}
                          style={styles.cancelButton}
                        >
                          <Text style={styles.cancelButtonText}>Batal</Text>
                        </AnimatedPressable>
                      ) : null}
                      <AnimatedPressable
                        accessibilityRole="button"
                        disabled={savingIdentity}
                        onPress={() => void handleSaveIdentity()}
                        style={[styles.primaryButton, styles.saveFlex, savingIdentity && styles.disabled]}
                      >
                        <Text style={styles.primaryButtonText}>
                          {savingIdentity ? 'Menyimpan…' : 'Simpan Identitas'}
                        </Text>
                      </AnimatedPressable>
                    </View>
                  </View>
                ) : (
                  <>
                    <View style={styles.infoRow}>
                      <View style={styles.infoTextCol}>
                        <Text style={styles.infoLabel}>Nama</Text>
                        <Text style={styles.infoValue} numberOfLines={1}>{account.displayName}</Text>
                      </View>
                    </View>
                    <View style={styles.infoRow}>
                      <View style={styles.infoTextCol}>
                        <Text style={styles.infoLabel}>No. Telepon</Text>
                        <Text style={styles.infoValue} numberOfLines={1}>{account.phoneNumber}</Text>
                      </View>
                      <AnimatedPressable
                        accessibilityRole="button"
                        accessibilityLabel="Ubah identitas"
                        onPress={() => {
                          setNameInput(account.displayName ?? '');
                          setPhoneInput(account.phoneNumber ?? '');
                          setError('');
                          setMessage('');
                          setEditingIdentity(true);
                        }}
                        style={styles.editLinkButton}
                      >
                        <Text style={styles.editLinkText}>Ubah</Text>
                      </AnimatedPressable>
                    </View>
                    {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
                    {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
                  </>
                )}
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
                  <Text style={styles.formTitle}>{mode === 'sign_in' ? 'Masuk ke akun' : 'Daftar akun baru'}</Text>
                  <Text style={styles.formHint}>
                    {mode === 'sign_in'
                      ? 'Gunakan email dan password untuk melanjutkan.'
                      : 'Daftar dengan email dan password, lalu lengkapi nama dan nomor telepon di profil.'}
                  </Text>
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
                  <Text style={[styles.label, styles.fieldGap]}>Password</Text>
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
                    style={[styles.primaryButton, styles.authSubmitGap, busy && styles.disabled]}
                  >
                    <Text style={styles.primaryButtonText}>{busy ? 'Memproses…' : mode === 'sign_in' ? 'Masuk' : 'Daftar'}</Text>
                  </AnimatedPressable>
                </Animated.View>
              </Animated.View>
            )}
          </View>

          {account ? (
            <View style={styles.githubStatsCard}>
              <Text style={styles.githubStatsTitle}>Statistik {accountName}</Text>
              <View style={styles.githubStatsBody}>
                <View style={styles.githubRows}>
                  <View style={styles.githubRow}>
                    <Text style={styles.githubRowIcon}>📍</Text>
                    <Text style={styles.githubRowLabel}>Total Laporan</Text>
                    <Text style={styles.githubRowValue}>{myReportsCount}</Text>
                  </View>
                  <View style={styles.githubRow}>
                    <Text style={styles.githubRowIcon}>👍</Text>
                    <Text style={styles.githubRowLabel}>Total Like</Text>
                    <Text style={styles.githubRowValue}>{likesReceived}</Text>
                  </View>
                  <View style={[styles.githubRow, streakDays > 0 && styles.streakRowActive]}>
                    <Text style={styles.githubRowIcon}>🔥</Text>
                    <Text style={[styles.githubRowLabel, streakDays > 0 && styles.streakLabelActive]}>
                      Streak Harian
                    </Text>
                    <Text style={[styles.githubRowValue, streakDays > 0 && styles.streakValueActive]}>
                      {streakDays} hari
                    </Text>
                  </View>
                </View>

                <RankRing grade={rank.grade} progress={rank.progress} />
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
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  backButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  backButtonText: {
    color: '#0F766E',
    fontSize: 13,
    fontWeight: '700',
  },
  title: { color: '#0F172A', fontSize: 26, lineHeight: 32, fontWeight: '800' },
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
  joinedText: { color: '#94A3B8', fontSize: 12, marginTop: 1 },
  divider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 14 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
  },
  infoTextCol: { flex: 1, minWidth: 0 },
  infoLabel: { color: '#64748B', fontSize: 11, fontWeight: '700' },
  infoValue: { color: '#0F172A', fontSize: 14, fontWeight: '600', marginTop: 2 },
  eyeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyeGlyph: { fontSize: 17 },
  editLinkButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    justifyContent: 'center',
  },
  editLinkText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  identityForm: { marginTop: 10 },
  identityHint: {
    color: '#0F766E',
    backgroundColor: '#F0FDFA',
    borderColor: '#CCFBF1',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  formActionRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  saveFlex: { flex: 1 },
  cancelButton: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: { color: '#475569', fontSize: 14, fontWeight: '700' },
  modeSwitch: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 11, padding: 4, marginBottom: 16 },
  modeButton: { flex: 1, minHeight: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  modeButtonActive: { backgroundColor: '#FFFFFF' },
  modeText: { color: '#64748B', fontSize: 13, fontWeight: '700' },
  modeTextActive: { color: '#0F766E' },
  formTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  formHint: { color: '#64748B', fontSize: 12, lineHeight: 18, marginTop: 4, marginBottom: 16 },
  label: { color: '#334155', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  fieldGap: { marginTop: 12 },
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
    minHeight: 46,
    borderRadius: 11,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  authSubmitGap: { marginTop: 16 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  githubStatsCard: {
    marginTop: 18,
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
  githubStatsTitle: {
    color: '#0F766E',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 14,
  },
  githubStatsBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  githubRows: {
    flex: 1,
    gap: 8,
  },
  githubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  streakRowActive: {
    backgroundColor: '#FFF7ED',
  },
  githubRowIcon: {
    fontSize: 15,
  },
  githubRowLabel: {
    flex: 1,
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  streakLabelActive: {
    color: '#C2410C',
  },
  githubRowValue: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  streakValueActive: {
    color: '#EA580C',
  },
  ringOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ringHalfClipRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 42,
    height: 84,
    overflow: 'hidden',
  },
  ringArcRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 7,
    borderTopColor: '#0F766E',
    borderRightColor: '#0F766E',
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
  },
  ringHalfClipLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 42,
    height: 84,
    overflow: 'hidden',
  },
  ringArcLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 7,
    borderTopColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#14B8A6',
    borderLeftColor: '#14B8A6',
  },
  ringInner: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringGrade: {
    color: '#0F766E',
    fontSize: 22,
    fontWeight: '800',
  },
});
