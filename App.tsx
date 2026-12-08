import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Animated, { FadeIn } from 'react-native-reanimated';
import MapDashboardScreen from './src/screens/MapDashboardScreen';
import PrivacyToolsScreen from './src/screens/PrivacyToolsScreen';
import { AnimatedPressable } from './src/components/ui/AnimatedPressable';
import { useResponsiveLayout } from './src/hooks/useResponsiveLayout';
import { useCivicStore } from './src/store/useCivicStore';
import { startBackgroundSyncWorker } from './src/services/offlineSyncEngine';

function AppShell() {
  const [screen, setScreen] = useState<'map' | 'privacy'>('map');
  const insets = useSafeAreaInsets();
  const { isLandscape, horizontalPadding } = useResponsiveLayout();
  const hydrateIdentityFromVault = useCivicStore((s) => s.hydrateIdentityFromVault);
  const hydrateOfflineReports = useCivicStore((s) => s.hydrateOfflineReports);

  useEffect(() => {
    void hydrateIdentityFromVault();
    void hydrateOfflineReports();

    return startBackgroundSyncWorker({
      getPendingQueue: () => useCivicStore.getState().pendingSyncQueue,
      isOfflineMode: () => useCivicStore.getState().isOfflineMode,
      getConnectionStatus: () => useCivicStore.getState().reportsConnection,
      onReportSynced: (reportId) => useCivicStore.getState().markReportSynced(reportId),
      onReportFailed: (reportId) => useCivicStore.getState().markReportSyncFailed(reportId),
    });
  }, [hydrateIdentityFromVault, hydrateOfflineReports]);

  const handleSelectMap = useCallback(() => setScreen('map'), []);
  const handleSelectPrivacy = useCallback(() => setScreen('privacy'), []);

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.tabs,
          {
            paddingTop: Math.max(insets.top, 8),
            paddingBottom: isLandscape ? 6 : 8,
            paddingLeft: Math.max(insets.left, horizontalPadding),
            paddingRight: Math.max(insets.right, horizontalPadding),
          },
        ]}
      >
        <AnimatedPressable
          accessibilityRole="tab"
          accessibilityState={{ selected: screen === 'map' }}
          onPress={handleSelectMap}
          style={[styles.tab, screen === 'map' && styles.activeTab]}
        >
          <Text style={[styles.tabText, screen === 'map' && styles.activeText]}>
            Peta
          </Text>
        </AnimatedPressable>
        <AnimatedPressable
          accessibilityRole="tab"
          accessibilityState={{ selected: screen === 'privacy' }}
          onPress={handleSelectPrivacy}
          style={[styles.tab, screen === 'privacy' && styles.activeTab]}
        >
          <Text style={[styles.tabText, screen === 'privacy' && styles.activeText]}>
            Offline & Privasi
          </Text>
        </AnimatedPressable>
      </View>

      <Animated.View key={screen} entering={FadeIn.duration(180)} style={styles.screenWrap}>
        {screen === 'map' ? <MapDashboardScreen /> : <PrivacyToolsScreen />}
      </Animated.View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  activeTab: {
    backgroundColor: '#CCFBF1',
  },
  tabText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '600',
  },
  activeText: {
    color: '#0F766E',
  },
  screenWrap: {
    flex: 1,
  },
});
