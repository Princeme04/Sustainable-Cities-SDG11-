import React, { useCallback, useMemo, useState } from 'react';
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
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { CategoryDropdown } from '../ui/CategoryDropdown';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useCivicReports, useReporterIdentity } from '../../store/useCivicStore';
import { groupRelatedCategories, SEVERITY_META } from '../../utils/categoryGrouping';
import { justInTimePermissions } from '../../services/justInTimePermissions';
import { offlineFiles } from '../../services/offlineFiles';
import type {
  CivicReport,
  Coordinates,
  SeverityLevel,
} from '../../types/civic';

interface CreateReportModalProps {
  visible: boolean;
  initialCoordinates: Coordinates;
  userLocation: Coordinates | null;
  onClose: () => void;
  onSubmit: (report: CivicReport) => void;
}

const SEVERITIES: SeverityLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function CreateReportModalInner({
  visible,
  initialCoordinates,
  userLocation,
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
  const [customCoordinates, setCustomCoordinates] = useState<Coordinates | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isImportingPhoto, setIsImportingPhoto] = useState(false);

  const coordinates = customCoordinates ?? userLocation ?? initialCoordinates;

  const resetForm = useCallback(() => {
    setTitle('');
    setSelectedGroupKey('');
    setCategoryLabel('');
    setSeverity('HIGH');
    setCustomCoordinates(null);
    setPhotoUri(null);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    onClose();
  }, [onClose, resetForm]);

  const importAsset = useCallback(async (asset: ImagePicker.ImagePickerAsset) => {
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
  }, []);

  const handleCamera = useCallback(async () => {
    const permission = await justInTimePermissions.requestCamera();
    if (permission !== 'granted') {
      Alert.alert('Izin kamera diperlukan', 'Izinkan akses kamera untuk mengambil foto bukti.');
      return;
    }
    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      if (!result.canceled && result.assets[0]) {
        await importAsset(result.assets[0]);
      }
    } catch {
      Alert.alert('Kamera tidak tersedia', 'Gagal membuka kamera pada perangkat ini.');
    }
  }, [importAsset]);

  const handleGallery = useCallback(async () => {
    const permission = await justInTimePermissions.requestMediaLibrary();
    if (permission !== 'granted') {
      Alert.alert('Izin galeri diperlukan', 'Izinkan akses galeri untuk memilih foto bukti.');
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      if (!result.canceled && result.assets[0]) {
        await importAsset(result.assets[0]);
      }
    } catch {
      Alert.alert('Galeri tidak tersedia', 'Gagal membuka galeri pada perangkat ini.');
    }
  }, [importAsset]);

  const handleCategorySelect = useCallback(
    (selection: { key: string; label: string }) => {
      setSelectedGroupKey(selection.key);
      setCategoryLabel(selection.label);
    },
    [],
  );

  const handleUseGps = useCallback(() => {
    if (userLocation) setCustomCoordinates(userLocation);
  }, [userLocation]);

  const handleRemovePhoto = useCallback(() => {
    setPhotoUri(null);
  }, []);

  const handleSubmit = useCallback(() => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      Alert.alert('Judul belum lengkap', 'Masukkan judul laporan minimal 3 karakter.');
      return;
    }

    const chosenCategory =
      categoryLabel.trim() || categoryGroups[0]?.rawCategories[0] || 'Hambatan Umum';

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
      watermarkMetadata: {
        capturedAt: new Date(now).toISOString(),
        gpsAccuracy: userLocation ? 4.0 : null,
        coordinates,
      },
    };

    onSubmit(newReport);
    resetForm();
  }, [
    categoryGroups,
    categoryLabel,
    coordinates,
    onSubmit,
    photoUri,
    resetForm,
    severity,
    title,
    userLocation,
  ]);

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
            <View style={styles.identityBanner}>
              <Text style={styles.identityText}>
                {reporterIdentity
                  ? `Pelapor terverifikasi: ${reporterIdentity.fullName} (${reporterIdentity.nikMasked})`
                  : 'Mode Anonim — verifikasi identitas di tab Offline & Privasi'}
              </Text>
            </View>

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
              allowCustomInput
              placeholder="Pilih kelompok atau tulis kategori baru"
              onSelect={handleCategorySelect}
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
            <View style={styles.coordRow}>
              <Text style={styles.coordText}>
                {coordinates.latitude.toFixed(5)}, {coordinates.longitude.toFixed(5)}
              </Text>
              {userLocation && (
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={handleUseGps}
                  style={styles.gpsBtn}
                >
                  <Text style={styles.gpsBtnText}>Gunakan GPS Saya</Text>
                </AnimatedPressable>
              )}
            </View>

            <Text style={styles.label}>Foto Bukti (Opsional)</Text>
            <View style={styles.photoActions}>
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
                  onPress={handleRemovePhoto}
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

export const CreateReportModal = React.memo(CreateReportModalInner);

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
  identityBanner: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  identityText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 4,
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
  coordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  coordText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  gpsBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#CCFBF1',
  },
  gpsBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
  photoActions: {
    flexDirection: 'row',
    gap: 10,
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
