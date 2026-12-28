import React, { useEffect, useState } from 'react';
import { BackHandler, Image, Keyboard, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import MapDashboardScreen from './src/screens/MapDashboardScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import { AnimatedPressable } from './src/components/ui/AnimatedPressable';
import { useResponsiveLayout } from './src/hooks/useResponsiveLayout';
import { useCivicStore } from './src/store/useCivicStore';
import { startBackgroundSyncWorker } from './src/services/offlineSyncEngine';
import { getStoredProfilePhotoUri } from './src/services/profilePhoto';
import { registerPushNotifications } from './src/services/pushNotifications';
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

const PROFILE_TRANSITION = {
  duration: 220,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

function AppShell() {
  const [screen, setScreen] = useState<'map' | 'profile'>('map');
  const [hasOpenedProfile, setHasOpenedProfile] = useState(false);
  const profilePhotoUri = useCivicStore((s) => s.profilePhotoUri);
  const setProfilePhotoUri = useCivicStore((s) => s.setProfilePhotoUri);
  const insets = useSafeAreaInsets();
  const { isLandscape, horizontalPadding } = useResponsiveLayout();
  const reduceMotion = useReducedMotion();
  const profileProgress = useSharedValue(0);
  const hydrateIdentityFromVault = useCivicStore((s) => s.hydrateIdentityFromVault);
  const hydrateOfflineReports = useCivicStore((s) => s.hydrateOfflineReports);

  const isProfileOpen = screen === 'profile';

  useEffect(() => {
    Keyboard.dismiss();
  }, [isProfileOpen]);

  useEffect(() => {
    if (!isProfileOpen) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('map');
      return true;
    });
    return () => subscription.remove();
  }, [isProfileOpen]);

  useEffect(() => {
    const target = isProfileOpen ? 1 : 0;
    if (reduceMotion) {
      cancelAnimation(profileProgress);
      profileProgress.set(target);
      return;
    }
    profileProgress.set(withTiming(target, PROFILE_TRANSITION));
    return () => {
      cancelAnimation(profileProgress);
    };
  }, [isProfileOpen, profileProgress, reduceMotion]);

  const profileOverlayStyle = useAnimatedStyle(() => ({
    opacity: profileProgress.value,
    transform: [{ translateY: (1 - profileProgress.value) * 12 }],
  }));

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
    void (async () => {
      try {
        const permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) {
          await Notifications.requestPermissionsAsync();
        }
      } catch {
        // Notification permission prompt must not block app startup.
      }
      try {
        const account = await getSupabaseAccount();
        const uri = account ? await getStoredProfilePhotoUri(account.id) : null;
        if (mounted) setProfilePhotoUri(uri);
        if (account) {
          void registerPushNotifications().catch(() => undefined);
        }
      } catch {
        if (mounted) setProfilePhotoUri(null);
      }
    })();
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
          accessibilityLabel="Buka peta"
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
          onPress={() => {
            void Haptics.selectionAsync();
            if (screen !== 'profile') setHasOpenedProfile(true);
            setScreen(screen === 'profile' ? 'map' : 'profile');
          }}
          style={[styles.avatarButton, screen === 'profile' && styles.avatarButtonActive]}
        >
          {profilePhotoUri ? (
            <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarFallback}>👤</Text>
          )}
        </AnimatedPressable>
      </View>

      <View style={styles.screenWrap}>
        <View
          pointerEvents={isProfileOpen ? 'none' : 'auto'}
          accessibilityElementsHidden={isProfileOpen}
          importantForAccessibility={isProfileOpen ? 'no-hide-descendants' : 'auto'}
          style={styles.screenLayer}
        >
          <MapDashboardScreen />
        </View>

        {hasOpenedProfile && (
          <Animated.View
            pointerEvents={isProfileOpen ? 'auto' : 'none'}
            accessibilityElementsHidden={!isProfileOpen}
            importantForAccessibility={isProfileOpen ? 'auto' : 'no-hide-descendants'}
            style={[styles.profileOverlay, profileOverlayStyle]}
          >
            <ProfileScreen />
          </Animated.View>
        )}
      </View>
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
    position: 'relative',
  },
  screenLayer: {
    flex: 1,
  },
  profileOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#F1F5F9',
    zIndex: 10,
    elevation: 10,
  },
});
