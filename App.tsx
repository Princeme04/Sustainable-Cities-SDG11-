import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Animated, { FadeIn } from 'react-native-reanimated';
import MapDashboardScreen from './src/screens/MapDashboardScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import { AnimatedPressable } from './src/components/ui/AnimatedPressable';
import { useResponsiveLayout } from './src/hooks/useResponsiveLayout';
import { useCivicStore } from './src/store/useCivicStore';
import { startBackgroundSyncWorker } from './src/services/offlineSyncEngine';
import { getStoredProfilePhotoUri } from './src/services/profilePhoto';
import { getSupabaseAccount } from './src/services/supabaseAuth';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function AppShell() {
  const [screen, setScreen] = useState<'map' | 'profile'>('map');
  const profilePhotoUri = useCivicStore((s) => s.profilePhotoUri);
  const setProfilePhotoUri = useCivicStore((s) => s.setProfilePhotoUri);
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

  useEffect(() => {
    let mounted = true;
    void getSupabaseAccount().then(async (account) => {
      const uri = account ? await getStoredProfilePhotoUri(account.id) : null;
      if (mounted) setProfilePhotoUri(uri);
    }).catch(() => {
      if (mounted) setProfilePhotoUri(null);
    });
    return () => { mounted = false; };
  }, [setProfilePhotoUri]);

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
          onPress={() => { void Haptics.selectionAsync(); setScreen('map'); }}
          style={[styles.tab, screen === 'map' && styles.activeTab]}
        >
          <Text style={[styles.tabText, screen === 'map' && styles.activeText]}>
            🗺️
          </Text>
        </AnimatedPressable>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Buka profil"
          accessibilityState={{ selected: screen === 'profile' }}
          onPress={() => { void Haptics.selectionAsync(); setScreen(screen === 'profile' ? 'map' : 'profile'); }}
          style={[styles.avatarButton, screen === 'profile' && styles.avatarButtonActive]}
        >
          {profilePhotoUri ? (
            <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarFallback}>👤</Text>
          )}
        </AnimatedPressable>
      </View>

      <Animated.View key={screen} entering={FadeIn.duration(180)} style={styles.screenWrap}>
        {screen === 'map' ? <MapDashboardScreen /> : <ProfileScreen />}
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
  avatarButton: {
    marginLeft: 'auto',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    borderWidth: 2,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarButtonActive: {
    borderColor: '#0F766E',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    fontSize: 19,
  },
  screenWrap: {
    flex: 1,
  },
});
