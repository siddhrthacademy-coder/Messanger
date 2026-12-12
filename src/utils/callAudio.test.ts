import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_RINGTONES,
  DEFAULT_RINGTONE,
  isSafeCustomRingtoneUrl,
  resolveRingtonePreset,
} from '../services/callAudio';

test('BUILTIN_RINGTONES provides classic ghanti and curated presets with valid notes', () => {
  assert.ok(BUILTIN_RINGTONES.length >= 4);
  assert.equal(BUILTIN_RINGTONES[0].id, 'classic_ghanti');
  for (const preset of BUILTIN_RINGTONES) {
    assert.ok(preset.title.length > 0);
    assert.ok(preset.notes.length > 0);
    assert.ok(preset.cycleMs >= 1000);
  }
});

test('resolveRingtonePreset falls back cleanly when ringtone is missing or unknown', () => {
  assert.equal(resolveRingtonePreset(undefined).id, DEFAULT_RINGTONE.id);
  assert.equal(resolveRingtonePreset(null).id, DEFAULT_RINGTONE.id);
  assert.equal(
    resolveRingtonePreset({ id: 'unknown_id', title: 'Missing' }).id,
    DEFAULT_RINGTONE.id,
  );
  assert.equal(
    resolveRingtonePreset({
      id: 'relay_marimba',
      presetId: 'relay_marimba',
      title: 'Relay Marimba',
    }).id,
    'relay_marimba',
  );
});

test('isSafeCustomRingtoneUrl allows internal storage, blob, and http(s) URLs only', () => {
  assert.equal(isSafeCustomRingtoneUrl('/api/storage/file/1234-abcd'), true);
  assert.equal(isSafeCustomRingtoneUrl('blob:http://localhost:3000/abc'), true);
  assert.equal(isSafeCustomRingtoneUrl('https://cdn.example.com/tone.mp3'), true);
  assert.equal(isSafeCustomRingtoneUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCustomRingtoneUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeCustomRingtoneUrl(''), false);
});
