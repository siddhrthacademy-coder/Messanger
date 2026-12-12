import test from 'node:test';
import assert from 'node:assert/strict';
import type { StatusStory } from '../types/chat';
import { buildStatusPlaybackQueue, shouldRestartStatusTrack } from './statusPlayback';

function makeStory(overrides: Partial<StatusStory> & { id: string; uid: string; createdAt: string }): StatusStory {
  return {
    authorName: overrides.uid === 'u1' ? 'Alice' : 'Bob',
    type: 'text',
    text: overrides.id,
    privacy: 'everyone',
    viewerIds: [overrides.uid],
    reactions: {},
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    ...overrides,
  };
}

test('buildStatusPlaybackQueue orders each author slides strictly oldest-first starting from Slide 1', () => {
  const t1 = '2026-01-01T10:00:00.000Z';
  const t2 = '2026-01-01T10:05:00.000Z';
  const t3 = '2026-01-01T10:10:00.000Z';

  // Server gives newest-first order
  const allStories: StatusStory[] = [
    makeStory({ id: 'a3', uid: 'alice', createdAt: t3 }),
    makeStory({ id: 'b2', uid: 'bob', createdAt: '2026-01-01T11:05:00.000Z' }),
    makeStory({ id: 'a1', uid: 'alice', createdAt: t1 }),
    makeStory({ id: 'b1', uid: 'bob', createdAt: '2026-01-01T11:00:00.000Z' }),
    makeStory({ id: 'a2', uid: 'alice', createdAt: t2 }),
  ];

  // User clicks Alice's ring (Slide 1 = a1)
  const queue = buildStatusPlaybackQueue(allStories, allStories[2], 'me');
  assert.equal(queue.initialStoryId, 'a1');
  assert.deepEqual(
    queue.orderedStories.map((s) => s.id),
    ['a1', 'a2', 'a3', 'b1', 'b2'],
  );
});

test('buildStatusPlaybackQueue puts clicked author first even if viewed, then remaining unviewed/viewed contacts', () => {
  const allStories: StatusStory[] = [
    makeStory({ id: 'unviewed_1', uid: 'charlie', createdAt: '2026-01-01T09:00:00.000Z' }),
    makeStory({ id: 'viewed_2', uid: 'bob', createdAt: '2026-01-01T08:05:00.000Z', viewerIds: ['bob', 'me'] }),
    makeStory({ id: 'viewed_1', uid: 'bob', createdAt: '2026-01-01T08:00:00.000Z', viewerIds: ['bob', 'me'] }),
  ];

  const queue = buildStatusPlaybackQueue(allStories, allStories[2], 'me');
  assert.equal(queue.initialStoryId, 'viewed_1');
  assert.deepEqual(
    queue.orderedStories.map((s) => s.id),
    ['viewed_1', 'viewed_2', 'unviewed_1'],
  );
});

test('buildStatusPlaybackQueue plays only own statuses chronologically when opening My Status', () => {
  const allStories: StatusStory[] = [
    makeStory({ id: 'other_1', uid: 'bob', createdAt: '2026-01-01T10:00:00.000Z' }),
    makeStory({ id: 'mine_2', uid: 'me', createdAt: '2026-01-01T09:10:00.000Z' }),
    makeStory({ id: 'mine_1', uid: 'me', createdAt: '2026-01-01T09:00:00.000Z' }),
  ];

  const queue = buildStatusPlaybackQueue(allStories, allStories[2], 'me');
  assert.equal(queue.initialStoryId, 'mine_1');
  assert.deepEqual(
    queue.orderedStories.map((s) => s.id),
    ['mine_1', 'mine_2'],
  );
});

test('shouldRestartStatusTrack keeps continuous playback across sequential slides sharing same song', () => {
  const songA = { id: 'calm_breeze', presetId: 'calm_breeze', title: 'Calm Breeze', artist: 'Relay' };
  const songB = { id: 'lofi_chill', presetId: 'lofi_chill', title: 'Lo-Fi Chill', artist: 'Relay' };

  assert.equal(shouldRestartStatusTrack(songA, { ...songA }), false);
  assert.equal(shouldRestartStatusTrack(songA, songB), true);
  assert.equal(shouldRestartStatusTrack(undefined, songA), true);
  assert.equal(shouldRestartStatusTrack(songA, undefined), true);
});
