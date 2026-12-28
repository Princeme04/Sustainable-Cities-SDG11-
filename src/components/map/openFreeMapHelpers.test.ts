type AssertApi = {
  deepEqual: (actual: unknown, expected: unknown) => void;
  equal: (actual: unknown, expected: unknown) => void;
  ok: (value: unknown) => void;
};

type HelpersApi = {
  latitudeDeltaToZoom: (latitudeDelta: number) => number;
  createCirclePolygon: (
    center: { latitude: number; longitude: number },
    radiusMeters: number,
    steps?: number,
  ) => [number, number][];
  buildBridgeScript: (functionName: string, payload: unknown) => string;
};

declare const require: {
  (id: 'node:test'): {
    describe: (name: string, run: () => void) => void;
    it: (name: string, run: () => void) => void;
  };
  (id: 'node:assert/strict'): { strict: AssertApi };
  (id: './openFreeMapHelpers.ts'): HelpersApi;
  (id: '../../utils/categoryGrouping.ts'): {
    getCategoryIconKey: (rawCategory: string) => string;
  };
};

const { describe, it } = require('node:test');
const assert = require('node:assert/strict').strict;
const {
  buildBridgeScript,
  createCirclePolygon,
  latitudeDeltaToZoom,
} = require('./openFreeMapHelpers.ts');
const { getCategoryIconKey } = require('../../utils/categoryGrouping.ts');

describe('latitudeDeltaToZoom', () => {
  it('converts normal deltas and clamps invalid or extreme values', () => {
    const cityZoom = latitudeDeltaToZoom(0.035);
    const focusZoom = latitudeDeltaToZoom(0.008);
    assert.ok(cityZoom > 12 && cityZoom < 15);
    assert.ok(focusZoom > cityZoom);
    assert.equal(latitudeDeltaToZoom(0), 14);
    assert.equal(latitudeDeltaToZoom(-1), 14);
    assert.equal(latitudeDeltaToZoom(Number.NaN), 14);
    assert.equal(latitudeDeltaToZoom(500), 1);
    assert.equal(latitudeDeltaToZoom(0.00001), 20);
  });
});

describe('createCirclePolygon', () => {
  it('returns a closed ring matching the requested radius within 2%', () => {
    const center = { latitude: -7.9666, longitude: 112.6326 };
    const radiusMeters = 500;
    const steps = 48;
    const ring = createCirclePolygon(center, radiusMeters, steps);
    assert.equal(ring.length, steps + 1);
    assert.ok(Math.abs(ring[0][0] - ring[steps][0]) < 1e-6);
    assert.ok(Math.abs(ring[0][1] - ring[steps][1]) < 1e-6);

    const north = ring[0];
    const dLatMeters = (north[1] - center.latitude) * 111_195;
    assert.ok(Math.abs(dLatMeters - radiusMeters) / radiusMeters < 0.02);
    assert.deepEqual(createCirclePolygon(center, 0), []);
  });
});

describe('buildBridgeScript', () => {
  it('escapes HTML closing tags and unicode line separators safely', () => {
    const script = buildBridgeScript('__civicSetReports', {
      title: 'Uji </script>\u2028\u2029 "ok"',
    });
    assert.ok(!script.includes('</script>'));
    assert.ok(script.includes('\\u003c/script>'));
    assert.ok(script.includes('\\u2028'));
    assert.ok(script.includes('\\u2029'));
    assert.ok(script.endsWith(';true;'));
  });
});

describe('getCategoryIconKey', () => {
  it('maps canonical labels, aliases, and unknown categories to icon keys', () => {
    assert.equal(getCategoryIconKey('Kebakaran & Darurat Kota'), 'fire');
    assert.equal(getCategoryIconKey('Genangan & Banjir'), 'flood');
    assert.equal(getCategoryIconKey('Banjir Lokal'), 'flood');
    assert.equal(getCategoryIconKey('Pohon Tumbang & Rawan'), 'tree');
    assert.equal(getCategoryIconKey('Kategori Tidak Dikenal'), 'bridge');
  });
});
