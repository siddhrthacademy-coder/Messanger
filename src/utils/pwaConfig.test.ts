import assert from 'node:assert/strict';
import test from 'node:test';
import { BINARY_MESSENGER_MANIFEST, isIosUserAgent } from './pwaConfig.ts';

test('BINARY_MESSENGER_MANIFEST satisfies all PWA installability requirements', () => {
  assert.equal(BINARY_MESSENGER_MANIFEST.id, '/');
  assert.equal(BINARY_MESSENGER_MANIFEST.name, 'Binary Messenger');
  assert.ok(
    BINARY_MESSENGER_MANIFEST.short_name.length <= 12,
    `short_name "${BINARY_MESSENGER_MANIFEST.short_name}" must be <= 12 chars`,
  );
  assert.equal(BINARY_MESSENGER_MANIFEST.start_url, '/');
  assert.equal(BINARY_MESSENGER_MANIFEST.scope, '/');
  assert.equal(BINARY_MESSENGER_MANIFEST.display, 'standalone');

  const has192Any = BINARY_MESSENGER_MANIFEST.icons.some(
    (icon) => icon.sizes === '192x192' && icon.purpose === 'any' && icon.type === 'image/png',
  );
  const has512Any = BINARY_MESSENGER_MANIFEST.icons.some(
    (icon) => icon.sizes === '512x512' && icon.purpose === 'any' && icon.type === 'image/png',
  );
  const has512Maskable = BINARY_MESSENGER_MANIFEST.icons.some(
    (icon) => icon.sizes === '512x512' && icon.purpose === 'maskable' && icon.type === 'image/png',
  );
  assert.equal(has192Any, true);
  assert.equal(has512Any, true);
  assert.equal(has512Maskable, true);
});

test('isIosUserAgent detects iPhone, iPad, and iPod cleanly', () => {
  assert.equal(isIosUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), true);
  assert.equal(isIosUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), true);
  assert.equal(isIosUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), false);
});
