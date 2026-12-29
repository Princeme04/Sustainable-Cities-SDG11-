import React, { useEffect, useState } from 'react';
import { BackHandler, Image, Keyboard, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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
import AdminDashboardScreen from './src/screens/AdminDashboardScreen';
import { AnimatedPressable } from './src/components/ui/AnimatedPressable';
import { useResponsiveLayout } from './src/hooks/useResponsiveLayout';
import { useCivicStore } from './src/store/useCivicStore';
import { startBackgroundSyncWorker } from './src/services/offlineSyncEngine';
import { getStoredProfilePhotoUri } from './src/services/profilePhoto';
import { registerPushNotifications } from './src/services/pushNotifications';
import { checkIsAdmin } from './src/services/adminApi';
import { getSupabaseAccount, signOutFromSupabase } from './src/services/supabaseAuth';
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
  const [screen, setScreen] = useState<'map' | 'profile' | 'admin'>('map');
  const [hasOpenedProfile, setHasOpenedProfile] = useState(false);
  const [hasOpenedAdmin, setHasOpenedAdmin] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profilePhotoUri = useCivicStore((s) => s.profilePhotoUri);
  const setProfilePhotoUri = useCivicStore((s) => s.setProfilePhotoUri);
  const supabaseAccount = useCivicStore((s) => s.supabaseAccount);
  const setSupabaseAccount = useCivicStore((s) => s.setSupabaseAccount);
  const isAdmin = useCivicStore((s) => s.isAdmin);
  const setIsAdmin = useCivicStore((s) => s.setIsAdmin);
  const insets = useSafeAreaInsets();
  const { isLandscape, horizontalPadding } = useResponsiveLayout();
  const reduceMotion = useReducedMotion();
  const profileProgress = useSharedValue(0);
  const adminProgress = useSharedValue(0);
  const hydrateIdentityFromVault = useCivicStore((s) => s.hydrateIdentityFromVault);
  const hydrateOfflineReports = useCivicStore((s) => s.hydrateOfflineReports);

  const isProfileOpen = screen === 'profile';
  const isAdminOpen = screen === 'admin';
  const isOverlayOpen = isProfileOpen || isAdminOpen;

  useEffect(() => {
    Keyboard.dismiss();
  }, [isProfileOpen, isAdminOpen]);

  useEffect(() => {
    if (!isOverlayOpen) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('map');
      return true;
    });
    return () => subscription.remove();
  }, [isOverlayOpen]);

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

  useEffect(() => {
    const target = isAdminOpen ? 1 : 0;
    if (reduceMotion) {
      cancelAnimation(adminProgress);
      adminProgress.set(target);
      return;
    }
    adminProgress.set(withTiming(target, PROFILE_TRANSITION));
    return () => {
      cancelAnimation(adminProgress);
    };
  }, [adminProgress, isAdminOpen, reduceMotion]);

  const profileOverlayStyle = useAnimatedStyle(() => ({
    opacity: profileProgress.value,
    transform: [{ translateY: (1 - profileProgress.value) * 12 }],
  }));

  const adminOverlayStyle = useAnimatedStyle(() => ({
    opacity: adminProgress.value,
    transform: [{ translateY: (1 - adminProgress.value) * 12 }],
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
        if (mounted) setSupabaseAccount(account);
        const uri = account ? await getStoredProfilePhotoUri(account.id) : null;
        if (mounted) setProfilePhotoUri(uri);
        if (account) {
          void registerPushNotifications().catch(() => undefined);
          const adminFlag = await checkIsAdmin();
          if (mounted) setIsAdmin(adminFlag);
        } else if (mounted) {
          setIsAdmin(false);
        }
      } catch {
        if (mounted) {
          setSupabaseAccount(null);
          setProfilePhotoUri(null);
          setIsAdmin(false);
        }
      }
    })();
    return () => { mounted = false; };
  }, [setIsAdmin, setProfilePhotoUri, setSupabaseAccount]);

  const openProfile = () => {
    setProfileMenuOpen(false);
    setHasOpenedProfile(true);
    setScreen('profile');
  };

  const openAdmin = () => {
    setProfileMenuOpen(false);
    setHasOpenedAdmin(true);
    setScreen('admin');
  };

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    try {
      await signOutFromSupabase();
    } catch {
      // Clear local session state even if network sign-out fails.
    }
    setSupabaseAccount(null);
    setProfilePhotoUri(null);
    setIsAdmin(false);
    setScreen('map');
  };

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
          accessibilityLabel={supabaseAccount ? 'Menu akun' : 'Buka profil'}
          accessibilityState={{ selected: screen === 'profile' || profileMenuOpen }}
          onPress={() => {
            void Haptics.selectionAsync();
            if (supabaseAccount) {
              setProfileMenuOpen((open) => !open);
            } else {
              openProfile();
            }
          }}
          style={[
            styles.avatarButton,
            (screen === 'profile' || screen === 'admin' || profileMenuOpen) && styles.avatarButtonActive,
          ]}
        >
          {profilePhotoUri ? (
            <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarFallback}>👤</Text>
          )}
        </AnimatedPressable>
      </View>

      <Modal
        visible={profileMenuOpen && Boolean(supabaseAccount)}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileMenuOpen(false)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup menu akun"
          style={styles.menuBackdrop}
          onPress={() => setProfileMenuOpen(false)}
        >
          <View
            style={[
              styles.accountMenu,
              {
                top: Math.max(insets.top, 8) + 48,
                right: Math.max(insets.right, horizontalPadding),
              },
            ]}
          >
            {isAdmin ? (
              <>
                <AnimatedPressable
                  accessibilityRole="menuitem"
                  onPress={openAdmin}
                  style={styles.menuItem}
                >
                  <Text style={styles.menuItemAdminText}>Panel Admin</Text>
                </AnimatedPressable>
                <View style={styles.menuDivider} />
              </>
            ) : null}
            <AnimatedPressable
              accessibilityRole="menuitem"
              onPress={openProfile}
              style={styles.menuItem}
            >
              <Text style={styles.menuItemText}>My Profil</Text>
            </AnimatedPressable>
            <View style={styles.menuDivider} />
            <AnimatedPressable
              accessibilityRole="menuitem"
              onPress={() => void handleLogout()}
              style={styles.menuItem}
            >
              <Text style={styles.menuItemDangerText}>Keluar</Text>
            </AnimatedPressable>
          </View>
        </Pressable>
      </Modal>

      <View style={styles.screenWrap}>
        <View
          pointerEvents={isOverlayOpen ? 'none' : 'auto'}
          accessibilityElementsHidden={isOverlayOpen}
          importantForAccessibility={isOverlayOpen ? 'no-hide-descendants' : 'auto'}
          style={styles.screenLayer}
        >
          <MapDashboardScreen onOpenProfile={openProfile} />
        </View>

        {hasOpenedProfile && (
          <Animated.View
            pointerEvents={isProfileOpen ? 'auto' : 'none'}
            accessibilityElementsHidden={!isProfileOpen}
            importantForAccessibility={isProfileOpen ? 'auto' : 'no-hide-descendants'}
            style={[styles.profileOverlay, profileOverlayStyle]}
          >
            <ProfileScreen onBack={() => setScreen('map')} />
          </Animated.View>
        )}

        {hasOpenedAdmin && isAdmin && (
          <Animated.View
            pointerEvents={isAdminOpen ? 'auto' : 'none'}
            accessibilityElementsHidden={!isAdminOpen}
            importantForAccessibility={isAdminOpen ? 'auto' : 'no-hide-descendants'}
            style={[styles.profileOverlay, adminOverlayStyle]}
          >
            <AdminDashboardScreen onBack={() => setScreen('map')} />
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
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.14)',
  },
  accountMenu: {
    position: 'absolute',
    minWidth: 164,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 14,
    overflow: 'hidden',
  },
  menuItem: {
    minHeight: 46,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  menuItemText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
  menuItemAdminText: {
    color: '#0F766E',
    fontSize: 14,
    fontWeight: '800',
  },
  menuItemDangerText: {
    color: '#BE123C',
    fontSize: 14,
    fontWeight: '700',
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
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
