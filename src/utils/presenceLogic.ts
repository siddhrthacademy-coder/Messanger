export const PRESENCE_TTL_MS = 45_000;

export interface PresenceRecordLike {
  online: boolean;
  lastSeen: string;
  tabs?: Record<string, number>;
  typingIn?: string;
  typingAt?: number;
}

export function isPresenceRecordOnline(
  record: PresenceRecordLike | undefined | null,
  nowMs = Date.now(),
  ttlMs = PRESENCE_TTL_MS,
): boolean {
  if (!record || !record.online) return false;
  const lastSeenMs = Date.parse(record.lastSeen || '');
  if (!Number.isFinite(lastSeenMs)) return false;
  if (nowMs - lastSeenMs > ttlMs) return false;

  if (record.tabs && Object.keys(record.tabs).length > 0) {
    return Object.values(record.tabs).some(
      (ts) => Number.isFinite(ts) && nowMs - ts <= ttlMs,
    );
  }
  return true;
}

export function markPresenceTabOnline(
  prev: PresenceRecordLike | undefined,
  tabId: string,
  nowMs = Date.now(),
  ttlMs = PRESENCE_TTL_MS,
): PresenceRecordLike {
  const cleanTab = (tabId || 'default').trim() || 'default';
  const nextTabs: Record<string, number> = {};
  if (prev?.tabs) {
    for (const [k, ts] of Object.entries(prev.tabs)) {
      if (Number.isFinite(ts) && nowMs - ts <= ttlMs) {
        nextTabs[k] = ts;
      }
    }
  }
  nextTabs[cleanTab] = nowMs;

  return {
    ...prev,
    online: true,
    lastSeen: new Date(nowMs).toISOString(),
    tabs: nextTabs,
  };
}

export function markPresenceTabOffline(
  prev: PresenceRecordLike | undefined,
  tabId: string,
  nowMs = Date.now(),
  ttlMs = PRESENCE_TTL_MS,
): PresenceRecordLike {
  const cleanTab = (tabId || 'default').trim() || 'default';
  const remainingTabs: Record<string, number> = {};
  if (prev?.tabs) {
    for (const [k, ts] of Object.entries(prev.tabs)) {
      if (k === cleanTab) continue;
      if (Number.isFinite(ts) && nowMs - ts <= ttlMs) {
        remainingTabs[k] = ts;
      }
    }
  }
  const hasOtherActiveTab = Object.keys(remainingTabs).length > 0;
  return {
    ...prev,
    online: hasOtherActiveTab,
    lastSeen: hasOtherActiveTab && prev?.lastSeen ? prev.lastSeen : new Date(nowMs).toISOString(),
    tabs: remainingTabs,
    ...(hasOtherActiveTab ? {} : { typingIn: undefined, typingAt: undefined }),
  };
}

export function sweepExpiredPresenceMap<T extends PresenceRecordLike>(
  map: Map<string, T>,
  nowMs = Date.now(),
  ttlMs = PRESENCE_TTL_MS,
): Array<{ uid: string; lastSeen: string }> {
  const transitioned: Array<{ uid: string; lastSeen: string }> = [];
  for (const [uid, rec] of map.entries()) {
    if (!rec.online) continue;
    if (!isPresenceRecordOnline(rec, nowMs, ttlMs)) {
      const nextLastSeen = rec.lastSeen || new Date(nowMs).toISOString();
      map.set(uid, {
        ...rec,
        online: false,
        lastSeen: nextLastSeen,
        tabs: {},
        typingIn: undefined,
        typingAt: undefined,
      });
      transitioned.push({ uid, lastSeen: nextLastSeen });
    }
  }
  return transitioned;
}

export function resolveConversationForParticipant<T extends { participantIds: string[] }>(
  conversations: Record<string, T>,
  requestedId: string,
  uid: string,
): T | null {
  if (!requestedId || !uid) return null;
  const direct = conversations[requestedId];
  if (direct && direct.participantIds.includes(uid)) {
    return direct;
  }

  // Fallback for non-canonical DM ordering (e.g. uidB_uidA when stored at uidA_uidB)
  if (!requestedId.startsWith('grp_') && requestedId.includes(`${uid}_`)) {
    const peer = requestedId.slice(`${uid}_`.length);
    if (peer) {
      const canonical = uid < peer ? `${uid}_${peer}` : `${peer}_${uid}`;
      const match = conversations[canonical];
      if (match && match.participantIds.includes(uid)) {
        return match;
      }
    }
  }
  if (!requestedId.startsWith('grp_') && requestedId.endsWith(`_${uid}`)) {
    const peer = requestedId.slice(0, requestedId.length - `_${uid}`.length);
    if (peer) {
      const canonical = uid < peer ? `${uid}_${peer}` : `${peer}_${uid}`;
      const match = conversations[canonical];
      if (match && match.participantIds.includes(uid)) {
        return match;
      }
    }
  }
  return null;
}
