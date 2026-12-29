import React, { useMemo, useState } from 'react';
import {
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
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { CategoryDropdown } from '../ui/CategoryDropdown';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useCivicStore } from '../../store/useCivicStore';
import { groupRelatedCategories, SEVERITY_META } from '../../utils/categoryGrouping';
import { validateAdminReportDraft } from '../../utils/adminHelpers';
import {
  saveAdminReport,
  uploadAdminReportPhoto,
  type AdminReportItem,
} from '../../services/adminApi';
import type { SeverityLevel } from '../../types/civic';

const SEVERITIES: SeverityLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const DEFAULT_LAT = '-7.96660';
const DEFAULT_LNG = '112.63260';

interface AdminReportFormModalProps {
  visible: boolean;
  report: AdminReportItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AdminReportFormModal({
  visible,
  report,
  onClose,
  onSaved,
}: AdminReportFormModalProps) {
  if (!visible) return null;
  return (
    <AdminReportFormContent
      key={report?.id ?? 'create'}
      report={report}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function AdminReportFormContent({
  report,
  onClose,
  onSaved,
}: {
  report: AdminReportItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, isLandscape } = useResponsiveLayout();
  const reports = useCivicStore((state) => state.reports);
  const addReport = useCivicStore((state) => state.addReport);
  const categoryGroups = useMemo(() => groupRelatedCategories(reports), [reports]);

  const [title, setTitle] = useState(report?.title ?? '');
  const [selectedGroupKey, setSelectedGroupKey] = useState('');
  const [categoryLabel, setCategoryLabel] = useState(report?.category ?? '');
  const [severity, setSeverity] = useState<SeverityLevel>(report?.severity ?? 'MEDIUM');
  const [latitude, setLatitude] = useState(
    report ? String(report.latitude) : DEFAULT_LAT,
  );
  const [longitude, setLongitude] = useState(
    report ? String(report.longitude) : DEFAULT_LNG,
  );
  const [isAnonymous, setIsAnonymous] = useState(report?.isAnonymous ?? false);
  const [reporterLabel, setReporterLabel] = useState(report?.reporterLabel ?? '');
  const [photoUri, setPhotoUri] = useState<string | null>(report?.photoUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handlePickPhoto = async () => {
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) {
        setPhotoUri(asset.uri);
      }
    } catch {
      setError('Gagal membuka galeri.');
    }
  };

  const handleSave = async () => {
    const validationError = validateAdminReportDraft({
      title,
      category: categoryLabel,
      latitude,
      longitude,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const latNum = Number(latitude.replace(',', '.'));
    const lngNum = Number(longitude.replace(',', '.'));
    const targetId = report?.id ?? `rpt-${Date.now()}`;

    setSaving(true);
    setError('');
    try {
      let resolvedPhotoUrl = photoUri;
      if (photoUri && !photoUri.startsWith('http')) {
        resolvedPhotoUrl = await uploadAdminReportPhoto(targetId, photoUri);
      }
      const saved = await saveAdminReport({
        id: targetId,
        title: title.trim(),
        category: categoryLabel.trim(),
        severity,
        latitude: latNum,
        longitude: lngNum,
        isAnonymous,
        reporterLabel: isAnonymous ? 'Anonim' : reporterLabel.trim() || 'Admin',
        photoUrl: resolvedPhotoUrl,
      });

      const coordinates = { latitude: saved.latitude, longitude: saved.longitude };
      addReport({
        id: saved.id,
        title: saved.title,
        category: saved.category,
        severity: saved.severity,
        coordinates,
        timestamp: new Date(saved.reportedAt).getTime(),
        photoUri: saved.photoUrl,
        syncStatus: 'SYNCED',
        isAnonymous: saved.isAnonymous,
        reporterLabel: saved.reporterLabel ?? undefined,
        userId: saved.userId ?? undefined,
        watermarkMetadata: {
          capturedAt: saved.reportedAt,
          gpsAccuracy: null,
          coordinates,
        },
      });
      onSaved();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal menyimpan laporan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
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
            <Text style={styles.headerTitle}>
              {report ? 'Ubah Laporan' : 'Buat Laporan (Admin)'}
            </Text>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={onClose}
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
            <Text style={styles.label}>Judul Kejadian</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Contoh: Pohon tumbang di Jl. Ijen"
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />

            <Text style={styles.label}>Kategori</Text>
            <CategoryDropdown
              groups={categoryGroups}
              selectedKey={selectedGroupKey}
              selectedLabel={categoryLabel || undefined}
              showCounts={false}
              menuTitle="Pilih Kategori"
              placeholder="Pilih kategori"
              onSelect={(selection) => {
                setSelectedGroupKey(selection.key);
                setCategoryLabel(selection.label);
              }}
            />

            <Text style={styles.label}>Tingkat Hambatan</Text>
            <View style={styles.chipRow}>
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

            <View style={styles.coordRow}>
              <View style={styles.coordCol}>
                <Text style={styles.label}>Latitude</Text>
                <TextInput
                  value={latitude}
                  onChangeText={setLatitude}
                  keyboardType="numbers-and-punctuation"
                  style={styles.input}
                />
              </View>
              <View style={styles.coordCol}>
                <Text style={styles.label}>Longitude</Text>
                <TextInput
                  value={longitude}
                  onChangeText={setLongitude}
                  keyboardType="numbers-and-punctuation"
                  style={styles.input}
                />
              </View>
            </View>

            <AnimatedPressable
              accessibilityRole="switch"
              accessibilityState={{ checked: isAnonymous }}
              onPress={() => setIsAnonymous((current) => !current)}
              style={styles.switchRow}
            >
              <Text style={styles.switchLabel}>
                {isAnonymous ? 'Anonim' : 'Tampilkan Label Pelapor'}
              </Text>
              <View style={[styles.track, isAnonymous && styles.trackActive]}>
                <View style={[styles.thumb, isAnonymous && styles.thumbActive]} />
              </View>
            </AnimatedPressable>

            {!isAnonymous ? (
              <>
                <Text style={styles.label}>Label Pelapor</Text>
                <TextInput
                  value={reporterLabel}
                  onChangeText={setReporterLabel}
                  placeholder="Admin / Nama pelapor"
                  placeholderTextColor="#94A3B8"
                  style={styles.input}
                />
              </>
            ) : null}

            <Text style={styles.label}>Foto Bukti (Opsional)</Text>
            <View style={styles.photoActionRow}>
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => void handlePickPhoto()}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Pilih dari Galeri</Text>
              </AnimatedPressable>
              {photoUri ? (
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => setPhotoUri(null)}
                  style={styles.removeBtn}
                >
                  <Text style={styles.removeBtnText}>Hapus</Text>
                </AnimatedPressable>
              ) : null}
            </View>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />
            ) : null}

            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

            <AnimatedPressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleSave()}
              style={[styles.submitBtn, saving && styles.disabled]}
            >
              <Text style={styles.submitBtnText}>
                {saving ? 'Menyimpan…' : report ? 'Simpan Perubahan' : 'Buat Laporan'}
              </Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  closeBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
  },
  closeBtnText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  formContent: { gap: 10, paddingBottom: 16 },
  label: { color: '#334155', fontSize: 12, fontWeight: '700', marginTop: 2 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    color: '#0F172A',
    fontSize: 14,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: '#CCFBF1' },
  chipText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: '#0F766E' },
  coordRow: { flexDirection: 'row', gap: 10 },
  coordCol: { flex: 1, gap: 6 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  switchLabel: { color: '#334155', fontSize: 13, fontWeight: '700' },
  track: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#CBD5E1',
    padding: 3,
    justifyContent: 'center',
  },
  trackActive: { backgroundColor: '#0F766E' },
  thumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
  },
  thumbActive: { alignSelf: 'flex-end' },
  photoActionRow: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: '#334155', fontSize: 13, fontWeight: '700' },
  removeBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { color: '#B91C1C', fontSize: 13, fontWeight: '700' },
  previewImage: { width: '100%', height: 150, borderRadius: 12, backgroundColor: '#E2E8F0' },
  error: { color: '#B91C1C', fontSize: 12, lineHeight: 17 },
  submitBtn: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
});
