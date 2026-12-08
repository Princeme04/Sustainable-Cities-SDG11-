import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { formatCategoryLabel, SEVERITY_META } from '../../utils/categoryGrouping';
import type { CivicReport } from '../../types/civic';

interface NearestReportHUDProps {
  report: CivicReport;
  distanceMeters: number;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

/**
 * Bottom HUD card showing the nearest civic report and its
 * real-time Haversine distance from the user's location.
 */
export function NearestReportHUD({ report, distanceMeters }: NearestReportHUDProps) {
  const insets = useSafeAreaInsets();
  const { isLandscape } = useResponsiveLayout();
  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.25, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const severityMeta = SEVERITY_META[report.severity];

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18).stiffness(200)}
      layout={LinearTransition.springify().damping(18)}
      style={[
        styles.card,
        {
          bottom: Math.max(insets.bottom, 12) + 8,
          right: Math.max(insets.right, 16),
          left: isLandscape ? undefined : Math.max(insets.left, 16),
          width: isLandscape ? 340 : undefined,
        },
      ]}
    >
      <View style={[styles.iconContainer, { backgroundColor: severityMeta.color }]}>
        <Text style={styles.icon}>{severityMeta.shortCode}</Text>
      </View>

      <View style={styles.textContainer}>
        <View style={styles.titleRow}>
          <Animated.View style={[styles.liveDot, pulseStyle]} />
          <Text style={styles.title} numberOfLines={1}>
            {report.title}
          </Text>
        </View>
        <Text style={styles.meta}>
          {formatCategoryLabel(report.category)} · {severityMeta.label}
        </Text>
      </View>

      <View style={styles.distanceContainer}>
        <Text style={styles.distanceValue}>{formatDistance(distanceMeters)}</Text>
        <Text style={styles.distanceLabel}>away</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    maxWidth: 520,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 6,
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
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
    marginRight: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#0F766E',
  },
  title: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
  },
  meta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  distanceContainer: {
    alignItems: 'flex-end',
  },
  distanceValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F766E',
  },
  distanceLabel: {
    fontSize: 11,
    color: '#94A3B8',
  },
});
