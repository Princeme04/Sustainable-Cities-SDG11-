import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { formatCategoryLabel, SEVERITY_META } from '../../utils/categoryGrouping';
import type { CivicReport, SyncStatus } from '../../types/civic';

const METERS_PER_KILOMETER = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const COORDINATE_DECIMALS = 5;

interface NearestReportHUDProps {
  report: CivicReport;
  distanceMeters: number;
  expanded: boolean;
  onToggle: () => void;
  onFocusReport?: () => void;
}

function formatDistance(meters: number): string {
  if (meters >= METERS_PER_KILOMETER) {
    return `${(meters / METERS_PER_KILOMETER).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

function formatRelativeTime(timestamp: number): string {
  const elapsedMs = Math.max(0, Date.now() - timestamp);
  const clockText = new Date(timestamp).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (elapsedMs < MINUTE_MS) return `Baru saja · ${clockText}`;
  if (elapsedMs < HOUR_MS) {
    return `${Math.floor(elapsedMs / MINUTE_MS)} mnt lalu · ${clockText}`;
  }
  return `${Math.floor(elapsedMs / HOUR_MS)} jam lalu · ${clockText}`;
}

function formatSyncLabel(syncStatus: SyncStatus): string {
  if (syncStatus === 'SYNCED') return 'Tersinkron';
  if (syncStatus === 'FAILED') return 'Gagal sinkron';
  return 'Menunggu sinkronisasi';
}

function formatReporterText(report: CivicReport): string {
  if (report.isAnonymous) return 'Anonim';
  return report.reporterLabel ?? 'Warga Terdaftar';
}

const CHEVRON_TIMING = {
  duration: 220,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

/**
 * Geometric chevron (^ or inverted ^) that smoothly rotates across platforms.
 */
function ChevronGlyph({ pointingUp }: { pointingUp: boolean }) {
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(pointingUp ? 0 : 180);

  useEffect(() => {
    const target = pointingUp ? 0 : 180;
    if (reduceMotion) {
      cancelAnimation(rotation);
      rotation.set(target);
      return;
    }
    rotation.set(withTiming(target, CHEVRON_TIMING));
    return () => {
      cancelAnimation(rotation);
    };
  }, [pointingUp, reduceMotion, rotation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <View style={[styles.chevronGlyph, styles.chevronUp]} />
    </Animated.View>
  );
}

/**
 * Interactive bottom button card displaying the nearest civic obstacle
 * and expanding inline to reveal full report details and map focus action.
 */
export function NearestReportHUD({
  report,
  distanceMeters,
  expanded,
  onToggle,
  onFocusReport,
}: NearestReportHUDProps) {
  const severityMeta = SEVERITY_META[report.severity];
  const accuracyMeters = report.watermarkMetadata.gpsAccuracy;
  const coordinateLabel = `${report.coordinates.latitude.toFixed(COORDINATE_DECIMALS)}, ${report.coordinates.longitude.toFixed(COORDINATE_DECIMALS)}`;

  return (
    <View style={styles.card}>
      <AnimatedPressable
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel="Informasi hambatan terdekat dan detailnya"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.headerButton}
      >
        <View style={[styles.iconContainer, { backgroundColor: severityMeta.color }]}>
          <Text style={styles.icon}>{severityMeta.shortCode}</Text>
        </View>

        <View style={styles.textContainer}>
          <View style={styles.eyebrowRow}>
            <View style={styles.liveDot} />
            <Text style={styles.eyebrowText}>HAMBATAN TERDEKAT</Text>
          </View>
          <Text style={styles.title} numberOfLines={expanded ? 2 : 1}>
            {report.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {formatCategoryLabel(report.category)} · {severityMeta.label}
          </Text>
        </View>

        <View style={styles.rightCol}>
          <Text style={styles.distanceValue}>{formatDistance(distanceMeters)}</Text>
          <View style={styles.expandBadge}>
            <Text style={styles.expandBadgeText}>{expanded ? 'Tutup' : 'Detail'}</Text>
            <ChevronGlyph pointingUp={!expanded} />
          </View>
        </View>
      </AnimatedPressable>

      {expanded && (
        <Animated.View
          entering={FadeIn.duration(200).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          style={styles.detailPanel}
        >
          <View style={styles.detailGrid}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Waktu</Text>
              <Text style={styles.detailValue}>{formatRelativeTime(report.timestamp)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Koordinat</Text>
              <Text style={styles.detailValue}>
                {coordinateLabel}
                {accuracyMeters !== null ? ` (±${Math.round(accuracyMeters)} m)` : ''}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Pelapor</Text>
              <Text style={styles.detailValue}>{formatReporterText(report)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Status</Text>
              <Text style={styles.detailValue}>{formatSyncLabel(report.syncStatus)}</Text>
            </View>
          </View>

          {report.photoUri && (
            <Image source={{ uri: report.photoUri }} style={styles.photoPreview} />
          )}

          {onFocusReport && (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Fokuskan peta ke titik hambatan terdekat"
              onPress={onFocusReport}
              style={styles.focusButton}
            >
              <Text style={styles.focusButtonText}>Lihat Titik di Peta</Text>
            </AnimatedPressable>
          )}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 6,
    overflow: 'hidden',
  },
  headerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  icon: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  textContainer: {
    flex: 1,
    marginRight: 10,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#0F766E',
  },
  eyebrowText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#0F766E',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  meta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  distanceValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F766E',
  },
  expandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  expandBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
  chevronGlyph: {
    width: 7,
    height: 7,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderColor: '#0F766E',
  },
  chevronUp: {
    marginTop: 2,
    transform: [{ rotate: '45deg' }],
  },
  chevronDown: {
    marginBottom: 2,
    transform: [{ rotate: '225deg' }],
  },
  detailPanel: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  detailGrid: {
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  photoPreview: {
    width: '100%',
    height: 110,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  focusButton: {
    height: 38,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
