import React from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { formatCategoryLabel, SEVERITY_META } from '../../utils/categoryGrouping';
import type { CivicReport } from '../../types/civic';

const COORDINATE_DECIMALS = 5;

interface ReportPhotoModalProps {
  report: CivicReport | null;
  onClose: () => void;
}

function formatCapturedTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Full-screen responsive lightbox modal for inspecting report evidence photos
 * across phone portrait, phone landscape, and tablet viewports.
 */
export function ReportPhotoModal({ report, onClose }: ReportPhotoModalProps) {
  const insets = useSafeAreaInsets();
  const { width, height, isLandscape, isTablet } = useResponsiveLayout();

  const photoUri = report?.photoUri ?? null;
  const visible = Boolean(report && photoUri);

  if (!report || !photoUri) {
    return null;
  }

  const severityMeta = SEVERITY_META[report.severity];
  const cardMaxWidth = isTablet ? Math.min(width - 64, 760) : width - 24;
  const imageHeight = isLandscape
    ? Math.max(170, Math.round(height * 0.56))
    : Math.max(240, Math.min(Math.round(height * 0.52), 480));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 12),
            paddingLeft: Math.max(insets.left, 12),
            paddingRight: Math.max(insets.right, 12),
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup pratinjau foto laporan"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />

        <Animated.View
          entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          style={[styles.dialog, { maxWidth: cardMaxWidth }]}
        >
          <View style={styles.topBar}>
            <View style={styles.titleWrap}>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.severityBadge,
                    { backgroundColor: severityMeta.color },
                  ]}
                >
                  <Text style={styles.severityBadgeText}>{severityMeta.label}</Text>
                </View>
                <Text style={styles.categoryText} numberOfLines={1}>
                  {formatCategoryLabel(report.category)}
                </Text>
              </View>
              <Text style={styles.title} numberOfLines={2}>
                {report.title}
              </Text>
            </View>

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Tutup foto"
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>✕ Tutup</Text>
            </AnimatedPressable>
          </View>

          <View style={[styles.imageStage, { height: imageHeight }]}>
            <Image
              source={{ uri: photoUri }}
              resizeMode="contain"
              style={styles.fullImage}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerMeta}>
              {formatCapturedTimestamp(report.timestamp)} ·{' '}
              {report.isAnonymous ? 'Anonim' : (report.reporterLabel ?? 'Warga')}
            </Text>
            <Text style={styles.footerCoords}>
              {report.coordinates.latitude.toFixed(COORDINATE_DECIMALS)},{' '}
              {report.coordinates.longitude.toFixed(COORDINATE_DECIMALS)}
            </Text>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialog: {
    width: '100%',
    backgroundColor: '#0F172A',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#334155',
    overflow: 'hidden',
    elevation: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  titleWrap: {
    flex: 1,
    gap: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  severityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  severityBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  categoryText: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '800',
  },
  closeButton: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  imageStage: {
    width: '100%',
    backgroundColor: '#020617',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  footerMeta: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  footerCoords: {
    color: '#5EEAD4',
    fontSize: 11,
    fontWeight: '700',
  },
});
