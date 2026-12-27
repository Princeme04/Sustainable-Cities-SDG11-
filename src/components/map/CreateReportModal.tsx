import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { CategoryDropdown } from '../ui/CategoryDropdown';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import {
  useCivicReports,
  useCivicStore,
  useReporterIdentity,
} from '../../store/useCivicStore';
import { groupRelatedCategories, SEVERITY_META } from '../../utils/categoryGrouping';
import { justInTimePermissions } from '../../services/justInTimePermissions';
import { offlineFiles } from '../../services/offlineFiles';
import type {
  CivicReport,
  Coordinates,
  ReporterIdentity,
  SeverityLevel,
} from '../../types/civic';

type CoordinateSource = 'default' | 'gps' | 'map';

const MIN_TITLE_LENGTH = 3;
const COORDINATE_DECIMALS = 5;
const PHOTO_QUALITY = 0.75;
const DEFAULT_GPS_ACCURACY_METERS = 4.0;
const SEVERITIES: SeverityLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

interface CreateReportModalProps {
  visible: boolean;
  initialCoordinates: Coordinates;
  userLocation: Coordinates | null;
  pickedCoordinates: Coordinates | null;
  onPickFromMap: (startCoordinates: Coordinates) => void;
  onClearPickedCoordinates: () => void;
  onClose: () => void;
  onSubmit: (report: CivicReport) => void;
}

/**
 * Fetches fresh foreground GPS coordinates with fallback to the last known fix.
 */
async function fetchCurrentDevicePosition(): Promise<{
  coordinates: Coordinates;
  accuracy: number | null;
}> {
  try {
    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      coordinates: {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      },
      accuracy: current.coords.accuracy ?? DEFAULT_GPS_ACCURACY_METERS,
    };
  } catch {
    const lastKnown = await Location.getLastKnownPositionAsync();
    if (!lastKnown) {
      throw new Error('LOCATION_UNAVAILABLE');
    }
    return {
      coordinates: {
        latitude: lastKnown.coords.latitude,
        longitude: lastKnown.coords.longitude,
      },
      accuracy: lastKnown.coords.accuracy ?? null,
    };
  }
}

function getCoordinateSourceLabel(
  source: CoordinateSource,
  hasUserLocation: boolean,
): string {
  if (source === 'gps') return 'Lokasi GPS sekarang';
  if (source === 'map') return 'Titik pilihan dari peta';
  return hasUserLocation ? 'Lokasi perangkat terakhir' : 'Titik tengah peta';
}

function getAnonymousSubtitle(
  isAnonymous: boolean,
  reporterIdentity: ReporterIdentity | null,
): string {
  if (isAnonymous) {
    return 'Aktif — nama & NIK disembunyikan pada laporan ini';
  }
  if (reporterIdentity) {
    return `Nonaktif — kirim sebagai ${reporterIdentity.fullName} (${reporterIdentity.nikMasked})`;
  }
  return 'Nonaktif — kirim sebagai warga tanpa lampiran NIK';
}

function AnonymousToggleButton({
  isAnonymous,
  reporterIdentity,
  onToggle,
}: {
  isAnonymous: boolean;
  reporterIdentity: ReporterIdentity | null;
  onToggle: () => void;
}) {
  return (
    <AnimatedPressable
      scaleTo={0.98}
      accessibilityRole="switch"
      accessibilityLabel="Kirim secara Anonim"
      accessibilityState={{ checked: isAnonymous }}
      onPress={onToggle}
      style={[
        styles.anonButton,
        isAnonymous && styles.anonButtonActive,
      ]}
    >
      <View style={styles.anonTextCol}>
        <Text style={[styles.anonTitle, isAnonymous && styles.anonTitleActive]}>
          Kirim secara Anonim
        </Text>
        <Text style={styles.anonSubtitle}>
          {getAnonymousSubtitle(isAnonymous, reporterIdentity)}
        </Text>
      </View>

      <View style={[styles.toggleTrack, isAnonymous && styles.toggleTrackActive]}>
        <View style={[styles.toggleThumb, isAnonymous && styles.toggleThumbActive]} />
      </View>
    </AnimatedPressable>
  );
}

