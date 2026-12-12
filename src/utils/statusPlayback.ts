import type { StatusMusicTrack, StatusStory } from '../types/chat';

export interface StatusPlaybackQueue {
  orderedStories: StatusStory[];
  initialStoryId: string | null;
}

function parseMs(iso: string | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function isStatusActive(story: StatusStory, nowMs = Date.now()): boolean {
  if (!story.expiresAt) return true;
  const expMs = Date.parse(story.expiresAt);
  if (Number.isNaN(expMs)) return true;
  return expMs > nowMs;
}

/**
 * Builds a deterministic WhatsApp-style chronological playback queue:
 * - Active (non-expired) slides only, deduplicated by id
 * - Every author's slides are strictly ordered oldest -> newest (Slide 1 -> 2 -> ... -> N)
 * - Clicked author plays first; if anchor is a specific slide of that author, start at Slide 1
 *   when opening their ring (group.stories[0]) or at the chosen slide if specified.
 * - If viewing another contact, advances through remaining contacts (unviewed first, then viewed by recency).
 * - If viewing own status, plays only own slides in chronological order.
 */
export function buildStatusPlaybackQueue(
  allStories: StatusStory[],
  anchorStory: StatusStory | null,
  currentUid: string,
  nowMs = Date.now(),
): StatusPlaybackQueue {
  const deduped = new Map<string, StatusStory>();
  for (const item of allStories) {
    if (!item?.id || !isStatusActive(item, nowMs)) continue;
    deduped.set(item.id, item);
  }
  if (anchorStory?.id && isStatusActive(anchorStory, nowMs) && !deduped.has(anchorStory.id)) {
    deduped.set(anchorStory.id, anchorStory);
  }

  const byAuthor = new Map<string, StatusStory[]>();
  for (const st of deduped.values()) {
    const arr = byAuthor.get(st.uid) || [];
    arr.push(st);
    byAuthor.set(st.uid, arr);
  }

  // Sort every author's slides chronologically oldest -> newest
  for (const [, list] of byAuthor.entries()) {
    list.sort((a, b) => {
      const diff = parseMs(a.createdAt) - parseMs(b.createdAt);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
  }

  const anchorUid = anchorStory?.uid || null;
  if (anchorUid && anchorUid === currentUid) {
    const ownSlides = byAuthor.get(currentUid) || (anchorStory ? [anchorStory] : []);
    const startId =
      anchorStory && ownSlides.some((s) => s.id === anchorStory.id)
        ? anchorStory.id
        : ownSlides[0]?.id || null;
    return { orderedStories: ownSlides, initialStoryId: startId };
  }

  const otherGroups: Array<{
    uid: string;
    stories: StatusStory[];
    hasUnviewed: boolean;
    latestMs: number;
  }> = [];

  for (const [uid, stories] of byAuthor.entries()) {
    if (uid === currentUid) continue;
    const hasUnviewed = stories.some((s) => !s.viewerIds?.includes(currentUid));
    const latestMs = stories.reduce((max, s) => Math.max(max, parseMs(s.createdAt)), 0);
    otherGroups.push({ uid, stories, hasUnviewed, latestMs });
  }

  otherGroups.sort((a, b) => {
    if (anchorUid) {
      if (a.uid === anchorUid && b.uid !== anchorUid) return -1;
      if (b.uid === anchorUid && a.uid !== anchorUid) return 1;
    }
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return b.latestMs - a.latestMs;
  });

  const orderedStories: StatusStory[] = [];
  for (const grp of otherGroups) {
    orderedStories.push(...grp.stories);
  }

  if (orderedStories.length === 0 && byAuthor.has(currentUid)) {
    const ownSlides = byAuthor.get(currentUid)!;
    return { orderedStories: ownSlides, initialStoryId: ownSlides[0]?.id || null };
  }

  let initialStoryId: string | null = orderedStories[0]?.id || null;
  if (anchorStory?.id && orderedStories.some((s) => s.id === anchorStory.id)) {
    initialStoryId = anchorStory.id;
  }

  return { orderedStories, initialStoryId };
}

/**
 * Prevents background song restart when consecutive slides share the same song.
 */
export function shouldRestartStatusTrack(
  prevMusic: StatusMusicTrack | undefined,
  nextMusic: StatusMusicTrack | undefined,
): boolean {
  if (!nextMusic) return Boolean(prevMusic);
  if (!prevMusic) return true;
  if (prevMusic.id !== nextMusic.id) return true;
  if ((prevMusic.presetId || '') !== (nextMusic.presetId || '')) return true;
  if ((prevMusic.audioUrl || '') !== (nextMusic.audioUrl || '')) return true;
  return false;
}
