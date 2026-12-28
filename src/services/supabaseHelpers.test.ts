type AssertApi = {
  deepEqual: (actual: unknown, expected: unknown) => void;
  equal: (actual: unknown, expected: unknown) => void;
  rejects: (block: () => Promise<unknown>, error: RegExp) => Promise<void>;
};

type HelpersApi = {
  hasSupabaseConfig: (url?: string, publishableKey?: string) => boolean;
  buildReactionRequestHeaders: (
    publishableKey: string,
    token: string | null,
    options: { hasBody: boolean; prefer?: string },
  ) => Record<string, string>;
  parseReactionSummaryRow: (row?: Record<string, unknown> | null) => {
    likes: number;
    dislikes: number;
    didLike: boolean;
    didDislike: boolean;
  };
  createSingleFlight: <T>() => { run: (factory: () => Promise<T>) => Promise<T> };
};

declare const require: {
  (id: 'node:test'): {
    describe: (name: string, run: () => void) => void;
    it: (name: string, run: () => void | Promise<void>) => void;
  };
  (id: 'node:assert/strict'): { strict: AssertApi };
  (id: './supabaseHelpers.ts'): HelpersApi;
};

const { describe, it } = require('node:test');
const assert = require('node:assert/strict').strict;
const {
  buildReactionRequestHeaders,
  createSingleFlight,
  hasSupabaseConfig,
  parseReactionSummaryRow,
} = require('./supabaseHelpers.ts');

describe('hasSupabaseConfig', () => {
  it('returns true only when both URL and publishable key are non-empty', () => {
    assert.equal(hasSupabaseConfig('https://example.supabase.co', 'sb_key'), true);
    assert.equal(hasSupabaseConfig('https://example.supabase.co', ''), false);
    assert.equal(hasSupabaseConfig('   ', 'sb_key'), false);
    assert.equal(hasSupabaseConfig(undefined, 'sb_key'), false);
  });
});

describe('buildReactionRequestHeaders', () => {
  it('omits Prefer header for RPC calls and includes it when explicitly requested', () => {
    const rpcHeaders = buildReactionRequestHeaders('anon-key', 'user-token', { hasBody: true });
    assert.equal(rpcHeaders.Authorization, 'Bearer user-token');
    assert.equal(rpcHeaders['Content-Type'], 'application/json');
    assert.equal('Prefer' in rpcHeaders, false);

    const upsertHeaders = buildReactionRequestHeaders('anon-key', null, {
      hasBody: true,
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    assert.equal(upsertHeaders.Authorization, 'Bearer anon-key');
    assert.equal(upsertHeaders.Prefer, 'resolution=merge-duplicates,return=minimal');
  });
});

describe('parseReactionSummaryRow', () => {
  it('returns zeroes when row is missing and normalizes valid and legacy fields', () => {
    assert.deepEqual(parseReactionSummaryRow(undefined), {
      likes: 0,
      dislikes: 0,
      didLike: false,
      didDislike: false,
    });

    assert.deepEqual(
      parseReactionSummaryRow({ likes: '4', dislikes: 'bad', did_like: 1, did_dislike: false }),
      { likes: 4, dislikes: 0, didLike: true, didDislike: false },
    );

    assert.deepEqual(
      parseReactionSummaryRow({ appreciations: 2, confirmations: 3, did_appreciate: false, did_confirm: true }),
      { likes: 2, dislikes: 3, didLike: false, didDislike: true },
    );
  });
});

describe('createSingleFlight', () => {
  it('shares a single in-flight promise across concurrent callers and clears after settle', async () => {
    const flight = createSingleFlight<string>();
    let invocations = 0;

    const first = flight.run(async () => {
      invocations += 1;
      await Promise.resolve();
      return 'token-1';
    });
    const second = flight.run(async () => {
      invocations += 1;
      return 'token-2';
    });

    const results = await Promise.all([first, second]);
    assert.deepEqual(results, ['token-1', 'token-1']);
    assert.equal(invocations, 1);

    await assert.rejects(() => flight.run(async () => {
      invocations += 1;
      throw new Error('boom');
    }), /boom/);

    const afterError = await flight.run(async () => {
      invocations += 1;
      return 'token-3';
    });
    assert.equal(afterError, 'token-3');
    assert.equal(invocations, 3);
  });
});
