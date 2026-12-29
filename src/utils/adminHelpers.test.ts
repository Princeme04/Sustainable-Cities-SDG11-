type AssertApi = {
  equal: (actual: unknown, expected: unknown) => void;
};

type AdminHelpersApi = {
  isUserBanned: (bannedUntil?: string | null, nowMs?: number) => boolean;
  formatAuditActionLabel: (action: string) => string;
  validateAdminReportDraft: (draft: {
    title: string;
    category: string;
    latitude: string;
    longitude: string;
  }) => string | null;
  validateAdminUserEdit: (draft: {
    displayName: string;
    phoneNumber: string;
  }) => string | null;
};

declare const require: {
  (id: 'node:test'): {
    describe: (name: string, run: () => void) => void;
    it: (name: string, run: () => void) => void;
  };
  (id: 'node:assert/strict'): { strict: AssertApi };
  (id: './adminHelpers.ts'): AdminHelpersApi;
};

const { describe, it } = require('node:test');
const assert = require('node:assert/strict').strict;
const {
  formatAuditActionLabel,
  isUserBanned,
  validateAdminReportDraft,
  validateAdminUserEdit,
} = require('./adminHelpers.ts');

describe('isUserBanned', () => {
  it('detects only future valid timestamps as banned', () => {
    const now = Date.parse('2026-12-29T10:00:00Z');
    assert.equal(isUserBanned(null, now), false);
    assert.equal(isUserBanned('invalid', now), false);
    assert.equal(isUserBanned('2026-12-28T10:00:00Z', now), false);
    assert.equal(isUserBanned('2027-01-01T00:00:00Z', now), true);
  });
});

describe('formatAuditActionLabel', () => {
  it('maps known actions and falls back to raw code', () => {
    assert.equal(formatAuditActionLabel('BAN_USER'), 'Ban Akun');
    assert.equal(formatAuditActionLabel('DELETE_REPORT'), 'Hapus Laporan');
    assert.equal(formatAuditActionLabel('CUSTOM_ACTION'), 'CUSTOM_ACTION');
  });
});

describe('validateAdminReportDraft', () => {
  it('validates title, category, and coordinate bounds', () => {
    assert.equal(
      validateAdminReportDraft({
        title: 'Hi',
        category: 'Genangan & Banjir',
        latitude: '-7.96',
        longitude: '112.63',
      }),
      'Judul laporan minimal 3 karakter.',
    );
    assert.equal(
      validateAdminReportDraft({
        title: 'Banjir Malang',
        category: '',
        latitude: '-7.96',
        longitude: '112.63',
      }),
      'Pilih kategori laporan.',
    );
    assert.equal(
      validateAdminReportDraft({
        title: 'Banjir Malang',
        category: 'Genangan & Banjir',
        latitude: '95',
        longitude: '112.63',
      }),
      'Latitude harus di antara -90 dan 90.',
    );
    assert.equal(
      validateAdminReportDraft({
        title: 'Banjir Malang',
        category: 'Genangan & Banjir',
        latitude: '-7,96',
        longitude: '112,63',
      }),
      null,
    );
  });
});

describe('validateAdminUserEdit', () => {
  it('requires valid name length and optional phone with >= 8 digits', () => {
    assert.equal(validateAdminUserEdit({ displayName: 'A', phoneNumber: '' }), 'Nama pengguna minimal 2 karakter.');
    assert.equal(validateAdminUserEdit({ displayName: 'Zia', phoneNumber: '1234' }), 'Nomor telepon minimal 8 digit (atau kosongkan).');
    assert.equal(validateAdminUserEdit({ displayName: 'Zia', phoneNumber: '' }), null);
    assert.equal(validateAdminUserEdit({ displayName: 'Zia', phoneNumber: '08123456789' }), null);
  });
});
