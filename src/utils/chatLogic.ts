export type PrivacyMode = 'public' | 'private';

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'code'
  | 'archive'
  | 'document'
  | 'other';

export type ChatFolder =
  | 'all'
  | 'personal'
  | 'groups'
  | 'unread'
  | 'favorites'
  | 'pinned'
  | 'archived';

export const UNIQUE_CODE_REGEX = /^[0-9]{10}$/;
export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidUniqueCode(code: string): boolean {
  return UNIQUE_CODE_REGEX.test(code.trim());
}

export function normalizeCodeInput(input: string): string {
  return input.replace(/\D/g, '').slice(0, 10);
}

export function formatCodeSpaced(code: string): string {
  const digits = normalizeCodeInput(code);
  if (digits.length !== 10) return digits;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
}

/**
 * Generates a 10-digit code as a string, preserving leading zeros (0000000000 - 9999999999).
 */
export function generateUniqueCode(randomSource?: () => number): string {
  const getDigit = (): number => {
    if (randomSource) {
      return Math.floor(randomSource() * 10);
    }
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      globalThis.crypto.getRandomValues(arr);
      return arr[0] % 10;
    }
    return Math.floor(Math.random() * 10);
  };

  let code = '';
  for (let i = 0; i < 10; i += 1) {
    code += String(getDigit());
  }
  return code;
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

export function validateUsername(username: string): string | null {
  const clean = username.trim().replace(/^@+/, '').toLowerCase();
  if (!clean) return null; // Optional unless explicitly required
  if (!USERNAME_REGEX.test(clean)) {
    return 'Username must be 3–24 characters using lowercase letters, numbers, or underscores.';
  }
  return null;
}

