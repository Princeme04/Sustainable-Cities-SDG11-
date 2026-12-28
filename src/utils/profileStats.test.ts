type AssertApi = {
  deepEqual: (actual: unknown, expected: unknown) => void;
  equal: (actual: unknown, expected: unknown) => void;
  ok: (value: unknown) => void;
};

type ProfileStatsApi = {
  maskEmail: (email: string) => string;
  isProfileIdentityComplete: (
    account: { displayName?: string | null; phoneNumber?: string | null } | null,
  ) => boolean;
  calculateDailyReportStreak: (timestampsMs: number[], nowMs?: number) => number;
  computeCivicRank: (stats: {
    reportsCount: number;
    likesReceived: number;
    streakDays: number;
  }) => { grade: string; progress: number };
};

declare const require: {
  (id: 'node:test'): {
    describe: (name: string, run: () => void) => void;
    it: (name: string, run: () => void) => void;
  };
  (id: 'node:assert/strict'): { strict: AssertApi };
  (id: './profileStats.ts'): ProfileStatsApi;
};

const { describe, it } = require('node:test');
const assert = require('node:assert/strict').strict;
const {
  calculateDailyReportStreak,
  computeCivicRank,
  isProfileIdentityComplete,
  maskEmail,
} = require('./profileStats.ts');

describe('maskEmail', () => {
  it('masks the local part while preserving the domain', () => {
    assert.equal(maskEmail('zia@gmail.com'), 'zi•••@gmail.com');
    assert.equal(maskEmail('ab@mail.id'), 'a•••@mail.id');
    assert.equal(maskEmail('invalid'), '•••••');
  });
});

describe('isProfileIdentityComplete', () => {
  it('requires name length >= 2 and at least 8 phone digits', () => {
    assert.equal(isProfileIdentityComplete(null), false);
    assert.equal(isProfileIdentityComplete({ displayName: 'Z', phoneNumber: '08123456789' }), false);
    assert.equal(isProfileIdentityComplete({ displayName: 'Zia', phoneNumber: '08123' }), false);
    assert.equal(isProfileIdentityComplete({ displayName: 'Zia', phoneNumber: '+62 812-3456-7890' }), true);
  });
});

describe('calculateDailyReportStreak', () => {
  it('counts consecutive days ending today or yesterday and deduplicates same-day reports', () => {
    const now = new Date(2026, 11, 28, 12, 0, 0).getTime();
    const day = (offsetDays: number, hour = 9) =>
      new Date(2026, 11, 28 - offsetDays, hour, 0, 0).getTime();

    assert.equal(calculateDailyReportStreak([], now), 0);
    assert.equal(calculateDailyReportStreak([day(0, 8), day(0, 15)], now), 1);
    assert.equal(calculateDailyReportStreak([day(0), day(1), day(2), day(2, 18)], now), 3);
    assert.equal(calculateDailyReportStreak([day(1), day(2)], now), 2);
    assert.equal(calculateDailyReportStreak([day(2), day(3)], now), 0);
  });
});

describe('computeCivicRank', () => {
  it('computes expected grade tiers and clamped ring progress', () => {
    assert.deepEqual(computeCivicRank({ reportsCount: 0, likesReceived: 0, streakDays: 0 }), {
      grade: 'C',
      progress: 0.12,
    });
    assert.equal(computeCivicRank({ reportsCount: 1, likesReceived: 0, streakDays: 0 }).grade, 'B');
    assert.equal(computeCivicRank({ reportsCount: 2, likesReceived: 2, streakDays: 0 }).grade, 'A');
    assert.equal(computeCivicRank({ reportsCount: 3, likesReceived: 4, streakDays: 1 }).grade, 'A+');
    assert.deepEqual(computeCivicRank({ reportsCount: 6, likesReceived: 6, streakDays: 2 }), {
      grade: 'S',
      progress: 1,
    });
  });
});
