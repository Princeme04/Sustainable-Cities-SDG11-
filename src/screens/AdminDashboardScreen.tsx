import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { AdminReportFormModal } from '../components/admin/AdminReportFormModal';
import { AdminUserDetailModal } from '../components/admin/AdminUserDetailModal';
import { ReportPhotoModal } from '../components/map/ReportPhotoModal';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { useCivicStore } from '../store/useCivicStore';
import { SEVERITY_META } from '../utils/categoryGrouping';
import { formatAuditActionLabel, isUserBanned } from '../utils/adminHelpers';
import {
  deleteAdminReport,
  fetchAdminAuditLogs,
  fetchAdminOverview,
  fetchAdminReports,
  fetchAdminUsers,
  type AdminAuditLogItem,
  type AdminOverview,
  type AdminReportItem,
  type AdminUserItem,
} from '../services/adminApi';
import type { CivicReport, SeverityLevel } from '../types/civic';

type AdminTab = 'overview' | 'reports' | 'users' | 'audit';
const SEVERITY_FILTERS: ('ALL' | SeverityLevel)[] = ['ALL', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

interface AdminDashboardScreenProps {
  onBack: () => void;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toPhotoModalReport(item: AdminReportItem): CivicReport {
  const coordinates = { latitude: item.latitude, longitude: item.longitude };
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    severity: item.severity,
    coordinates,
    timestamp: new Date(item.reportedAt).getTime(),
    photoUri: item.photoUrl,
    syncStatus: 'SYNCED',
    isAnonymous: item.isAnonymous,
    reporterLabel: item.authorName || item.reporterLabel || undefined,
    watermarkMetadata: { capturedAt: item.reportedAt, gpsAccuracy: null, coordinates },
  };
}

export default function AdminDashboardScreen({ onBack }: AdminDashboardScreenProps) {
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, horizontalPadding } = useResponsiveLayout();
  const supabaseAccount = useCivicStore((state) => state.supabaseAccount);
  const removeReportFromStore = useCivicStore((state) => state.removeReport);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [reportSearch, setReportSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | SeverityLevel>('ALL');
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);

  const [reportFormOpen, setReportFormOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<AdminReportItem | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [photoReport, setPhotoReport] = useState<CivicReport | null>(null);

  const refreshActiveTab = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'overview') {
        setOverview(await fetchAdminOverview());
      } else if (tab === 'reports') {
        setReports(await fetchAdminReports(reportSearch, severityFilter));
      } else if (tab === 'users') {
        setUsers(await fetchAdminUsers(userSearch));
      } else {
        setAuditLogs(await fetchAdminAuditLogs(100));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal memuat data admin.');
    } finally {
      setLoading(false);
    }
  }, [reportSearch, severityFilter, tab, userSearch]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (tab === 'overview') {
          const next = await fetchAdminOverview();
          if (active) { setOverview(next); setError(''); }
        } else if (tab === 'reports') {
          const next = await fetchAdminReports(reportSearch, severityFilter);
          if (active) { setReports(next); setError(''); }
        } else if (tab === 'users') {
          const next = await fetchAdminUsers(userSearch);
          if (active) { setUsers(next); setError(''); }
        } else {
          const next = await fetchAdminAuditLogs(100);
          if (active) { setAuditLogs(next); setError(''); }
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Gagal memuat data admin.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [reportSearch, severityFilter, tab, userSearch]);

  const handleDeleteReport = (item: AdminReportItem) => {
    Alert.alert(
      'Hapus Laporan?',
      `Laporan "${item.title}" akan dihapus permanen.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await deleteAdminReport(item.id);
                removeReportFromStore(item.id);
                await refreshActiveTab();
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : 'Gagal menghapus laporan.');
              }
            })();
          },
        },
      ],
    );
  };

  const totalForBars = Math.max(overview?.totalReports ?? 1, 1);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: 14,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: Math.max(insets.left, insets.right, horizontalPadding),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.inner, { maxWidth: Math.min(contentMaxWidth, 720) }]}>
          <View style={styles.headerRow}>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={onBack}
              style={styles.backBtn}
            >
              <Text style={styles.backBtnText}>← Kembali</Text>
            </AnimatedPressable>
            <Text style={styles.title}>Panel Admin</Text>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={() => void refreshActiveTab()}
              style={styles.refreshBtn}
            >
              <Text style={styles.refreshBtnText}>↻</Text>
            </AnimatedPressable>
          </View>

          <View style={styles.tabBar}>
            {(
              [
                ['overview', 'Ringkasan'],
                ['reports', 'Laporan'],
                ['users', 'Pengguna'],
                ['audit', 'Audit'],
              ] as const
            ).map(([key, label]) => {
              const active = tab === key;
              return (
                <AnimatedPressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(key)}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                </AnimatedPressable>
              );
            })}
          </View>

          {error ? <Text accessibilityLiveRegion="polite" style={styles.errorBanner}>{error}</Text> : null}
          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color="#0F766E" />
            </View>
          ) : null}

          {tab === 'overview' && overview ? (
            <View style={styles.section}>
              <View style={styles.kpiGrid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{overview.totalUsers}</Text>
                  <Text style={styles.kpiLabel}>Total User</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{overview.totalReports}</Text>
                  <Text style={styles.kpiLabel}>Total Laporan</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{overview.totalReactions}</Text>
                  <Text style={styles.kpiLabel}>Total Reaksi</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{overview.totalAdmins}</Text>
                  <Text style={styles.kpiLabel}>Admin Aktif</Text>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Distribusi Keparahan</Text>
                {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as SeverityLevel[]).map((level) => {
                  const count = overview.severityBreakdown[level] ?? 0;
                  const pct = Math.round((count / totalForBars) * 100);
                  return (
                    <View key={level} style={styles.barRow}>
                      <Text style={styles.barLabel}>{SEVERITY_META[level].label}</Text>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            { width: `${pct}%`, backgroundColor: SEVERITY_META[level].color },
                          ]}
                        />
                      </View>
                      <Text style={styles.barValue}>{count}</Text>
                    </View>
                  );
                })}
              </View>

              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => {
                  setEditingReport(null);
                  setReportFormOpen(true);
                }}
                style={styles.primaryCta}
              >
                <Text style={styles.primaryCtaText}>+ Buat Laporan Baru</Text>
              </AnimatedPressable>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Aktivitas Admin Terbaru</Text>
                {overview.recentAudits.length === 0 ? (
                  <Text style={styles.emptyText}>Belum ada aktivitas tercatat.</Text>
                ) : (
                  overview.recentAudits.map((log) => (
                    <View key={log.id} style={styles.auditRow}>
                      <Text style={styles.auditAction}>{formatAuditActionLabel(log.action)}</Text>
                      <Text style={styles.auditMeta}>
                        {log.actorEmail || 'Sistem'} · {formatDate(log.createdAt)}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </View>
          ) : null}

          {tab === 'reports' ? (
            <View style={styles.section}>
              <View style={styles.toolbarRow}>
                <TextInput
                  value={reportSearch}
                  onChangeText={setReportSearch}
                  placeholder="Cari judul, kategori, email…"
                  placeholderTextColor="#94A3B8"
                  style={styles.searchInput}
                />
                <AnimatedPressable
                  accessibilityRole="button"
                  onPress={() => {
                    setEditingReport(null);
                    setReportFormOpen(true);
                  }}
                  style={styles.addBtn}
                >
                  <Text style={styles.addBtnText}>+ Buat</Text>
                </AnimatedPressable>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {SEVERITY_FILTERS.map((level) => {
                  const active = severityFilter === level;
                  return (
                    <AnimatedPressable
                      key={level}
                      onPress={() => setSeverityFilter(level)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {level === 'ALL' ? 'Semua' : SEVERITY_META[level].label}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              {reports.length === 0 && !loading ? (
                <Text style={styles.emptyText}>Tidak ada laporan ditemukan.</Text>
              ) : (
                reports.map((item) => (
                  <View key={item.id} style={styles.itemCard}>
                    <View style={styles.itemTop}>
                      <View style={styles.itemInfo}>
                        <Text style={styles.itemTitle}>{item.title}</Text>
                        <Text style={styles.itemSub}>
                          {item.category} · {SEVERITY_META[item.severity].label}
                        </Text>
                        <Text style={styles.itemAuthor}>
                          Penulis asli: {item.authorName || item.reporterLabel || '—'}
                          {item.authorEmail ? ` (${item.authorEmail})` : ''}
                          {item.isAnonymous ? ' · Anonim di peta' : ''}
                        </Text>
                        <Text style={styles.itemMeta}>
                          👍 {item.likes} · 👎 {item.dislikes} · {formatDate(item.reportedAt)}
                        </Text>
                      </View>
                      {item.photoUrl ? (
                        <AnimatedPressable onPress={() => setPhotoReport(toPhotoModalReport(item))}>
                          <Image source={{ uri: item.photoUrl }} style={styles.thumb} />
                        </AnimatedPressable>
                      ) : null}
                    </View>
                    <View style={styles.itemActions}>
                      <AnimatedPressable
                        onPress={() => {
                          setEditingReport(item);
                          setReportFormOpen(true);
                        }}
                        style={styles.editBtn}
                      >
                        <Text style={styles.editBtnText}>Edit</Text>
                      </AnimatedPressable>
                      <AnimatedPressable
                        onPress={() => handleDeleteReport(item)}
                        style={styles.deleteBtn}
                      >
                        <Text style={styles.deleteBtnText}>Hapus</Text>
                      </AnimatedPressable>
                    </View>
                  </View>
                ))
              )}
            </View>
          ) : null}

          {tab === 'users' ? (
            <View style={styles.section}>
              <TextInput
                value={userSearch}
                onChangeText={setUserSearch}
                placeholder="Cari nama, email, telepon…"
                placeholderTextColor="#94A3B8"
                style={styles.searchInput}
              />

              {users.length === 0 && !loading ? (
                <Text style={styles.emptyText}>Tidak ada pengguna ditemukan.</Text>
              ) : (
                users.map((user) => {
                  const banned = isUserBanned(user.bannedUntil);
                  return (
                    <AnimatedPressable
                      key={user.id}
                      onPress={() => setSelectedUserId(user.id)}
                      style={styles.itemCard}
                    >
                      <View style={styles.userRowHeader}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {user.displayName || user.email.split('@')[0]}
                        </Text>
                        <View style={styles.badgeGroup}>
                          {user.isAdmin ? (
                            <View style={styles.adminPill}>
                              <Text style={styles.adminPillText}>ADMIN</Text>
                            </View>
                          ) : null}
                          {banned ? (
                            <View style={styles.banPill}>
                              <Text style={styles.banPillText}>BANNED</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                      <Text style={styles.itemSub}>{user.email}</Text>
                      <Text style={styles.itemMeta}>
                        Telp: {user.phoneNumber || '—'} · Laporan: {user.reportsCount} · Like: {user.likesReceived}
                      </Text>
                    </AnimatedPressable>
                  );
                })
              )}
            </View>
          ) : null}

          {tab === 'audit' ? (
            <View style={styles.section}>
              {auditLogs.length === 0 && !loading ? (
                <Text style={styles.emptyText}>Belum ada catatan audit.</Text>
              ) : (
                auditLogs.map((log) => (
                  <View key={log.id} style={styles.itemCard}>
                    <Text style={styles.itemTitle}>{formatAuditActionLabel(log.action)}</Text>
                    <Text style={styles.itemSub}>
                      Target: {log.targetType} ({log.targetId || '—'})
                    </Text>
                    <Text style={styles.itemMeta}>
                      Oleh: {log.actorEmail || 'Sistem'} · {formatDate(log.createdAt)}
                    </Text>
                  </View>
                ))
              )}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <AdminReportFormModal
        visible={reportFormOpen}
        report={editingReport}
        onClose={() => setReportFormOpen(false)}
        onSaved={() => void refreshActiveTab()}
      />

      <AdminUserDetailModal
        userId={selectedUserId}
        currentAdminId={supabaseAccount?.id ?? null}
        onClose={() => setSelectedUserId(null)}
        onChanged={() => void refreshActiveTab()}
      />

      <ReportPhotoModal report={photoReport} onClose={() => setPhotoReport(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { flexGrow: 1 },
  inner: { width: '100%', alignSelf: 'center', gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  backBtnText: { color: '#0F766E', fontSize: 13, fontWeight: '700' },
  title: { flex: 1, color: '#0F172A', fontSize: 22, fontWeight: '800' },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnText: { color: '#0F766E', fontSize: 18, fontWeight: '800' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#0F766E' },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    color: '#991B1B',
    borderRadius: 12,
    padding: 12,
    fontSize: 12,
    fontWeight: '600',
  },
  loadingRow: { paddingVertical: 8, alignItems: 'center' },
  section: { gap: 10 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kpiValue: { color: '#0F766E', fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  kpiLabel: { color: '#64748B', fontSize: 12, fontWeight: '700', marginTop: 2 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  cardTitle: { color: '#0F172A', fontSize: 15, fontWeight: '800' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 56, color: '#334155', fontSize: 12, fontWeight: '600' },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  barValue: { width: 28, textAlign: 'right', color: '#0F172A', fontSize: 12, fontWeight: '800' },
  primaryCta: {
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  auditRow: { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 8, gap: 2 },
  auditAction: { color: '#0F172A', fontSize: 13, fontWeight: '700' },
  auditMeta: { color: '#64748B', fontSize: 11 },
  toolbarRow: { flexDirection: 'row', gap: 8 },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    color: '#0F172A',
    fontSize: 13,
  },
  addBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
  },
  filterChipActive: { backgroundColor: '#CCFBF1', borderColor: '#0F766E' },
  filterChipText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  filterChipTextActive: { color: '#0F766E' },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  itemTop: { flexDirection: 'row', gap: 10 },
  itemInfo: { flex: 1, gap: 2 },
  itemTitle: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  itemSub: { color: '#0F766E', fontSize: 12, fontWeight: '600' },
  itemAuthor: { color: '#334155', fontSize: 11, fontWeight: '600' },
  itemMeta: { color: '#64748B', fontSize: 11 },
  thumb: { width: 58, height: 58, borderRadius: 10, backgroundColor: '#E2E8F0' },
  itemActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  editBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    justifyContent: 'center',
  },
  editBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
  deleteBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
  },
  deleteBtnText: { color: '#B91C1C', fontSize: 12, fontWeight: '700' },
  userRowHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badgeGroup: { flexDirection: 'row', gap: 6 },
  adminPill: { backgroundColor: '#CCFBF1', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  adminPillText: { color: '#0F766E', fontSize: 10, fontWeight: '800' },
  banPill: { backgroundColor: '#FEE2E2', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  banPillText: { color: '#B91C1C', fontSize: 10, fontWeight: '800' },
  emptyText: { color: '#64748B', fontSize: 13, textAlign: 'center', paddingVertical: 18 },
});
