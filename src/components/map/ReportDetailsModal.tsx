import React, { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { ReportPhotoModal } from './ReportPhotoModal';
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
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false);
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
      <View
        style={[
          styles.backdrop,
          { paddingBottom: Math.max(insets.bottom, 16), paddingTop: Math.max(insets.top, 16) },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup detail laporan"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <Animated.View
          entering={FadeIn.duration(220).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
          style={styles.card}
        >
          <View style={styles.headerRow}>
            <Text style={styles.title} numberOfLines={3}>{report.title}</Text>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Tutup detail laporan"
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>✕</Text>
            </AnimatedPressable>
          </View>

          <View style={styles.subHeaderRow}>
            <Text style={styles.category} numberOfLines={1}>
              {formatCategoryLabel(report.category)}
            </Text>
            <View style={[styles.severityBadge, { backgroundColor: severity.color }]}>
              <Text style={styles.severityText}>{severity.label}</Text>
            </View>
          </View>

          <Text style={styles.meta}>
            {new Date(report.timestamp).toLocaleString('id-ID', {
              day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
            })}
            {'  ·  '}{report.coordinates.latitude.toFixed(5)}, {report.coordinates.longitude.toFixed(5)}
          </Text>

          {report.photoUri ? (
            <AnimatedPressable
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel="Perbesar foto laporan"
              onPress={() => setPhotoPreviewOpen(true)}
              style={styles.photoWrap}
            >
              <Image source={{ uri: report.photoUri }} style={styles.photoPreview} resizeMode="cover" />
              <View style={styles.photoHintPill}>
                <Text style={styles.photoHintText}>Ketuk perbesar</Text>
              </View>
            </AnimatedPressable>
          ) : null}

          <View style={styles.reactionRow}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={`Suka, ${summary.likes}`}
              accessibilityState={{ selected: summary.didLike, disabled: busyReaction !== null }}
              disabled={busyReaction !== null}
              onPress={() => void react('like')}
              style={[styles.reactionButton, summary.didLike && styles.reactionActive]}
            >
              <Text style={styles.reactionEmoji}>👍</Text>
              <Text style={[styles.reactionCount, summary.didLike && styles.reactionCountActive]}>
                {loading ? '…' : summary.likes}
              </Text>
            </AnimatedPressable>

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={`Tidak suka, ${summary.dislikes}`}
              accessibilityState={{ selected: summary.didDislike, disabled: busyReaction !== null }}
              disabled={busyReaction !== null}
              onPress={() => void react('dislike')}
              style={[styles.reactionButton, summary.didDislike && styles.reactionDislikeActive]}
            >
              <Text style={styles.reactionEmoji}>👎</Text>
              <Text style={[styles.reactionCount, summary.didDislike && styles.reactionDislikeCountActive]}>
                {loading ? '…' : summary.dislikes}
              </Text>
            </AnimatedPressable>
          </View>

          {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        </Animated.View>
      </View>

      <ReportPhotoModal
        report={photoPreviewOpen ? report : null}
        onClose={() => setPhotoPreviewOpen(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    padding: 20,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flex: 1,
    color: '#0F172A',
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: '#475569',
    fontSize: 16,
    fontWeight: '700',
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  category: {
    color: '#0F766E',
    fontSize: 14,
    fontWeight: '700',
  },
  severityBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  severityText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  meta: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  photoWrap: {
    marginTop: 14,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  photoPreview: {
    width: '100%',
    height: 180,
  },
  photoHintPill: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  photoHintText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  reactionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  reactionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    minWidth: 72,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  reactionActive: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
  },
  reactionDislikeActive: {
    backgroundColor: '#FFE4E6',
    borderColor: '#E11D48',
  },
  reactionEmoji: {
    fontSize: 17,
  },
  reactionCount: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  reactionCountActive: {
    color: '#0F766E',
  },
  reactionDislikeCountActive: {
    color: '#BE123C',
  },
  error: {
    color: '#B91C1C',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
  },
});
