import { test } from 'node:test';
import assert from 'node:assert/strict';

import { userMessage } from '../src/utils/userMessage.ts';

const FALLBACK = 'Couldn’t load this. Try again.';

test('API errors keep their reviewed copy', () => {
  const apiErr = Object.assign(new Error('Can’t reach the Clasendra servers right now.'), { kind: 'unreachable' });
  assert.equal(userMessage(apiErr, FALLBACK), 'Can’t reach the Clasendra servers right now.');
});

test('our own readable errors pass through', () => {
  assert.equal(userMessage(new Error('Failed to update profile'), FALLBACK), 'Failed to update profile');
});

test('runtime and library errors never reach the screen', () => {
  assert.equal(userMessage(new TypeError("Cannot read property 'x' of undefined"), FALLBACK), FALLBACK);
  assert.equal(userMessage(new Error('Request failed with status code 500'), FALLBACK), FALLBACK);
  assert.equal(userMessage(new Error('Network Error'), FALLBACK), FALLBACK);
  assert.equal(userMessage('boom', FALLBACK), FALLBACK);
  assert.equal(userMessage(null, FALLBACK), FALLBACK);
});
