type TestApi = { describe: (name: string, run: () => void) => void; it: (name: string, run: () => void) => void };
declare const require: (id: string) => { describe: TestApi['describe']; it: TestApi['it']; strict: { equal: (actual: unknown, expected: unknown) => void; ok: (value: unknown) => void } };
const { describe, it } = require('node:test');
const assert = require('node:assert/strict').strict;
const EARTH_RADIUS_METERS = 6_371_000;
const toRadians = (degrees: number) => degrees * (Math.PI / 180);
const calculateHaversineDistance = (first: { latitude: number; longitude: number }, second: { latitude: number; longitude: number }) => {
  const deltaLat = toRadians(second.latitude - first.latitude);
  const deltaLon = toRadians(second.longitude - first.longitude);
  const value = Math.sin(deltaLat / 2) ** 2 + Math.cos(toRadians(first.latitude)) * Math.cos(toRadians(second.latitude)) * Math.sin(deltaLon / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};
const isWithinHazardZone = (point: { latitude: number; longitude: number }, zone: { center: { latitude: number; longitude: number }; radiusMeters: number }) => calculateHaversineDistance(point, zone.center) <= zone.radiusMeters;

describe('spatial utilities', () => {
  it('returns zero for identical coordinates', () => {
    const point = { latitude: -7.9666, longitude: 112.6326 };
    assert.equal(calculateHaversineDistance(point, point), 0);
  });

  it('calculates a known short distance within a small tolerance', () => {
    const distance = calculateHaversineDistance(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 1 },
    );
    assert.ok(distance > 111_000);
    assert.ok(distance < 112_000);
  });

  it('includes the hazard boundary and excludes points outside it', () => {
    const zone = { id: 'test', name: 'test', center: { latitude: 0, longitude: 0 }, radiusMeters: 100, riskLevel: 'HIGH' as const };
    assert.equal(isWithinHazardZone(zone.center, zone), true);
    assert.equal(isWithinHazardZone({ latitude: 1, longitude: 1 }, zone), false);
  });
});
