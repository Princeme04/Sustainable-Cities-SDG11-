import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { offlineFiles, type OfflineReportDocument } from '../services/offlineFiles';
import { justInTimePermissions } from '../services/justInTimePermissions';
import { useSecureIdentity } from '../hooks/useSecureIdentity';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import {
  useCivicStore,
  useIsOfflineMode,
  useIsSyncingQueue,
  useLastSyncedAt,
  usePendingSyncCount,
} from '../store/useCivicStore';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { SkeletonBox } from '../components/ui/SkeletonBox';
import { MALANG_CENTER } from '../constants/map';

export default function PrivacyToolsScreen() {
  const insets = useSafeAreaInsets();
  const { isLandscape, isTablet, horizontalPadding, contentMaxWidth } = useResponsiveLayout();
  const useTwoColumns = isLandscape || isTablet;

  const {
    reporterIdentity,
    isLoading: isVaultLoading,
    error: vaultError,
    clearError,
    registerIdentity,
    logout,
  } = useSecureIdentity();

  const isOfflineMode = useIsOfflineMode();
  const pendingSyncCount = usePendingSyncCount();
  const isSyncingQueue = useIsSyncingQueue();
  const lastSyncedAt = useLastSyncedAt();
  const setOfflineMode = useCivicStore((s) => s.setOfflineMode);
  const flushOfflineQueue = useCivicStore((s) => s.flushOfflineQueue);
  const enqueueOfflineReport = useCivicStore((s) => s.enqueueOfflineReport);
  const userLocation = useCivicStore((s) => s.userLocation);
  const reportsCount = useCivicStore((s) => s.reports.length);

  const [fullName, setFullName] = useState('');
  const [rawNik, setRawNik] = useState('');
  const [savedDocs, setSavedDocs] = useState<OfflineReportDocument[]>([]);
  const [status, setStatus] = useState('Kredensial dan dokumen tersimpan aman di perangkat ini.');
  const [isBusy, setIsBusy] = useState(false);

  const refreshSavedDocs = useCallback(async () => {
    try {
      const docs = await offlineFiles.readReports();
      setSavedDocs(docs);
    } catch {
      setStatus('Gagal memuat daftar dokumen lokal.');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void offlineFiles
      .readReports()
      .then((docs) => {
        if (!cancelled) setSavedDocs(docs);
      })
      .catch(() => {
        if (!cancelled) setSavedDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [reportsCount, pendingSyncCount]);

  const handleFullNameChange = useCallback(
    (value: string) => {
      clearError();
      setFullName(value);
    },
    [clearError],
  );

  const handleRawNikChange = useCallback(
    (value: string) => {
      clearError();
      setRawNik(value.replace(/[^0-9]/g, ''));
    },
    [clearError],
  );

  const handleRegisterIdentity = useCallback(async () => {
    clearError();
    const ok = await registerIdentity(fullName, rawNik);
    if (ok) {
      setFullName('');
      setRawNik('');
      setStatus('Identitas pelapor terverifikasi dan disimpan ke Keychain/Keystore.');
    }
  }, [clearError, fullName, rawNik, registerIdentity]);

  const handlePurgeVault = useCallback(() => {
    Alert.alert(
      'Hapus Kredensial?',
      'Token sesi dan NIK terenkripsi akan dihapus permanen dari perangkat ini.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => {
            void logout()
              .then(() => {
                setStatus('Vault berhasil dibersihkan dari perangkat.');
              })
              .catch(() => {
                setStatus('Gagal membersihkan vault perangkat.');
              });
          },
        },
      ],
    );
  }, [logout]);

  const handleManualSync = useCallback(async () => {
    if (isOfflineMode) {
      Alert.alert('Mode Offline Aktif', 'Matikan Mode Offline untuk menyinkronkan antrean.');
      return;
    }
    try {
      const summary = await flushOfflineQueue();
      await refreshSavedDocs();
      if (summary.syncedIds.length > 0) {
        setStatus(`${summary.syncedIds.length} laporan berhasil disinkronkan.`);
      } else if (summary.remainingCount === 0) {
        setStatus('Semua laporan sudah tersinkron.');
      } else {
        setStatus('Sinkronisasi ditunda. Periksa koneksi jaringan.');
      }
    } catch {
      setStatus('Sinkronisasi gagal dijalankan. Coba lagi nanti.');
    }
  }, [flushOfflineQueue, isOfflineMode, refreshSavedDocs]);

  const pickPhotoReport = useCallback(async () => {
    const permission = await justInTimePermissions.requestCamera();
    if (permission !== 'granted') {
      Alert.alert('Izin kamera diperlukan', 'Izinkan kamera saat mengambil foto laporan.');
      return;
    }
    setIsBusy(true);
    try {
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const uri = await offlineFiles.importMedia(asset.uri, asset.fileName ?? 'laporan.jpg');
      const coords = userLocation ?? MALANG_CENTER;
      const now = Date.now();
      enqueueOfflineReport({
        id: `rpt-cam-${now}`,
        title: `Foto Laporan (${new Date(now).toLocaleTimeString('id-ID')})`,
        category: 'Laporan Lapangan',
        severity: 'MEDIUM',
        coordinates: coords,
        timestamp: now,
        photoUri: uri,
        localVaultUri: uri,
        syncStatus: 'PENDING_UPLOAD',
        watermarkMetadata: {
          capturedAt: new Date(now).toISOString(),
          gpsAccuracy: userLocation ? 4.0 : null,
          coordinates: coords,
        },
      });
      await refreshSavedDocs();
      setStatus('Foto laporan disimpan ke folder privat dan ditambahkan ke peta.');
    } catch {
      setStatus('Kamera tidak tersedia atau foto gagal disalin ke penyimpanan lokal.');
    } finally {
      setIsBusy(false);
    }
  }, [enqueueOfflineReport, refreshSavedDocs, userLocation]);

  const maskedTokenPreview = useMemo(
    () => (reporterIdentity ? `${reporterIdentity.authToken.slice(0, 12)}••••` : ''),
    [reporterIdentity],
  );

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 56 : 0}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: 18,
            paddingBottom: Math.max(insets.bottom, 16) + 20,
            paddingLeft: Math.max(insets.left, horizontalPadding),
            paddingRight: Math.max(insets.right, horizontalPadding),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.innerWrap, { maxWidth: contentMaxWidth }]}>
          <Text style={styles.eyebrow}>OFFLINE & PRIVASI</Text>
          <Text style={styles.title}>Identitas Terenkripsi & Sinkronisasi</Text>
          <Text style={styles.description}>
            Identitas pelapor dan NIK disimpan terpisah di Keychain/Android Keystore. Laporan
            offline tersimpan di sandbox privat dan tersinkron otomatis saat online.
          </Text>

          <View style={[styles.cardsGrid, useTwoColumns && styles.cardsGridTwoCols]}>
            <View style={[styles.card, useTwoColumns && styles.cardHalf]}>
              <Text style={styles.sectionTitle}>Vault Identitas Pelapor</Text>

              {reporterIdentity ? (
                <View style={styles.verifiedBox}>
                  <View style={styles.verifiedBadge}>
                    <Text style={styles.verifiedBadgeText}>● TERVERIFIKASI DI VAULT</Text>
                  </View>
                  <Text style={styles.verifiedName}>{reporterIdentity.fullName}</Text>
                  <Text style={styles.verifiedMeta}>NIK: {reporterIdentity.nikMasked}</Text>
                  <Text style={styles.verifiedMeta}>ID: {reporterIdentity.reporterId}</Text>
                  <Text style={styles.verifiedMeta}>Token: {maskedTokenPreview}</Text>

                  <AnimatedPressable
                    accessibilityRole="button"
                    disabled={isVaultLoading}
                    onPress={handlePurgeVault}
                    style={styles.dangerButton}
                  >
                    <Text style={styles.dangerButtonText}>Hapus Kredensial (Purge Vault)</Text>
                  </AnimatedPressable>
                </View>
              ) : (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Nama Lengkap</Text>
                    <TextInput
                      value={fullName}
                      onChangeText={handleFullNameChange}
                      placeholder="Masukkan nama lengkap"
                      placeholderTextColor="#94A3B8"
                      style={styles.input}
                      returnKeyType="next"
                    />
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>NIK (16 digit angka)</Text>
                    <TextInput
                      value={rawNik}
                      onChangeText={handleRawNikChange}
                      placeholder="3573xxxxxxxxxxxx"
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      maxLength={16}
                      secureTextEntry
                      style={styles.input}
                      returnKeyType="done"
                    />
                  </View>

                  {vaultError && <Text style={styles.errorText}>{vaultError}</Text>}

                  <AnimatedPressable
                    accessibilityRole="button"
                    disabled={isVaultLoading}
                    onPress={() => void handleRegisterIdentity()}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isVaultLoading ? 'Menyimpan ke Vault…' : 'Verifikasi & Simpan ke Vault'}
                    </Text>
                  </AnimatedPressable>
                </>
              )}
            </View>

            <View style={[styles.card, useTwoColumns && styles.cardHalf]}>
              <Text style={styles.sectionTitle}>Mode Offline & Dokumen Lokal</Text>

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.switchLabel}>Mode Offline</Text>
                  <Text style={styles.switchHint}>
                    {isOfflineMode
                      ? 'Aktif — laporan baru masuk antrean lokal'
                      : 'Nonaktif — sinkronisasi otomatis aktif'}
                  </Text>
                </View>
                <Switch
                  value={isOfflineMode}
                  onValueChange={setOfflineMode}
                  trackColor={{ false: '#CBD5E1', true: '#99F6E4' }}
                  thumbColor={isOfflineMode ? '#0F766E' : '#F8FAFC'}
                />
              </View>

              <View style={styles.syncRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.syncCountText}>
                    Antrean sync: {pendingSyncCount} laporan
                  </Text>
                  <Text style={styles.switchHint}>
                    {lastSyncedAt
                      ? `Terakhir sync: ${new Date(lastSyncedAt).toLocaleTimeString('id-ID')}`
                      : 'Belum ada sinkronisasi sesi ini'}
                  </Text>
                </View>
                <AnimatedPressable
                  accessibilityRole="button"
                  disabled={isSyncingQueue || pendingSyncCount === 0}
                  onPress={() => void handleManualSync()}
                  style={[
                    styles.smallButton,
                    (isSyncingQueue || pendingSyncCount === 0) && styles.buttonDisabled,
                  ]}
                >
                  <Text style={styles.smallButtonText}>
                    {isSyncingQueue ? 'Sync…' : 'Sync'}
                  </Text>
                </AnimatedPressable>
              </View>

              <AnimatedPressable
                accessibilityRole="button"
                disabled={isBusy}
                onPress={() => void pickPhotoReport()}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryButtonText}>Ambil Foto Laporan Cepat</Text>
              </AnimatedPressable>

              <Text style={styles.subSectionTitle}>
                Laporan Tersimpan Lokal ({savedDocs.length})
              </Text>
              {savedDocs.length === 0 ? (
                <Text style={styles.helper}>
                  Belum ada laporan tersimpan di perangkat. Buat laporan dari tab Peta atau
                  ambil foto di sini.
                </Text>
              ) : (
                <View style={styles.docsList}>
                  {savedDocs.slice(0, 4).map((doc) => (
                    <View key={doc.id} style={styles.docItem}>
                      <Text style={styles.docTitle} numberOfLines={1}>
                        {doc.title}
                      </Text>
                      <Text style={styles.docMeta}>
                        {doc.syncStatus === 'SYNCED' ? 'Tersinkron' : 'Lokal / Antre'} ·{' '}
                        {new Date(doc.createdAt).toLocaleTimeString('id-ID')}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>

          <Animated.View layout={LinearTransition.springify()} style={styles.statusCard}>
            {isBusy || isVaultLoading || isSyncingQueue ? (
              <SkeletonBox width="65%" height={16} borderRadius={6} />
            ) : (
              <Text accessibilityLiveRegion="polite" style={styles.status}>
                {status}
              </Text>
            )}
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  content: {
    flexGrow: 1,
  },
  innerWrap: {
    width: '100%',
    alignSelf: 'center',
  },
  eyebrow: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    color: '#0F172A',
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '800',
    marginTop: 7,
  },
  description: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 20,
  },
  cardsGrid: {
    flexDirection: 'column',
    gap: 14,
  },
  cardsGridTwoCols: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHalf: {
    flex: 1,
  },
  sectionTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  subSectionTitle: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
    marginBottom: 8,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  label: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 5,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  verifiedBox: {
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  verifiedBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 8,
  },
  verifiedBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0F766E',
  },
  verifiedName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  verifiedMeta: {
    fontSize: 12,
    color: '#334155',
    marginBottom: 2,
  },
  dangerButton: {
    marginTop: 12,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dangerButtonText: {
    color: '#B91C1C',
    fontWeight: '700',
    fontSize: 13,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  switchTextWrap: {
    flex: 1,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  syncCountText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  switchHint: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  smallButton: {
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#0F766E',
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  smallButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  helper: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
  },
  primaryButton: {
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  docsList: {
    gap: 8,
  },
  docItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  docTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  docMeta: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  statusCard: {
    marginTop: 14,
    paddingHorizontal: 4,
    minHeight: 22,
    justifyContent: 'center',
  },
  status: {
    color: '#334155',
    fontSize: 13,
    lineHeight: 19,
  },
});