export function CreateReportModal({
  visible,
  initialCoordinates,
  userLocation,
  pickedCoordinates,
  onPickFromMap,
  onClearPickedCoordinates,
  onClose,
  onSubmit,
}: CreateReportModalProps) {
  const insets = useSafeAreaInsets();
  const { isLandscape, contentMaxWidth } = useResponsiveLayout();
  const reporterIdentity = useReporterIdentity();
  const reports = useCivicReports();
  const categoryGroups = useMemo(() => groupRelatedCategories(reports), [reports]);

  const [title, setTitle] = useState('');
  const [selectedGroupKey, setSelectedGroupKey] = useState('');
  const [categoryLabel, setCategoryLabel] = useState('');
  const [severity, setSeverity] = useState<SeverityLevel>('HIGH');
  const [gpsFix, setGpsFix] = useState<{
    coordinates: Coordinates;
    accuracy: number | null;
  } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isImportingPhoto, setIsImportingPhoto] = useState(false);
  const [anonymousOverride, setAnonymousOverride] = useState<boolean | null>(null);

  const isAnonymous = anonymousOverride ?? !reporterIdentity;
  const coordinateSource: CoordinateSource = pickedCoordinates
    ? 'map'
    : gpsFix
      ? 'gps'
      : 'default';
  const coordinates =
    pickedCoordinates ?? gpsFix?.coordinates ?? userLocation ?? initialCoordinates;
  const gpsAccuracy = pickedCoordinates ? null : (gpsFix?.accuracy ?? null);

  const resetForm = () => {
    setTitle('');
    setSelectedGroupKey('');
    setCategoryLabel('');
    setSeverity('HIGH');
    setGpsFix(null);
    setPhotoUri(null);
    setAnonymousOverride(null);
    onClearPickedCoordinates();
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleUseCurrentLocation = async () => {
    setIsLocating(true);
    try {
      const permission = await justInTimePermissions.requestLocation();
      const store = useCivicStore.getState();
      if (permission !== 'granted') {
        store.setPermissionStatus(permission);
        Alert.alert('Izin lokasi diperlukan', 'Aktifkan izin lokasi untuk memakai posisi saat ini.');
        return;
      }

      store.setPermissionStatus('granted');
      const fix = await fetchCurrentDevicePosition();
      store.setUserLocation(fix.coordinates);
      onClearPickedCoordinates();
      setGpsFix(fix);
    } catch {
      Alert.alert('Lokasi belum tersedia', 'Pastikan layanan GPS aktif atau pilih titik dari peta.');
    } finally {
      setIsLocating(false);
    }
  };

  const importAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    setIsImportingPhoto(true);
    try {
      const savedUri = await offlineFiles.importMedia(
        asset.uri,
        asset.fileName ?? 'laporan.jpg',
      );
      setPhotoUri(savedUri);
    } catch {
      Alert.alert('Gagal menyimpan foto', 'Foto tidak dapat disalin ke penyimpanan lokal.');
    } finally {
      setIsImportingPhoto(false);
    }
  };

  const handleCamera = async () => {
    try {
      const permission = await justInTimePermissions.requestCamera();
      if (permission !== 'granted') {
        Alert.alert('Izin kamera diperlukan', 'Izinkan akses kamera untuk mengambil foto bukti.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: PHOTO_QUALITY });
      if (!result.canceled && result.assets[0]) await importAsset(result.assets[0]);
    } catch {
      Alert.alert('Kamera tidak tersedia', 'Periksa izin perangkat atau pilih foto dari galeri.');
    }
  };

  const handleGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: PHOTO_QUALITY });
      if (!result.canceled && result.assets[0]) await importAsset(result.assets[0]);
    } catch {
      Alert.alert('Galeri tidak tersedia', 'Foto tidak dapat dipilih dari perangkat.');
    }
  };

  const handleSubmit = () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < MIN_TITLE_LENGTH) {
      Alert.alert('Judul belum lengkap', 'Masukkan judul laporan minimal 3 karakter.');
      return;
    }

    const chosenCategory = categoryLabel.trim();
    if (!chosenCategory) {
      Alert.alert('Kategori belum dipilih', 'Pilih salah satu kategori hambatan dari daftar.');
      return;
    }
    const reporterLabel = isAnonymous
      ? 'Anonim'
      : reporterIdentity
        ? `${reporterIdentity.fullName} (${reporterIdentity.nikMasked})`
        : 'Warga';

    const now = Date.now();
    const newReport: CivicReport = {
      id: `rpt-${now}`,
      title: trimmedTitle,
      category: chosenCategory,
      severity,
      coordinates,
      timestamp: now,
      photoUri,
      localVaultUri: photoUri ?? undefined,
      syncStatus: 'PENDING_UPLOAD',
      isAnonymous,
      reporterLabel,
      watermarkMetadata: {
        capturedAt: new Date(now).toISOString(),
        gpsAccuracy: gpsAccuracy ?? (userLocation ? DEFAULT_GPS_ACCURACY_METERS : null),
        coordinates,
      },
    };

    onSubmit(newReport);
    resetForm();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View
          style={[
            styles.sheet,
            {
              maxWidth: Math.min(contentMaxWidth, 560),
              maxHeight: isLandscape ? '92%' : '88%',
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Buat Laporan Baru</Text>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={handleClose}
              style={styles.closeBtn}
            >
              <Text style={styles.closeBtnText}>Tutup</Text>
            </AnimatedPressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.formContent}
          >
            <Text style={styles.label}>Privasi Pelapor</Text>
            <AnonymousToggleButton
              isAnonymous={isAnonymous}
              reporterIdentity={reporterIdentity}
              onToggle={() => setAnonymousOverride(!isAnonymous)}
            />

            <Text style={styles.label}>Judul Kejadian</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Contoh: Banjir di Jl. Gajayana"
              placeholderTextColor="#94A3B8"
              style={styles.input}
              returnKeyType="done"
            />

            <Text style={styles.label}>Kategori Hambatan</Text>
            <CategoryDropdown
              groups={categoryGroups}
              selectedKey={selectedGroupKey}
              selectedLabel={categoryLabel || undefined}
              showCounts={false}
              menuTitle="Pilih Kategori Hambatan"
              placeholder="Pilih kategori hambatan"
              onSelect={(selection) => {
                setSelectedGroupKey(selection.key);
                setCategoryLabel(selection.label);
              }}
            />

            <Text style={styles.label}>Tingkat Hambatan</Text>
            <View style={styles.chipWrap}>
              {SEVERITIES.map((value) => {
                const active = severity === value;
                return (
                  <AnimatedPressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setSeverity(value)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {SEVERITY_META[value].label}
                    </Text>
                  </AnimatedPressable>
                );
              })}
            </View>

            <Text style={styles.label}>Koordinat Lokasi</Text>
            <View style={styles.coordCard}>
              <View style={styles.coordHeaderRow}>
                <View style={styles.coordInfoCol}>
                  <Text style={styles.coordText}>
                    {coordinates.latitude.toFixed(COORDINATE_DECIMALS)},{' '}
                    {coordinates.longitude.toFixed(COORDINATE_DECIMALS)}
                  </Text>
                  <Text style={styles.coordSourceText}>
                    {getCoordinateSourceLabel(coordinateSource, userLocation !== null)}
                    {gpsAccuracy !== null ? ` · ±${Math.round(gpsAccuracy)} m` : ''}
                  </Text>
                </View>
                <View
                  style={[
                    styles.sourceBadge,
                    coordinateSource !== 'default' && styles.sourceBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.sourceBadgeText,
                      coordinateSource !== 'default' && styles.sourceBadgeTextActive,
                    ]}
                  >
                    {coordinateSource === 'map'
                      ? 'Peta'
                      : coordinateSource === 'gps'
                        ? 'GPS'
                        : 'Auto'}
                  </Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Pilih titik koordinat langsung dari peta"
                  onPress={() => {
                    setGpsFix(null);
                    onPickFromMap(coordinates);
                  }}
                  style={[
                    styles.coordActionBtn,
                    coordinateSource === 'map' && styles.coordActionBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.coordActionText,
                      coordinateSource === 'map' && styles.coordActionTextActive,
                    ]}
                  >
                    Pilih dari Peta
                  </Text>
                </AnimatedPressable>

                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel="Gunakan koordinat GPS lokasi sekarang"
                  disabled={isLocating}
                  onPress={() => void handleUseCurrentLocation()}
                  style={[
                    styles.coordActionBtn,
                    coordinateSource === 'gps' && styles.coordActionBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.coordActionText,
                      coordinateSource === 'gps' && styles.coordActionTextActive,
                    ]}
                  >
                    {isLocating ? 'Mencari GPS…' : 'Lokasi Sekarang'}
                  </Text>
                </AnimatedPressable>
              </View>
            </View>

            <Text style={styles.label}>Foto Bukti (Opsional)</Text>
            <View style={styles.actionRow}>
              <AnimatedPressable
                accessibilityRole="button"
                disabled={isImportingPhoto}
                onPress={() => void handleCamera()}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Ambil Foto</Text>
              </AnimatedPressable>
              <AnimatedPressable
                accessibilityRole="button"
                disabled={isImportingPhoto}
                onPress={() => void handleGallery()}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Pilih Galeri</Text>
              </AnimatedPressable>
            </View>

            {photoUri && (
              <View style={styles.previewWrap}>
                <Image source={{ uri: photoUri }} style={styles.previewImage} />
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => setPhotoUri(null)}
                  style={styles.removePhotoBtn}
                >
                  <Text style={styles.removePhotoText}>Hapus Foto</Text>
                </AnimatedPressable>
              </View>
            )}

            <AnimatedPressable
              accessibilityRole="button"
              onPress={handleSubmit}
              style={styles.submitBtn}
            >
              <Text style={styles.submitBtnText}>Kirim & Simpan Laporan</Text>
            </AnimatedPressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  closeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  formContent: {
    paddingBottom: 12,
    gap: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 4,
  },
  anonButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  anonButtonActive: {
    borderColor: '#5EEAD4',
    backgroundColor: '#F0FDFA',
  },
  anonTextCol: {
    flex: 1,
  },
  anonTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  anonTitleActive: {
    color: '#0F766E',
  },
  anonSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  toggleTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#CBD5E1',
    padding: 3,
    justifyContent: 'center',
  },
  toggleTrackActive: {
    backgroundColor: '#0F766E',
  },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
  },
  toggleThumbActive: {
    alignSelf: 'flex-end',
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  chipActive: {
    backgroundColor: '#CCFBF1',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  chipTextActive: {
    color: '#0F766E',
  },
  coordCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  coordHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  coordInfoCol: {
    flex: 1,
  },
  coordText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  coordSourceText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  sourceBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  sourceBadgeActive: {
    backgroundColor: '#CCFBF1',
  },
  sourceBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  sourceBadgeTextActive: {
    color: '#0F766E',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  coordActionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coordActionBtnActive: {
    borderColor: '#0F766E',
    backgroundColor: '#CCFBF1',
  },
  coordActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  coordActionTextActive: {
    color: '#115E59',
  },
  secondaryBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  previewWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  previewImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  removePhotoBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
  },
  removePhotoText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  submitBtn: {
    marginTop: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
