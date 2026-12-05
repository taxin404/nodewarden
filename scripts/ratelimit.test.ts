import assert from 'node:assert/strict';
import test from 'node:test';

import { withTimeout, RateLimitService, RATE_LIMIT_TIMEOUT_MS } from '../src/services/ratelimit';

test('withTimeout falls back when the underlying promise never settles', async () => {
  const hanging = new Promise<{ allowed: boolean }>(() => {});
  const started = Date.now();
  const result = await withTimeout(hanging, 50, { allowed: true });
  assert.equal(result.allowed, true);
  assert.ok(Date.now() - started >= 40, 'waited for the timeout before falling back');
});

test('withTimeout passes a fast result through untouched', async () => {
  const result = await withTimeout(Promise.resolve({ allowed: false }), 1000, { allowed: true });
  assert.equal(result.allowed, false);
});

test('withTimeout falls back when the underlying promise rejects', async () => {
  const result = await withTimeout(Promise.reject(new Error('store down')), 1000, { allowed: true });
  assert.equal(result.allowed, true);
});

test('a stalled rate-limit store fails open instead of hanging the request', async () => {
  const stalling = {
    prepare() {
      const stmt: any = {
        bind: () => stmt,
        run: () => new Promise(() => {}),
        first: () => new Promise(() => {}),
        all: () => new Promise(() => {}),
      };
      return stmt;
    },
  } as unknown as D1Database;
  const service = new RateLimitService(stalling);
  const started = Date.now();
  const result = await service.consumeStrictBudgetWithWindow('ip:test', 5, 60);
  const elapsed = Date.now() - started;
  assert.equal(result.allowed, true, 'fails open');
  assert.ok(elapsed >= RATE_LIMIT_TIMEOUT_MS - 250, `waited for the timeout (${elapsed}ms)`);
  assert.ok(elapsed < RATE_LIMIT_TIMEOUT_MS + 2000, `did not hang (${elapsed}ms)`);
});
