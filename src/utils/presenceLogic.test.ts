import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPresenceRecordOnline,
  markPresenceTabOffline,
  markPresenceTabOnline,
  PRESENCE_TTL_MS,
  resolveConversationForParticipant,
  sweepExpiredPresenceMap,
  type PresenceRecordLike,
} from './presenceLogic';

test('isPresenceRecordOnline respects TTL and rejects stale online flags', () => {
  const base = Date.parse('2026-12-12T10:00:00.000Z');
  const fresh = markPresenceTabOnline(undefined, 'tab1', base);
  assert.equal(isPresenceRecordOnline(fresh, base + 20_000, PRESENCE_TTL_MS), true);
  assert.equal(isPresenceRecordOnline(fresh, base + 46_000, PRESENCE_TTL_MS), false);
  assert.equal(isPresenceRecordOnline(undefined, base), false);
});

test('multi-tab presence keeps user online until all active tabs go offline', () => {
  const t0 = Date.parse('2026-12-12T10:00:00.000Z');
  let rec = markPresenceTabOnline(undefined, 'tabA', t0);
  rec = markPresenceTabOnline(rec, 'tabB', t0 + 5_000);
  assert.equal(isPresenceRecordOnline(rec, t0 + 10_000), true);

  // Closing tabA keeps user online because tabB is still active
  rec = markPresenceTabOffline(rec, 'tabA', t0 + 12_000);
  assert.equal(rec.online, true);
  assert.equal(isPresenceRecordOnline(rec, t0 + 12_000), true);

  // Closing tabB immediately flips user offline
  rec = markPresenceTabOffline(rec, 'tabB', t0 + 15_000);
  assert.equal(rec.online, false);
  assert.equal(isPresenceRecordOnline(rec, t0 + 15_000), false);
});

test('sweepExpiredPresenceMap transitions stale connections to offline', () => {
  const t0 = Date.parse('2026-12-12T10:00:00.000Z');
  const map = new Map<string, PresenceRecordLike>();
  map.set('u1', markPresenceTabOnline(undefined, 'tab1', t0));
  map.set('u2', markPresenceTabOnline(undefined, 'tab1', t0 + 40_000));

  const transitions = sweepExpiredPresenceRecordsSafe(map, t0 + 50_000);
  assert.equal(transitions.length, 1);
  assert.equal(transitions[0].uid, 'u1');
  assert.equal(map.get('u1')?.online, false);
  assert.equal(map.get('u2')?.online, true);
});

function sweepExpiredPresenceRecordsSafe(map: Map<string, PresenceRecordLike>, nowMs: number) {
  return sweepExpiredPresenceMap(map, nowMs, PRESENCE_TTL_MS);
}

test('resolveConversationForParticipant handles canonical and reversed DM keys while enforcing participant check', () => {
  const conversations = {
    a_b: { participantIds: ['a', 'b'] },
    grp_123: { participantIds: ['a', 'c'] },
  };
  assert.ok(resolveConversationForParticipant(conversations, 'a_b', 'a'));
  assert.ok(resolveConversationForParticipant(conversations, 'b_a', 'b'));
  assert.equal(resolveConversationForParticipant(conversations, 'a_b', 'c'), null);
  assert.ok(resolveConversationForParticipant(conversations, 'grp_123', 'c'));
  assert.equal(resolveConversationForParticipant(conversations, 'grp_123', 'b'), null);
});
