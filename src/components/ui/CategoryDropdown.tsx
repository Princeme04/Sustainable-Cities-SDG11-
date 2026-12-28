import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from './AnimatedPressable';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import type { CategoryGroup } from '../../utils/categoryGrouping';

const MIN_SCROLL_HEIGHT = 190;
const MAX_SCROLL_HEIGHT = 400;
const VIEWPORT_HEIGHT_RATIO = 0.54;

interface CategorySelection {
  key: string;
  label: string;
  rawCategories: string[];
}

interface CategoryDropdownProps {
  groups: CategoryGroup[];
  selectedKey: string;
  selectedLabel?: string;
  includeAllOption?: boolean;
  allCount?: number;
  showCounts?: boolean;
  menuTitle?: string;
  placeholder?: string;
  onSelect: (selection: CategorySelection) => void;
}

/**
 * Predefined category selector modal with a conflict-free scrollable panel.
 */
export function CategoryDropdown({
  groups,
  selectedKey,
  selectedLabel,
  includeAllOption = false,
  allCount = 0,
  showCounts = true,
  menuTitle = 'Pilih Kategori Hambatan',
  placeholder = 'Pilih kategori hambatan',
  onSelect,
}: CategoryDropdownProps) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const { height, contentMaxWidth } = useResponsiveLayout();

  const activeGroup = groups.find((group) => group.key === selectedKey);
  const triggerText =
    selectedKey === 'ALL'
      ? `Semua Hambatan (${allCount})`
      : selectedLabel ?? activeGroup?.label ?? placeholder;

  const scrollMaxHeight = Math.max(
    MIN_SCROLL_HEIGHT,
    Math.min(Math.round(height * VIEWPORT_HEIGHT_RATIO), MAX_SCROLL_HEIGHT),
  );

  const handleChoose = (selection: CategorySelection) => {
    setOpen(false);
    onSelect(selection);
  };

  return (
    <>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Buka daftar kategori hambatan"
        onPress={() => setOpen(true)}
        style={styles.trigger}
      >
        <Text
          style={[
            styles.triggerText,
            !selectedKey && !selectedLabel && styles.triggerPlaceholder,
          ]}
          numberOfLines={1}
        >
          {triggerText}
        </Text>
        <Text style={styles.chevron}>▾</Text>
      </AnimatedPressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdropRoot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tutup panel pilihan kategori"
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
          />

          <Animated.View
            entering={FadeIn.duration(200).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
            style={[
              styles.menuCard,
              {
                maxWidth: Math.min(contentMaxWidth, 460),
                marginTop: Math.max(insets.top, 16),
                marginBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={styles.menuHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>{menuTitle}</Text>
                <Text style={styles.menuSubtitle}>
                  Geser daftar untuk melihat semua kategori ({groups.length})
                </Text>
              </View>
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => setOpen(false)}
                style={styles.closeBtn}
              >
                <Text style={styles.closeText}>Tutup</Text>
              </AnimatedPressable>
            </View>

            <ScrollView
              style={[styles.optionsScroll, { maxHeight: scrollMaxHeight }]}
              contentContainerStyle={styles.optionsScrollContent}
              nestedScrollEnabled
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
              bounces
            >
              {includeAllOption && (
                <AnimatedPressable
                  scaleTo={0.99}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedKey === 'ALL' }}
                  onPress={() =>
                    handleChoose({
                      key: 'ALL',
                      label: `Semua Hambatan (${allCount})`,
                      rawCategories: [],
                    })
                  }
                  style={[
                    styles.optionRow,
                    selectedKey === 'ALL' && styles.optionRowActive,
                  ]}
                >
                  <View style={styles.optionTextCol}>
                    <Text
                      style={[
                        styles.optionTitle,
                        selectedKey === 'ALL' && styles.optionTitleActive,
                      ]}
                    >
                      Semua Hambatan
                    </Text>
                    <Text style={styles.optionSub}>
                      Tampilkan seluruh kategori laporan di peta
                    </Text>
                  </View>
                  {showCounts && (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>{allCount}</Text>
                    </View>
                  )}
                </AnimatedPressable>
              )}

              {groups.map((group) => {
                const isActive = selectedKey === group.key;

                return (
                  <AnimatedPressable
                    key={group.key}
                    scaleTo={0.99}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    onPress={() =>
                      handleChoose({
                        key: group.key,
                        label: group.label,
                        rawCategories: group.rawCategories,
                      })
                    }
                    style={[styles.optionRow, isActive && styles.optionRowActive]}
                  >
                    <View style={styles.optionTextCol}>
                      <Text
                        style={[
                          styles.optionTitle,
                          isActive && styles.optionTitleActive,
                        ]}
                      >
                        {group.label}
                      </Text>
                      <Text style={styles.optionSub} numberOfLines={2}>
                        {group.description}
                      </Text>
                    </View>
                    {showCounts && (
                      <View
                        style={[
                          styles.countBadge,
                          isActive && styles.countBadgeActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.countBadgeText,
                            isActive && styles.countBadgeTextActive,
                          ]}
                        >
                          {group.count}
                        </Text>
                      </View>
                    )}
                  </AnimatedPressable>
                );
              })}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    gap: 8,
  },
  triggerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  triggerPlaceholder: {
    color: '#94A3B8',
    fontWeight: '500',
  },
  chevron: {
    fontSize: 13,
    color: '#475569',
  },
  backdropRoot: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  menuCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  menuTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  menuSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  optionsScroll: {
    flexGrow: 0,
  },
  optionsScrollContent: {
    paddingRight: 4,
    paddingBottom: 4,
    gap: 7,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  optionRowActive: {
    backgroundColor: '#CCFBF1',
    borderColor: '#5EEAD4',
  },
  optionTextCol: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  optionTitleActive: {
    color: '#0F766E',
  },
  optionSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  countBadge: {
    minWidth: 26,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeActive: {
    backgroundColor: '#99F6E4',
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  countBadgeTextActive: {
    color: '#0F766E',
  },
});
