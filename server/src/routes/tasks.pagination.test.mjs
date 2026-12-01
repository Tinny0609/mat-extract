/**
 * Regression test for /api/tasks pagination NaN crash.
 *
 * Bug: parseInt(non-numeric) returned NaN, then Math.max(1, NaN) === NaN,
 * and Math.min(100, Math.max(1, NaN)) === NaN. The downstream SQL
 * limit(NaN).offset(NaN) threw and the endpoint returned 500.
 *
 * Run with: node --test server/src/routes/tasks.pagination.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Replicate the fixed parsing logic verbatim from routes/tasks.ts
function parsePagination(query) {
  const parsedPage = parseInt(query.page || '1', 10);
  const parsedPageSize = parseInt(query.pageSize || '20', 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const pageSize = Number.isFinite(parsedPageSize) && parsedPageSize >= 1
    ? Math.min(100, parsedPageSize)
    : 20;
  const offset = (page - 1) * pageSize;
  return { page, pageSize, offset };
}

test('non-numeric page falls back to 1 (was NaN crash)', () => {
  const r = parsePagination({ page: 'abc' });
  assert.equal(r.page, 1);
  assert.equal(r.pageSize, 20);
  assert.equal(r.offset, 0);
  assert.ok(Number.isFinite(r.offset), 'offset must be finite');
});

test('non-numeric pageSize falls back to 20 (was NaN crash)', () => {
  const r = parsePagination({ pageSize: 'xyz' });
  assert.equal(r.page, 1);
  assert.equal(r.pageSize, 20);
  assert.equal(r.offset, 0);
  assert.ok(Number.isFinite(r.offset));
});

test('empty query yields defaults', () => {
  const r = parsePagination({});
  assert.equal(r.page, 1);
  assert.equal(r.pageSize, 20);
  assert.equal(r.offset, 0);
});

test('valid numeric page and pageSize work as before', () => {
  const r = parsePagination({ page: '3', pageSize: '50' });
  assert.equal(r.page, 3);
  assert.equal(r.pageSize, 50);
  assert.equal(r.offset, 100);
});

test('pageSize is capped at 100', () => {
  const r = parsePagination({ page: '1', pageSize: '500' });
  assert.equal(r.pageSize, 100);
});

test('page below 1 falls back to 1', () => {
  const r = parsePagination({ page: '0' });
  assert.equal(r.page, 1);
  assert.equal(r.offset, 0);
});

test('pageSize below 1 falls back to 20', () => {
  const r = parsePagination({ pageSize: '0' });
  assert.equal(r.pageSize, 20);
});

test('decimal page is rejected by parseInt and falls back', () => {
  // parseInt('1.5', 10) === 1, so this is a positive case.
  // But '1.5abc' should not crash.
  const r = parsePagination({ page: '1.5abc' });
  assert.equal(r.page, 1);
  assert.ok(Number.isFinite(r.offset));
});

test('negative page falls back to 1', () => {
  const r = parsePagination({ page: '-5' });
  assert.equal(r.page, 1);
  assert.equal(r.offset, 0);
});
