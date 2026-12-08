import React from 'react';
import { Text, StyleSheet } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

interface PermissionDeniedBannerProps {
  status: 'denied' | 'restricted';
}

/**
 * Non-blocking banner displayed when location permission is denied
 * or restricted. The map still renders with fallback coordinates.
 */
function PermissionDeniedBannerInner({ status }: PermissionDeniedBannerProps) {
  const message =
    status === 'denied'
      ? 'Location permission denied. Showing default area.'
      : 'Location services are restricted on this device.';

  return (
    <Animated.View entering={FadeInUp.duration(260)} style={styles.banner}>
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
}

export const PermissionDeniedBanner = React.memo(PermissionDeniedBannerInner);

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
