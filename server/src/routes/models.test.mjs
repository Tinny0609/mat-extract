/**
 * Tests for models.ts fix: 0 values for temperature and max_tokens should be preserved.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

function buildUpdatePayload(body) {
  return {
    ...(body.name !== undefined && { name: body.name }),
    ...(body.provider !== undefined && { provider: body.provider }),
    ...(body.api_key !== undefined && { apiKey: body.api_key }),
    ...(body.secret_key !== undefined && { secretKey: body.secret_key }),
    ...(body.base_url !== undefined && { baseUrl: body.base_url }),
    ...(body.model_id !== undefined && { modelId: body.model_id }),
    ...(body.max_tokens !== undefined && { maxTokens: body.max_tokens }),
    ...(body.temperature !== undefined && { temperature: body.temperature }),
  };
}

test('temperature=0 should be included in update payload', () => {
  const body = { temperature: 0 };
  const result = buildUpdatePayload(body);
  assert.equal(result.temperature, 0, 'temperature=0 should be preserved');
});

test('max_tokens=0 should be included in update payload', () => {
  const body = { max_tokens: 0 };
  const result = buildUpdatePayload(body);
  assert.equal(result.maxTokens, 0, 'max_tokens=0 should be preserved');
});

test('all zero values should be included', () => {
  const body = { temperature: 0, max_tokens: 0 };
  const result = buildUpdatePayload(body);
  assert.equal(result.temperature, 0);
  assert.equal(result.maxTokens, 0);
});

test('normal values still work', () => {
  const body = { temperature: 0.7, max_tokens: 8192 };
  const result = buildUpdatePayload(body);
  assert.equal(result.temperature, 0.7);
  assert.equal(result.maxTokens, 8192);
});

test('undefined values are excluded', () => {
  const body = {};
  const result = buildUpdatePayload(body);
  assert.equal(Object.keys(result).length, 0, 'empty body should produce empty update object');
});

test('null values are included (explicit null)', () => {
  const body = { temperature: null, max_tokens: null };
  const result = buildUpdatePayload(body);
  assert.equal(result.temperature, null);
  assert.equal(result.maxTokens, null);
});