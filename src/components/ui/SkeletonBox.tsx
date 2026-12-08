import React, { useEffect } from 'react';
import { StyleSheet, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  useReducedMotion,
} from 'react-native-reanimated';

interface SkeletonBoxProps {
  width?: DimensionValue;
  height: DimensionValue;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * UI-thread pulsing skeleton placeholder powered by react-native-reanimated.
 */
function SkeletonBoxInner({
  width = '100%',
  height,
  borderRadius = 10,
  style,
}: SkeletonBoxProps) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(reduceMotion ? 0.65 : 0.45);

  useEffect(() => {
    if (reduceMotion) return;

    opacity.set(
      withRepeat(
        withSequence(
          withTiming(0.95, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      ),
    );

    return () => {
      cancelAnimation(opacity);
    };
  }, [opacity, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.box,
        { width, height, borderRadius },
        animatedStyle,
        style,
      ]}
    />
  );
}

export const SkeletonBox = React.memo(SkeletonBoxInner);

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#E2E8F0',
  },
});
