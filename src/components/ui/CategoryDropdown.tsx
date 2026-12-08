import React, { useCallback, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from './AnimatedPressable';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import type { CategoryGroup } from '../../utils/categoryGrouping';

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
  allowCustomInput?: boolean;
  placeholder?: string;
  onSelect: (selection: CategorySelection) => void;
}

/**
 * Dynamic dropdown list displaying related category groups derived from live reports.
 */
function CategoryDropdownInner({
  groups,
  selectedKey,
  selectedLabel,
  includeAllOption = false,
  allCount = 0,
  allowCustomInput = false,
  placeholder = 'Pilih kategori hambatan',
  onSelect,
}: CategoryDropdownProps) {
  const [open, setOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const insets = useSafeAreaInsets();
  const { contentMaxWidth } = useResponsiveLayout();

  const activeGroup = groups.find((g) => g.key === selectedKey);
  const triggerText =
    selectedKey === 'ALL'
      ? `Semua Hambatan (${allCount})`
      : selectedLabel ?? activeGroup?.label ?? placeholder;

  const handleOpen = useCallback(() => setOpen(true), []);
  const handleClose = useCallback(() => setOpen(false), []);

  const handleChoose = useCallback(
    (selection: CategorySelection) => {
      setOpen(false);
      onSelect(selection);
    },
    [onSelect],
  );

  const handleApplyCustom = useCallback(() => {
    const trimmed = customText.trim();
    if (!trimmed) return;
    setCustomText('');
    setOpen(false);
    onSelect({
      key: trimmed.toLowerCase(),
      label: trimmed,
      rawCategories: [trimmed],
    });
  }, [customText, onSelect]);

  return (
    <>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="Buka daftar kategori hambatan"
        onPress={handleOpen}
        style={styles.trigger}
      >
        <Text style={styles.triggerText} numberOfLines={1}>
          {triggerText}
        </Text>
        <Text style={styles.chevron}>▾</Text>
      </AnimatedPressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={handleClose}
      >
        <Pressable style={styles.backdrop} onPress={handleClose}>
          <Animated.View
            entering={FadeIn.duration(160)}
            style={[
              styles.menuCard,
              {
                maxWidth: Math.min(contentMaxWidth, 460),
                marginBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <Pressable onPress={(e) => e.stopPropagation()}>
              <View style={styles.menuHeader}>
                <Text style={styles.menuTitle}>Kelompok Hambatan</Text>
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={handleClose}
                  style={styles.closeBtn}
                >
                  <Text style={styles.closeText}>Tutup</Text>
                </AnimatedPressable>
              </View>

              <ScrollView
                style={styles.optionsScroll}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {includeAllOption && (
                  <AnimatedPressable
                    accessibilityRole="button"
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
                    </View>
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>{allCount}</Text>
                    </View>
                  </AnimatedPressable>
                )}

                {groups.map((group) => {
                  const isActive = selectedKey === group.key;
                  const subItems =
                    group.rawCategories.length > 1
                      ? group.rawCategories.join(' · ')
                      : null;

                  return (
                    <AnimatedPressable
                      key={group.key}
                      accessibilityRole="button"
                      onPress={() =>
                        handleChoose({
                          key: group.key,
                          label: group.rawCategories[0],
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
                        {subItems && (
                          <Text style={styles.optionSub} numberOfLines={2}>
                            Termasuk: {subItems}
                          </Text>
                        )}
                      </View>
                      <View style={styles.countBadge}>
                        <Text style={styles.countBadgeText}>{group.count}</Text>
                      </View>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              {allowCustomInput && (
                <View style={styles.customBox}>
                  <Text style={styles.customLabel}>Atau tulis kategori baru:</Text>
                  <View style={styles.customRow}>
                    <TextInput
                      value={customText}
                      onChangeText={setCustomText}
                      placeholder="Contoh: Penerangan Jalan"
                      placeholderTextColor="#94A3B8"
                      style={styles.customInput}
                      returnKeyType="done"
                      onSubmitEditing={handleApplyCustom}
                    />
                    <AnimatedPressable
                      accessibilityRole="button"
                      onPress={handleApplyCustom}
                      style={styles.customBtn}
                    >
                      <Text style={styles.customBtnText}>Pakai</Text>
                    </AnimatedPressable>
                  </View>
                </View>
              )}
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>
    </>
  );
}

export const CategoryDropdown = React.memo(CategoryDropdownInner);

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 40,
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
  chevron: {
    fontSize: 13,
    color: '#475569',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  menuCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    maxHeight: '75%',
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
    marginBottom: 10,
  },
  menuTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  optionsScroll: {
    maxHeight: 280,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 6,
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
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  customBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  customLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 6,
  },
  customRow: {
    flexDirection: 'row',
    gap: 8,
  },
  customInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  customBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
