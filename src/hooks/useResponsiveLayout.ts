import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export interface ResponsiveLayout {
  width: number;
  height: number;
  isLandscape: boolean;
  isTablet: boolean;
  isCompactHeight: boolean;
  horizontalPadding: number;
  contentMaxWidth: number;
}

const TABLET_MIN_WIDTH = 768;
const COMPACT_MAX_HEIGHT = 480;
const MAX_READABLE_WIDTH = 960;

/**
 * Computes responsive Flexbox layout breakpoints from live window dimensions,
 * updating automatically on screen rotation or split-screen resize.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();

  return useMemo(() => {
    const isLandscape = width > height;
    const isTablet = Math.min(width, height) >= TABLET_MIN_WIDTH;
    const isCompactHeight = height < COMPACT_MAX_HEIGHT;
    const horizontalPadding = isTablet ? 28 : isLandscape ? 20 : 16;
    const contentMaxWidth = isTablet ? MAX_READABLE_WIDTH : width;

    return {
      width,
      height,
      isLandscape,
      isTablet,
      isCompactHeight,
      horizontalPadding,
      contentMaxWidth,
    };
  }, [width, height]);
}
