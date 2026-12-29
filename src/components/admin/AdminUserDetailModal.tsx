import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { SEVERITY_META } from '../../utils/categoryGrouping';
import {
  formatAuditActionLabel,
  isUserBanned,
  validateAdminUserEdit,
} from '../../utils/adminHelpers';
import {
  deleteAdminUser,
  fetchAdminUserDetail,
  setAdminUserBan,
  setAdminUserRole,
  updateAdminUserProfile,
  type AdminUserDetail,
} from '../../services/adminApi';

type HistoryTab = 'reports' | 'reactions' | 'audit';

interface AdminUserDetailModalProps {
  userId: string | null;
  currentAdminId: string | null;
  onClose: () => void;
  onChanged: () => void;
}

export function AdminUserDetailModal({
  userId,
  currentAdminId,
  onClose,
  onChanged,
}: AdminUserDetailModalProps) {
  if (!userId) return null;
  return (
    <AdminUserDetailContent
      key={userId}
      userId={userId}
      currentAdminId={currentAdminId}
      onClose={onClose}
      onChanged={onChanged}
    />
  );
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function AdminUserDetailContent({
  userId,
  currentAdminId,
  onClose,
  onChanged,
}: {
  userId: string;
  currentAdminId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, isLandscape } = useResponsiveLayout();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [historyTab, setHistoryTab] = useState<HistoryTab>('reports');
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [editing, setEditing] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchAdminUserDetail(userId);
      setDetail(next);
      setNameInput(next.user.displayName ?? '');
      setPhoneInput(next.user.phoneNumber ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal memuat detail pengguna.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void fetchAdminUserDetail(userId)
      .then((next) => {
        if (!active) return;
        setDetail(next);
        setNameInput(next.user.displayName ?? '');
        setPhoneInput(next.user.phoneNumber ?? '');
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Gagal memuat detail pengguna.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [userId]);

  const user = detail?.user ?? null;
  const isSelf = user?.id === currentAdminId;
  const banned = isUserBanned(user?.bannedUntil);

  const handleSaveProfile = async () => {
    const validationError = validateAdminUserEdit({
      displayName: nameInput,
      phoneNumber: phoneInput,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await updateAdminUserProfile(userId, nameInput.trim(), phoneInput.trim());
      setEditing(false);
      await loadDetail();
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal memperbarui pengguna.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdmin = () => {
    if (!user || isSelf) return;
    const nextRole = !user.isAdmin;
    Alert.alert(
      nextRole ? 'Jadikan Admin?' : 'Cabut Akses Admin?',
      nextRole
        ? `${user.email} akan bisa mengakses seluruh Panel Admin.`
        : `Akses Panel Admin untuk ${user.email} akan dicabut.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: nextRole ? 'Jadikan Admin' : 'Cabut',
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError('');
              try {
                await setAdminUserRole(user.id, nextRole);
                await loadDetail();
                onChanged();
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : 'Gagal mengubah role.');
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleToggleBan = () => {
    if (!user || isSelf) return;
    const nextBan = !banned;
    Alert.alert(
      nextBan ? 'Ban Akun?' : 'Aktifkan Akun?',
      nextBan
        ? `${user.email} tidak bisa login sampai ban dicabut.`
        : `Ban untuk ${user.email} akan dicabut.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: nextBan ? 'Ban Akun' : 'Aktifkan',
          style: nextBan ? 'destructive' : 'default',
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError('');
              try {
                await setAdminUserBan(user.id, nextBan);
                await loadDetail();
                onChanged();
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : 'Gagal mengubah status ban.');
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleDeleteUser = () => {
    if (!user || isSelf) return;
    Alert.alert(
      'Hapus Pengguna Permanen?',
      `Akun ${user.email} dan datanya akan dihapus permanen.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError('');
              try {
                await deleteAdminUser(user.id);
                onChanged();
                onClose();
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : 'Gagal menghapus pengguna.');
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              maxWidth: Math.min(contentMaxWidth, 620),
              maxHeight: isLandscape ? '92%' : '90%',
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Detail Pengguna</Text>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={onClose}
              style={styles.closeBtn}
            >
              <Text style={styles.closeBtnText}>Tutup</Text>
            </AnimatedPressable>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color="#0F766E" />
            </View>
          ) : !detail || !user ? (
            <View style={styles.centerBox}>
              <Text style={styles.error}>{error || 'Data pengguna tidak ditemukan.'}</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
              <View style={styles.userCard}>
                <View style={styles.nameRow}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {user.displayName || 'Tanpa Nama'}
                  </Text>
                  <View style={styles.badgeRow}>
                    {user.isAdmin ? (
                      <View style={styles.adminBadge}>
                        <Text style={styles.adminBadgeText}>ADMIN</Text>
                      </View>
                    ) : null}
                    {banned ? (
                      <View style={styles.banBadge}>
                        <Text style={styles.banBadgeText}>BANNED</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <Text style={styles.userEmail}>{user.email}</Text>
                <Text style={styles.userMeta}>Telp: {user.phoneNumber || '—'}</Text>
                <Text style={styles.userMeta}>Daftar: {formatDateTime(user.createdAt)}</Text>
                <Text style={styles.userMeta}>Login terakhir: {formatDateTime(user.lastSignInAt)}</Text>

                <View style={styles.miniStatsRow}>
                  <View style={styles.miniStat}>
                    <Text style={styles.miniStatValue}>{user.reportsCount}</Text>
                    <Text style={styles.miniStatLabel}>Laporan</Text>
                  </View>
                  <View style={styles.miniStat}>
                    <Text style={styles.miniStatValue}>{user.likesReceived}</Text>
                    <Text style={styles.miniStatLabel}>Like Masuk</Text>
                  </View>
                  <View style={styles.miniStat}>
                    <Text style={styles.miniStatValue}>{user.reactionsGiven}</Text>
                    <Text style={styles.miniStatLabel}>Reaksi</Text>
                  </View>
                </View>

                {editing ? (
                  <View style={styles.editForm}>
                    <TextInput
                      value={nameInput}
                      onChangeText={setNameInput}
                      placeholder="Nama lengkap"
                      placeholderTextColor="#94A3B8"
                      style={styles.input}
                    />
                    <TextInput
                      value={phoneInput}
                      onChangeText={setPhoneInput}
                      placeholder="No. Telepon"
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                      style={styles.input}
                    />
                    <View style={styles.actionRow}>
                      <AnimatedPressable
                        onPress={() => setEditing(false)}
                        style={styles.neutralBtn}
                      >
                        <Text style={styles.neutralBtnText}>Batal</Text>
                      </AnimatedPressable>
                      <AnimatedPressable
                        disabled={busy}
                        onPress={() => void handleSaveProfile()}
                        style={[styles.primaryBtn, busy && styles.disabled]}
                      >
                        <Text style={styles.primaryBtnText}>Simpan</Text>
                      </AnimatedPressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.actionGrid}>
                    <AnimatedPressable
                      disabled={busy}
                      onPress={() => setEditing(true)}
                      style={styles.neutralBtn}
                    >
                      <Text style={styles.neutralBtnText}>Edit Identitas</Text>
                    </AnimatedPressable>
                    {!isSelf ? (
                      <>
                        <AnimatedPressable
                          disabled={busy}
                          onPress={handleToggleAdmin}
                          style={styles.tealOutlineBtn}
                        >
                          <Text style={styles.tealOutlineText}>
                            {user.isAdmin ? 'Cabut Admin' : 'Jadikan Admin'}
                          </Text>
                        </AnimatedPressable>
                        <AnimatedPressable
                          disabled={busy}
                          onPress={handleToggleBan}
                          style={styles.warnBtn}
                        >
                          <Text style={styles.warnBtnText}>
                            {banned ? 'Aktifkan Akun' : 'Ban Akun'}
                          </Text>
                        </AnimatedPressable>
                        <AnimatedPressable
                          disabled={busy}
                          onPress={handleDeleteUser}
                          style={styles.dangerBtn}
                        >
                          <Text style={styles.dangerBtnText}>Hapus User</Text>
                        </AnimatedPressable>
                      </>
                    ) : (
                      <Text style={styles.selfHint}>Akun sendiri tidak dapat di-ban atau dihapus.</Text>
                    )}
                  </View>
                )}

                {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
              </View>

              <View style={styles.tabRow}>
                {(
                  [
                    ['reports', `Laporan (${detail.reports.length})`],
                    ['reactions', `Reaksi (${detail.reactions.length})`],
                    ['audit', `Audit (${detail.auditLogs.length})`],
                  ] as const
                ).map(([key, label]) => {
                  const active = historyTab === key;
                  return (
                    <AnimatedPressable
                      key={key}
                      onPress={() => setHistoryTab(key)}
                      style={[styles.tabBtn, active && styles.tabBtnActive]}
                    >
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                    </AnimatedPressable>
                  );
                })}
              </View>

              {historyTab === 'reports' ? (
                detail.reports.length === 0 ? (
                  <Text style={styles.emptyText}>Belum ada laporan.</Text>
                ) : (
                  detail.reports.map((item) => (
                    <View key={item.id} style={styles.historyItem}>
                      <View style={styles.historyHeader}>
                        <Text style={styles.historyTitle} numberOfLines={1}>{item.title}</Text>
                        <View
                          style={[
                            styles.sevDot,
                            { backgroundColor: SEVERITY_META[item.severity].color },
                          ]}
                        />
                      </View>
                      <Text style={styles.historyMeta}>
                        {item.category} · {item.isAnonymous ? 'Anonim' : 'Terbuka'} · {formatDateTime(item.reportedAt)}
                      </Text>
                    </View>
                  ))
                )
              ) : null}

              {historyTab === 'reactions' ? (
                detail.reactions.length === 0 ? (
                  <Text style={styles.emptyText}>Belum ada riwayat reaksi.</Text>
                ) : (
                  detail.reactions.map((item, idx) => (
                    <View key={`${item.reportId}-${idx}`} style={styles.historyItem}>
                      <Text style={styles.historyTitle} numberOfLines={1}>
                        {item.reaction === 'like' ? '👍 ' : '👎 '}
                        {item.reportTitle || item.reportId}
                      </Text>
                      <Text style={styles.historyMeta}>{formatDateTime(item.createdAt)}</Text>
                    </View>
                  ))
                )
              ) : null}

              {historyTab === 'audit' ? (
                detail.auditLogs.length === 0 ? (
                  <Text style={styles.emptyText}>Belum ada log audit.</Text>
                ) : (
                  detail.auditLogs.map((item) => (
                    <View key={item.id} style={styles.historyItem}>
                      <Text style={styles.historyTitle}>{formatAuditActionLabel(item.action)}</Text>
                      <Text style={styles.historyMeta}>
                        {item.actorEmail || 'Sistem'} · {formatDateTime(item.createdAt)}
                      </Text>
                    </View>
                  ))
                )
              ) : null}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  closeBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
  },
  closeBtnText: { color: '#334155', fontSize: 12, fontWeight: '700' },
  centerBox: { paddingVertical: 40, alignItems: 'center' },
  scrollBody: { gap: 10, paddingBottom: 20 },
  userCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  userName: { flex: 1, color: '#0F172A', fontSize: 18, fontWeight: '800' },
  badgeRow: { flexDirection: 'row', gap: 6 },
  adminBadge: { backgroundColor: '#CCFBF1', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  adminBadgeText: { color: '#0F766E', fontSize: 10, fontWeight: '800' },
  banBadge: { backgroundColor: '#FEE2E2', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  banBadgeText: { color: '#B91C1C', fontSize: 10, fontWeight: '800' },
  userEmail: { color: '#0F766E', fontSize: 13, fontWeight: '600' },
  userMeta: { color: '#64748B', fontSize: 12 },
  miniStatsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  miniStat: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  miniStatValue: { color: '#0F172A', fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  miniStatLabel: { color: '#64748B', fontSize: 11, fontWeight: '600', marginTop: 2 },
  editForm: { gap: 8, marginTop: 12 },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    color: '#0F172A',
    fontSize: 14,
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  neutralBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  neutralBtnText: { color: '#334155', fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  tealOutlineBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#0F766E',
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tealOutlineText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  warnBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  warnBtnText: { color: '#92400E', fontSize: 12, fontWeight: '700' },
  dangerBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: { color: '#B91C1C', fontSize: 12, fontWeight: '700' },
  selfHint: { color: '#64748B', fontSize: 11, fontStyle: 'italic', alignSelf: 'center' },
  tabRow: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 12, padding: 4, gap: 4 },
  tabBtn: { flex: 1, minHeight: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tabBtnActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#475569', fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: '#0F766E' },
  historyItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 3,
  },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  historyTitle: { flex: 1, color: '#0F172A', fontSize: 13, fontWeight: '700' },
  sevDot: { width: 10, height: 10, borderRadius: 5 },
  historyMeta: { color: '#64748B', fontSize: 11 },
  emptyText: { color: '#64748B', fontSize: 13, textAlign: 'center', paddingVertical: 18 },
  error: { color: '#B91C1C', fontSize: 12, marginTop: 6 },
  disabled: { opacity: 0.6 },
});