export function isValidEmailFormat(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function getConversationId(uidA: string, uidB: string): string {
  if (!uidA || !uidB || uidA === uidB) {
    throw new Error('Conversation requires two distinct user IDs');
  }
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function resolveInitialConversationStatus(
  targetPrivacy: PrivacyMode,
): 'active' | 'pending' {
  return targetPrivacy === 'public' ? 'active' : 'pending';
}

export function categorizeFile(mimeType: string, fileName: string): FileCategory {
  const mime = (mimeType || '').toLowerCase();
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';

  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf' || ext === '.pdf') return 'pdf';
  if (['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2'].includes(ext)) return 'archive';
  if (
    [
      '.js',
      '.ts',
      '.tsx',
      '.jsx',
      '.py',
      '.json',
      '.css',
      '.html',
      '.md',
      '.sql',
      '.java',
      '.go',
      '.rs',
      '.cpp',
      '.c',
      '.sh',
      '.yml',
      '.yaml',
    ].includes(ext)
  ) {
    return 'code';
  }
  if (
    [
      '.doc',
      '.docx',
      '.xls',
      '.xlsx',
      '.ppt',
      '.pptx',
      '.txt',
      '.csv',
      '.rtf',
    ].includes(ext)
  ) {
    return 'document';
  }
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function clampPayloadString(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

export function validateNickname(nickname: string): string | null {
  const trimmed = nickname.trim();
  if (trimmed.length < 2) return 'Nickname must be at least 2 characters.';
  if (trimmed.length > 32) return 'Nickname must be 32 characters or fewer.';
  return null;
}

export function buildQrPayload(code: string, nickname?: string): string {
  const normalized = normalizeCodeInput(code);
  const params = new URLSearchParams({ code: normalized });
  if (nickname) params.set('name', nickname.slice(0, 32));
  return `relay://user?${params.toString()}`;
}

export function parseQrPayload(raw: string): string | null {
  const trimmed = raw.trim();
  if (isValidUniqueCode(trimmed)) {
    return trimmed;
  }
  const stripped = trimmed.replace(/[-\s]/g, '');
  if (isValidUniqueCode(stripped)) {
    return stripped;
  }
  try {
    const normalizedUrl = trimmed.startsWith('relay://')
      ? trimmed.replace('relay://', 'https://relay.app/')
      : trimmed;
    const url = new URL(normalizedUrl);
    const codeParam = url.searchParams.get('code') || url.searchParams.get('u');
    if (codeParam) {
      const digits = normalizeCodeInput(codeParam);
      if (isValidUniqueCode(digits)) return digits;
    }
  } catch {
    // Fallback to regex extraction
  }
  const match = trimmed.match(/(?:^|\D)([0-9]{10})(?:\D|$)/);
  return match ? match[1] : null;
}

export function computeExpirationIso(hours: number, baseMs = Date.now()): string | undefined {
  if (!Number.isFinite(hours) || hours <= 0) return undefined;
  return new Date(baseMs + hours * 3600 * 1000).toISOString();
}

export function isExpiredTimestamp(expiresAt: unknown, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  let ms = 0;
  if (typeof expiresAt === 'string') {
    ms = Date.parse(expiresAt);
  } else if (typeof expiresAt === 'number') {
    ms = expiresAt;
  } else if (typeof expiresAt === 'object' && expiresAt !== null && 'toMillis' in expiresAt) {
    ms = (expiresAt as { toMillis: () => number }).toMillis();
  }
  return Number.isFinite(ms) && ms > 0 && ms <= nowMs;
}

export type InChatMessageFilter = 'all' | 'media' | 'links' | 'starred';

export interface StatusMusicData {
  id: string;
  title: string;
  artist: string;
  presetId?: string;
  audioUrl?: string;
  durationSec?: number;
}

export interface StoryAuthorGroup {
  uid: string;
  authorName: string;
  authorAvatar?: string;
  stories: Array<{
    id: string;
    uid: string;
    authorName: string;
    authorAvatar?: string;
    type: 'text' | 'image' | 'video';
    text: string;
    bgColor?: string;
    mediaUrl?: string;
    music?: StatusMusicData;
    batchId?: string;
    privacy: 'everyone' | 'friends';
    viewerIds: string[];
    reactions: Record<string, string[]>;
    expiresAt: string;
    createdAt: string;
  }>;
  hasUnviewed: boolean;
  latestAt: string;
}

const LINK_DETECTION_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/i;

export function messageMatchesInChatFilter<
  T extends {
    type: string;
    text?: string;
    fileName?: string;
    starredBy?: string[];
  },
>(msg: T, currentUid: string, filter: InChatMessageFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'media') return msg.type === 'file' || msg.type === 'voice';
  if (filter === 'starred') return Boolean(msg.starredBy?.includes(currentUid));
  if (filter === 'links') return LINK_DETECTION_REGEX.test(msg.text || '');
  return true;
}

export function getSearchMatchMessageIds<
  T extends {
    id: string;
    text?: string;
    fileName?: string;
    deletedForEveryone?: boolean;
  },
>(messages: T[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return messages
    .filter((m) => {
      if (m.deletedForEveryone) return false;
      return (
        (m.text || '').toLowerCase().includes(q) ||
        (m.fileName || '').toLowerCase().includes(q)
      );
    })
    .map((m) => m.id);
}

export function getNextSearchMatchIndex(
  currentIndex: number,
  total: number,
  direction: 'next' | 'prev',
): number {
  if (total <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= total) {
    return direction === 'next' ? 0 : total - 1;
  }
  return direction === 'next'
    ? (currentIndex + 1) % total
    : (currentIndex - 1 + total) % total;
}

export function groupStatusesByAuthor<
  T extends {
    id: string;
    uid: string;
    authorName: string;
    authorAvatar?: string;
    type: 'text' | 'image' | 'video';
    text: string;
    bgColor?: string;
    mediaUrl?: string;
    music?: StatusMusicData;
    batchId?: string;
    privacy: 'everyone' | 'friends';
    viewerIds: string[];
    reactions: Record<string, string[]>;
    expiresAt: string;
    createdAt: string;
  },
>(
  stories: T[],
  currentUid: string,
  nowMs = Date.now(),
): {
  ownGroup: StoryAuthorGroup | null;
  recentGroups: StoryAuthorGroup[];
  viewedGroups: StoryAuthorGroup[];
} {
  const active = stories.filter((s) => !isExpiredTimestamp(s.expiresAt, nowMs));
  const map = new Map<string, StoryAuthorGroup>();

  for (const st of active) {
    const existing = map.get(st.uid);
    const unviewed = st.uid !== currentUid && !st.viewerIds.includes(currentUid);
    if (!existing) {
      map.set(st.uid, {
        uid: st.uid,
        authorName: st.authorName,
        authorAvatar: st.authorAvatar,
        stories: [st],
        hasUnviewed: unviewed,
        latestAt: st.createdAt,
      });
    } else {
      existing.stories.push(st);
      if (unviewed) existing.hasUnviewed = true;
      if (st.createdAt > existing.latestAt) existing.latestAt = st.createdAt;
    }
  }

  let ownGroup: StoryAuthorGroup | null = null;
  const recentGroups: StoryAuthorGroup[] = [];
  const viewedGroups: StoryAuthorGroup[] = [];

  for (const group of map.values()) {
    group.stories.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    if (group.uid === currentUid) {
      ownGroup = group;
    } else if (group.hasUnviewed) {
      recentGroups.push(group);
    } else {
      viewedGroups.push(group);
    }
  }

  recentGroups.sort((a, b) => (a.latestAt < b.latestAt ? 1 : -1));
  viewedGroups.sort((a, b) => (a.latestAt < b.latestAt ? 1 : -1));

  return { ownGroup, recentGroups, viewedGroups };
}

export interface SearchableDirectoryItem {
  uid: string;
  code: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  privacy: PrivacyMode;
  bio?: string;
  isGuest?: boolean;
  suspended?: boolean;
}

export function searchAndRankDirectoryEntries<T extends SearchableDirectoryItem>(
  entries: T[],
  rawQuery: string,
  currentUid?: string,
  limit = 20,
): T[] {
  const trimmed = rawQuery.trim();
  const textQ = trimmed.replace(/^@+/, '').toLowerCase();
  const digitsQ = trimmed.replace(/\D/g, '');

  const seenUids = new Set<string>();
  const eligible: T[] = [];
  for (const entry of entries) {
    if (!entry || entry.suspended) continue;
    if (currentUid && entry.uid === currentUid) continue;
    if (seenUids.has(entry.uid)) continue;
    seenUids.add(entry.uid);
    eligible.push(entry);
  }

  if (!textQ && !digitsQ) {
    return eligible.slice(0, limit);
  }

  const scored: { entry: T; score: number }[] = [];
  for (const entry of eligible) {
    const code = entry.code || '';
    const uname = (entry.username || '').toLowerCase();
    const nick = (entry.nickname || '').toLowerCase();

    let score = 0;
    if (digitsQ.length > 0) {
      if (code === digitsQ) score = Math.max(score, 100);
      else if (code.startsWith(digitsQ)) score = Math.max(score, 85);
      else if (code.includes(digitsQ)) score = Math.max(score, 65);
    }
    if (textQ.length > 0) {
      if (uname && uname === textQ) score = Math.max(score, 95);
      else if (uname && uname.startsWith(textQ)) score = Math.max(score, 80);
      else if (nick.startsWith(textQ)) score = Math.max(score, 75);
      else if (uname && uname.includes(textQ)) score = Math.max(score, 60);
      else if (nick.includes(textQ)) score = Math.max(score, 50);
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.nickname.localeCompare(b.entry.nickname);
  });

  return scored.slice(0, limit).map((s) => s.entry);
}

/**
 * Strictly returns 'sent' (1 tick) until another participant reads/sees the message,
 * at which point it returns 'read' (blue double tick).
 */
export function getMessageTickStatus(
  readBy: string[] | undefined,
  senderUid: string,
): 'sent' | 'read' {
  if (!Array.isArray(readBy) || readBy.length === 0) return 'sent';
  return readBy.some((u) => Boolean(u) && u !== senderUid) ? 'read' : 'sent';
}

export function getLastMessageTickStatus(
  lastMessageReadBy: string[] | undefined,
  lastMessageSenderId: string | undefined,
  currentUid: string,
): 'none' | 'sent' | 'read' {
  if (!lastMessageSenderId || lastMessageSenderId !== currentUid) return 'none';
  return getMessageTickStatus(lastMessageReadBy, currentUid);
}

export function validateBatchFiles(
  files: ReadonlyArray<{ name: string; size: number }>,
  maxBytes: number,
): { acceptedIndices: number[]; rejectedNames: string[] } {
  const acceptedIndices: number[] = [];
  const rejectedNames: string[] = [];
  files.forEach((f, idx) => {
    if (f.size > maxBytes) {
      rejectedNames.push(f.name);
    } else {
      acceptedIndices.push(idx);
    }
  });
  return { acceptedIndices, rejectedNames };
}

export type DirectoryQueryMode = 'empty' | 'partial_code' | 'full_code' | 'text';

export interface ClassifiedDirectoryQuery {
  mode: DirectoryQueryMode;
  digits: string;
  cleanText: string;
}

/**
 * Classifies directory search input so numeric codes do NOT produce partial suggestions
 * until all 10 digits are entered, whereas @username / name queries stream live suggestions.
 */
export function classifyDirectoryQuery(rawQuery: string): ClassifiedDirectoryQuery {
  const cleaned = (rawQuery || '')
    .replace(/[\u200B-\u200F\uFEFF\u00A0]/g, ' ')
    .trim();
  if (!cleaned) {
    return { mode: 'empty', digits: '', cleanText: '' };
  }
  const isNumericOnly = /^[0-9\s\-–—.()]+$/.test(cleaned);
  const digits = cleaned.replace(/\D/g, '');
  if (isNumericOnly && digits.length > 0) {
    return {
      mode: digits.length === 10 ? 'full_code' : 'partial_code',
      digits,
      cleanText: '',
    };
  }
  return {
    mode: 'text',
    digits,
    cleanText: cleaned.replace(/^@+/, '').toLowerCase(),
  };
}

/**
 * Ranks directory users while enforcing strict 10-digit code lookup (no partial numeric suggestions)
 * and rich autocomplete suggestions for @username and display names.
 */
export function strictSearchDirectoryEntries<T extends SearchableDirectoryItem>(
  entries: T[],
  rawQuery: string,
  currentUid?: string,
  limit = 50,
): T[] {
  const classified = classifyDirectoryQuery(rawQuery);
  if (classified.mode === 'partial_code') {
    return [];
  }
  if (classified.mode === 'full_code') {
    const seen = new Set<string>();
    const hits: T[] = [];
    for (const entry of entries) {
      if (!entry || entry.suspended) continue;
      if (currentUid && entry.uid === currentUid) continue;
      if (seen.has(entry.uid)) continue;
      seen.add(entry.uid);
      if (normalizeCodeInput(entry.code || '') === classified.digits) {
        hits.push(entry);
      }
    }
    return hits.slice(0, limit);
  }
  return searchAndRankDirectoryEntries(entries, rawQuery, currentUid, limit);
}

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;

export function isPlaceholderPresetAvatar(url: unknown): boolean {
  if (typeof url !== 'string') return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  return (
    trimmed.includes('/avatar_preset_') ||
    trimmed.startsWith('/src/assets/images/avatar_preset_')
  );
}

/**
 * Validates and preserves custom uploaded avatars (both stored /api/storage/file URLs,
 * https URLs, local presets, and resized data:image base64 URIs up to 512 KB) without
 * corrupting base64 payloads via short truncation.
 */
export function sanitizeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed.length <= 524288 ? trimmed : '';
  }
  if (trimmed.startsWith('data:')) {
    return '';
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 2048);
  }
  if (trimmed.startsWith('blob:')) {
    return trimmed.slice(0, 2048);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 2048);
    }
  } catch {
    return '';
  }
  return '';
}

