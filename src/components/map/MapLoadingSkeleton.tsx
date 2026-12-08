import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SkeletonBox } from '../ui/SkeletonBox';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * Responsive Reanimated skeleton loader displayed while the map canvas
 * and initial GPS/report state are preparing.
 */
function MapLoadingSkeletonInner() {
  const { isLandscape, isTablet } = useResponsiveLayout();

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Memuat peta dan laporan sekitar"
      style={[styles.container, isLandscape && styles.containerLandscape]}
    >
      <View
        style={[
          styles.panelSkeleton,
          isLandscape && styles.panelSkeletonLandscape,
          isLandscape && { width: isTablet ? 360 : 300 },
        ]}
      >
        <SkeletonBox height={42} borderRadius={12} />
        <View style={styles.chipRow}>
          <SkeletonBox width={62} height={28} borderRadius={14} />
          <SkeletonBox width={74} height={28} borderRadius={14} />
          <SkeletonBox width={96} height={28} borderRadius={14} />
          <SkeletonBox width={82} height={28} borderRadius={14} />
        </View>
        <SkeletonBox width={180} height={14} borderRadius={6} />
      </View>

      <View style={styles.mapSkeleton}>
        <View style={styles.centerBadge}>
          <SkeletonBox width={52} height={52} borderRadius={26} />
          <Text style={styles.label}>Memuat peta & lokasi…</Text>
          <Text style={styles.sublabel}>Menyiapkan data laporan SDG 11</Text>
        </View>

        <View style={styles.hudSkeleton}>
          <SkeletonBox width={42} height={42} borderRadius={12} />
          <View style={styles.hudTextCol}>
            <SkeletonBox width="75%" height={14} borderRadius={6} />
            <SkeletonBox width="45%" height={12} borderRadius={6} style={styles.hudMetaGap} />
          </View>
          <SkeletonBox width={52} height={28} borderRadius={8} />
        </View>
      </View>
    </View>
  );
}

export const MapLoadingSkeleton = React.memo(MapLoadingSkeletonInner);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  containerLandscape: {
    flexDirection: 'row',
  },
  panelSkeleton: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  panelSkeletonLandscape: {
    borderBottomWidth: 0,
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mapSkeleton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    padding: 16,
  },
  centerBadge: {
    alignItems: 'center',
    marginBottom: 48,
  },
  label: {
    marginTop: 14,
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  sublabel: {
    marginTop: 4,
    fontSize: 12,
    color: '#64748B',
  },
  hudSkeleton: {
    position: 'absolute',
    bottom: 20,
    left: 16,
    right: 16,
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  hudTextCol: {
    flex: 1,
  },
  hudMetaGap: {
    marginTop: 6,
  },
});
