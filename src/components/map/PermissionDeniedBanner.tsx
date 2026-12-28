import React from 'react';
import { Text, StyleSheet } from 'react-native';
import Animated, { Easing, FadeInUp, ReduceMotion } from 'react-native-reanimated';

interface PermissionDeniedBannerProps {
  status: 'denied' | 'restricted';
}

/**
 * Non-blocking banner displayed when location permission is denied
 * or restricted. The map still renders with fallback coordinates.
 */
export function PermissionDeniedBanner({ status }: PermissionDeniedBannerProps) {
  const message =
    status === 'denied'
      ? 'Izin lokasi ditolak. Menampilkan area default.'
      : 'Layanan lokasi dibatasi pada perangkat ini.';

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      entering={FadeInUp.duration(260).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
      style={styles.banner}
    >
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F59E0B',
  },
  text: {
    fontSize: 13,
    fontWeight: '500',
    color: '#92400E',
    textAlign: 'center',
  },
});