export interface PeerProfileLike {
  uid: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  uniqueCode: string;
  privacy: PrivacyMode;
  bio: string;
  isGuest?: boolean;
  suspended?: boolean;
}

/**
 * Merges incoming peer profiles while preferring non-placeholder uploaded avatars over
 * empty or default preset placeholders when two copies of the same profile arrive out of order.
 */
export function mergePeerProfilesMap<T extends PeerProfileLike>(
  existing: Record<string, T>,
  incoming: Record<string, T> | null | undefined,
): Record<string, T> {
  if (!incoming) return existing;
  const entries = Object.entries(incoming);
  if (entries.length === 0) return existing;

  const next = { ...existing };
  for (const [uidKey, rawItem] of entries) {
    const uid = rawItem?.uid || uidKey;
    if (!uid || !rawItem) continue;
    const prev = next[uid];
    if (!prev) {
      next[uid] = rawItem;
      continue;
    }
    const incomingAvatar = sanitizeAvatarUrl(rawItem.avatarUrl);
    const prevAvatar = sanitizeAvatarUrl(prev.avatarUrl);
    const resolvedAvatar =
      incomingAvatar && (!isPlaceholderPresetAvatar(incomingAvatar) || !prevAvatar)
        ? incomingAvatar
        : prevAvatar || incomingAvatar;
    next[uid] = {
      ...prev,
      ...rawItem,
      avatarUrl: resolvedAvatar,
    };
  }
  return next;
}

