import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Marker, Callout } from 'react-native-maps';
import { formatCategoryLabel, SEVERITY_META } from '../../utils/categoryGrouping';
import type { CivicReport } from '../../types/civic';

interface ReportMarkerProps {
  report: CivicReport;
  onSelect?: (report: CivicReport) => void;
  onOpenPhoto?: (report: CivicReport) => void;
}

function ReportMarkerInner({ report, onSelect, onOpenPhoto }: ReportMarkerProps) {
  const [tracksViewChanges, setTracksViewChanges] = React.useState(true);
  const severityMeta = SEVERITY_META[report.severity];
  const pinColor = severityMeta.color;
  const hasPhoto = Boolean(report.photoUri);

  // Stop tracking view changes after the initial render snapshot to prevent excessive map re-renders
  React.useEffect(() => {
    if (tracksViewChanges) {
      const timer = setTimeout(() => {
        setTracksViewChanges(false);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [tracksViewChanges]);

  // Re-enable tracking briefly if visual report data updates
  const prevReportRef = React.useRef(report);
  React.useEffect(() => {
    if (
      prevReportRef.current.category !== report.category ||
      prevReportRef.current.title !== report.title ||
      prevReportRef.current.severity !== report.severity ||
      prevReportRef.current.photoUri !== report.photoUri ||
      prevReportRef.current.coordinates.latitude !== report.coordinates.latitude ||
      prevReportRef.current.coordinates.longitude !== report.coordinates.longitude
    ) {
      prevReportRef.current = report;
      setTracksViewChanges(true);
    }
  }, [report]);

  const bubbleStyle = React.useMemo(
    () => [styles.markerBubble, { backgroundColor: pinColor }],
    [pinColor],
  );

  return (
    <Marker
      identifier={report.id}
      coordinate={report.coordinates}
      pinColor={pinColor}
      tracksViewChanges={tracksViewChanges}
      onPress={() => onSelect?.(report)}
      onCalloutPress={() => {
        if (hasPhoto && onOpenPhoto) {
          onOpenPhoto(report);
          return;
        }
        onSelect?.(report);
      }}
    >
      <View style={bubbleStyle}>
        <Text style={styles.markerCode}>{severityMeta.shortCode}</Text>
        {hasPhoto && <View style={styles.photoDot} />}
      </View>

      <Callout tooltip>
        <View style={styles.calloutContainer}>
          <Text style={styles.calloutTitle}>{report.title}</Text>
          <Text style={styles.calloutMeta}>
            {formatCategoryLabel(report.category)} · {severityMeta.label}
          </Text>
          {hasPhoto && (
            <Text style={styles.calloutPhotoHint}>
              Lihat foto bukti →
            </Text>
          )}
        </View>
      </Callout>
    </Marker>
  );
}

function arePropsEqual(
  prev: ReportMarkerProps,
  next: ReportMarkerProps,
): boolean {
  const p = prev.report;
  const n = next.report;
  return (
    p.id === n.id &&
    p.title === n.title &&
    p.category === n.category &&
    p.severity === n.severity &&
    p.photoUri === n.photoUri &&
    p.coordinates.latitude === n.coordinates.latitude &&
    p.coordinates.longitude === n.coordinates.longitude &&
    prev.onSelect === next.onSelect &&
    prev.onOpenPhoto === next.onOpenPhoto
  );
}

export const ReportMarker = React.memo(ReportMarkerInner, arePropsEqual);

const styles = StyleSheet.create({
  markerBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  markerCode: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  photoDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0F766E',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  calloutContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    minWidth: 170,
    maxWidth: 240,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  calloutTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 3,
  },
  calloutMeta: {
    fontSize: 12,
    color: '#64748B',
  },
  calloutPhotoHint: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
});
