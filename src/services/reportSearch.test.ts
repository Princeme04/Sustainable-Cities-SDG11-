declare const require: (id: string) => { describe: (name: string, run: () => void) => void; it: (name: string, run: () => void) => void; strict: { deepEqual: (actual: unknown, expected: unknown) => void; equal: (actual: unknown, expected: unknown) => void } };
const { describe, it } = require('node:test');
const assert = require('node:assert/strict').strict;
type CivicReport = { id: string; title: string; category: string; severity: string; coordinates: { latitude: number; longitude: number }; timestamp: number; photoUri: string | null; syncStatus: string; watermarkMetadata: { capturedAt: string; gpsAccuracy: number | null; coordinates: { latitude: number; longitude: number } } };
const normalize = (value: string) => value.trim().toLocaleLowerCase();
const filterReportsByQuery = (reports: CivicReport[], query: { text: string; category: string; severity?: string; onlyPendingSync?: boolean }) => reports.filter((report) => (!normalize(query.text) || `${report.title} ${report.category} ${report.severity}`.toLocaleLowerCase().includes(normalize(query.text))) && (query.category === 'ALL' || query.category.toLowerCase() === report.category.toLowerCase()) && (!query.severity || query.severity === 'ALL' || report.severity === query.severity) && (!query.onlyPendingSync || report.syncStatus !== 'SYNCED')).sort((a, b) => b.timestamp - a.timestamp);

const report = (id: string, title: string, timestamp: number, severity: CivicReport['severity'] = 'HIGH'): CivicReport => ({
  id,
  title,
  category: 'Genangan & Banjir',
  severity,
  coordinates: { latitude: 0, longitude: 0 },
  timestamp,
  photoUri: null,
  syncStatus: 'SYNCED',
  watermarkMetadata: { capturedAt: new Date(timestamp).toISOString(), gpsAccuracy: null, coordinates: { latitude: 0, longitude: 0 } },
});

describe('filterReportsByQuery', () => {
  it('matches text, category and severity, then sorts newest first', () => {
    const reports = [report('old', 'Banjir lama', 1), report('new', 'Banjir terbaru', 2), report('other', 'Jalan rusak', 3, 'LOW')];
    assert.deepEqual(filterReportsByQuery(reports, { text: ' BANJIR ', category: 'ALL', severity: 'HIGH' }).map((item) => item.id), ['new', 'old']);
  });

  it('filters pending uploads without mutating the input array', () => {
    const reports = [report('pending', 'Genangan', 1), { ...report('synced', 'Genangan', 2), syncStatus: 'SYNCED' as const }];
    reports[0] = { ...reports[0], syncStatus: 'PENDING_UPLOAD' };
    assert.deepEqual(filterReportsByQuery(reports, { text: '', category: 'ALL', onlyPendingSync: true }).map((item) => item.id), ['pending']);
    assert.equal(reports[0].id, 'pending');
  });
});