/**
 * Formats WhatsApp-style conversation date divider labels: 'Today', 'Yesterday', or 'Dec 7, 2026'.
 */
export function formatMessageDateLabel(isoDate: string, nowMs = Date.now()): string {
  const parsedMs = Date.parse(isoDate);
  if (!Number.isFinite(parsedMs)) return '';
  const msgDate = new Date(parsedMs);
  const nowDate = new Date(nowMs);

  const msgDay = new Date(msgDate.getFullYear(), msgDate.getMonth(), msgDate.getDate()).getTime();
  const todayDay = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const diffDays = Math.round((todayDay - msgDay) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return msgDate.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export interface DisplayNameCandidate {
  nickname?: string | null;
  username?: string | null;
  uniqueCode?: string | null;
  code?: string | null;
}

/**
 * Always resolves the person's display name (nickname) first — whether or not they have a username —
 * falling back to @username and then spaced 10-digit code only when nickname is missing.
 */
export function getDisplayName(
  person: DisplayNameCandidate | null | undefined,
  fallback = 'Binary Messenger User',
): string {
  if (!person) return fallback;
  const nick = (person.nickname || '').trim();
  if (nick) return nick;
  const uname = (person.username || '').trim().replace(/^@+/, '');
  if (uname) return `@${uname}`;
  const rawCode = person.uniqueCode || person.code || '';
  const digits = normalizeCodeInput(rawCode);
  if (digits.length === 10) return formatCodeSpaced(digits);
  if (rawCode.trim()) return rawCode.trim();
  return fallback;
}

export type DetailedTickStatus = 'sending' | 'failed' | 'sent' | 'read';

/**
 * Distinguishes optimistic in-flight sending ('sending'), failed ('failed'),
 * server-confirmed 1-tick ('sent'), and recipient-viewed blue double tick ('read').
 */
export function getDetailedMessageTickStatus(
  msg: { localStatus?: 'sending' | 'sent' | 'failed'; readBy?: string[] },
  senderUid: string,
): DetailedTickStatus {
  if (msg.localStatus === 'sending') return 'sending';
  if (msg.localStatus === 'failed') return 'failed';
  return getMessageTickStatus(msg.readBy, senderUid);
}

/**
 * Separates staged attachments so 2+ images combine into one WhatsApp-style album message,
 * while a single image or non-image files (videos, PDFs, docs) send individually.
 */
export function partitionPendingAttachments<T extends { category: string }>(
  items: T[],
): { imageAlbum: T[] | null; singleItems: T[] } {
  const images = items.filter((item) => item.category === 'image');
  const others = items.filter((item) => item.category !== 'image');
  if (images.length >= 2) {
    return { imageAlbum: images, singleItems: others };
  }
  return { imageAlbum: null, singleItems: items };
}

export interface AlbumGridLayout {
  visibleCount: number;
  overflowCount: number;
  cols: 2;
}

/**
 * Computes WhatsApp-style photo album collage counts:
 * - 2-4 images: display all 2-4 tiles cleanly with overflowCount = 0
 * - 5+ images (e.g. 7): display 4 tiles where the first 3 are clear and the 4th shows +{count - 3} (+4 for 7 images)
 */
export function getAlbumGridLayout(totalCount: number): AlbumGridLayout {
  if (totalCount <= 4) {
    return {
      visibleCount: Math.max(0, totalCount),
      overflowCount: 0,
      cols: 2,
    };
  }
  return {
    visibleCount: 4,
    overflowCount: totalCount - 3,
    cols: 2,
  };
}
