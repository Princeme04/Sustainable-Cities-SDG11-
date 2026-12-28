import React, { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { formatCategoryLabel, SEVERITY_META } from '../../utils/categoryGrouping';
import type { CivicReport } from '../../types/civic';
import {
  fetchReportReactionSummary,
  toggleReportReaction,
  type ReportReaction,
  type ReportReactionSummary,
} from '../../services/reportReactions';

interface ReportDetailsModalProps {
  report: CivicReport | null;
  onClose: () => void;
}

const blankSummary: ReportReactionSummary = {
  likes: 0,
  dislikes: 0,
  didLike: false,
  didDislike: false,
};

export function ReportDetailsModal({ report, onClose }: ReportDetailsModalProps) {
  if (!report) return null;
  return <ReportDetailsContent key={report.id} report={report} onClose={onClose} />;
}

function ReportDetailsContent({ report, onClose }: { report: CivicReport; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState(blankSummary);
  const [loading, setLoading] = useState(true);
  const [busyReaction, setBusyReaction] = useState<ReportReaction | null>(null);
  const [error, setError] = useState('');
  const reportId = report.id;
  const activeReportIdRef = useRef<string>(reportId);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  useEffect(() => {
    activeReportIdRef.current = reportId;
    let active = true;
    let firstLoad = true;
    const refresh = () => {
      void fetchReportReactionSummary(reportId)
        .then((nextSummary) => { if (active) setSummary(nextSummary); })
        .catch((reason: unknown) => {
          if (active && firstLoad) setError(reason instanceof Error ? reason.message : 'Reaksi gagal dimuat.');
        })
        .finally(() => {
          if (active && firstLoad) setLoading(false);
          firstLoad = false;
        });
    };
    refresh();
    const timer = setInterval(refresh, 15_000);
    return () => { active = false; clearInterval(timer); };
  }, [reportId]);

  const severity = SEVERITY_META[report.severity];

  const react = async (reaction: ReportReaction) => {
    const currentReportId = report.id;
    setBusyReaction(reaction);
    setError('');
    const active = reaction === 'like' ? summary.didLike : summary.didDislike;
    try {
      const nextSummary = await toggleReportReaction(currentReportId, reaction, active);
      if (isMountedRef.current && activeReportIdRef.current === currentReportId) {
        setSummary(nextSummary);
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (reason) {
      if (isMountedRef.current && activeReportIdRef.current === currentReportId) {
        setError(reason instanceof Error ? reason.message : 'Reaksi gagal disimpan.');
      }
    } finally {
      if (isMountedRef.current && activeReportIdRef.current === currentReportId) {
        setBusyReaction(null);
      }
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { paddingBottom: Math.max(insets.bottom, 16), paddingTop: Math.max(insets.top, 16) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tutup detail laporan" style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View
          entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          style={styles.card}
        >
          <View style={styles.topRow}>
            <View style={[styles.severityBadge, { backgroundColor: severity.color }]}>
              <Text style={styles.severityText}>{severity.label}</Text>
            </View>
            <AnimatedPressable accessibilityRole="button" accessibilityLabel="Tutup detail laporan" onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>Tutup</Text>
            </AnimatedPressable>
          </View>
          <Text style={styles.category}>{formatCategoryLabel(report.category)}</Text>
          <Text style={styles.title}>{report.title}</Text>
          <Text style={styles.meta}>
            {new Date(report.timestamp).toLocaleString('id-ID', {
              day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
            })}
            {'  ·  '}{report.coordinates.latitude.toFixed(5)}, {report.coordinates.longitude.toFixed(5)}
          </Text>

          <View style={styles.trustBox}>
            <Text style={styles.trustTitle}>Reaksi warga</Text>
            <View style={styles.actionRow}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={`Like, ${summary.likes}`}
                accessibilityState={{ selected: summary.didLike, disabled: busyReaction !== null }}
                disabled={busyReaction !== null}
                onPress={() => void react('like')}
                style={[styles.reactionButton, summary.didLike && styles.reactionActive]}
              >
                <Text style={[styles.reactionText, summary.didLike && styles.reactionTextActive]}>
                  👍 Like  {loading ? '…' : summary.likes}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={`Dislike, ${summary.dislikes}`}
                accessibilityState={{ selected: summary.didDislike, disabled: busyReaction !== null }}
                disabled={busyReaction !== null}
                onPress={() => void react('dislike')}
                style={[styles.reactionButton, summary.didDislike && styles.reactionActive]}
              >
                <Text style={[styles.reactionText, summary.didDislike && styles.reactionTextActive]}>
                  👎 Dislike  {loading ? '…' : summary.dislikes}
                </Text>
              </AnimatedPressable>
            </View>
            {busyReaction ? <Text style={styles.feedback}>Menyimpan reaksi…</Text> : null}
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, backgroundColor: 'rgba(15, 23, 42, 0.52)' },
  card: { width: '100%', maxWidth: 480, padding: 20, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  severityBadge: { borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5 },
  severityText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  closeButton: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 9, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  category: { color: '#0F766E', fontSize: 12, fontWeight: '700', marginTop: 14 },
  title: { color: '#0F172A', fontSize: 20, lineHeight: 26, fontWeight: '800', marginTop: 5 },
  meta: { color: '#64748B', fontSize: 11, lineHeight: 17, marginTop: 9 },
  trustBox: { marginTop: 18, padding: 14, borderRadius: 15, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  trustTitle: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  reactionButton: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  reactionActive: { borderColor: '#0F766E', backgroundColor: '#CCFBF1' },
  reactionText: { color: '#334155', fontSize: 11, fontWeight: '700' },
  reactionTextActive: { color: '#0F766E' },
  feedback: { color: '#0F766E', fontSize: 11, marginTop: 8 },
  error: { color: '#B91C1C', fontSize: 11, lineHeight: 16, marginTop: 8 },
});
