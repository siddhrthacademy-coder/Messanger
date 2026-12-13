import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import {
  ADMIN_OWNER_EMAIL,
  hasSupabaseServiceRole,
  isSupabaseServerConfigured,
  supabaseAdmin,
  verifySupabaseJwt,
} from './src/lib/supabase-admin.ts';
import { buildMeteredIceServers, DEFAULT_STUN_SERVERS } from './src/utils/iceConfig.ts';
import {
  classifyDirectoryQuery,
  isPlaceholderPresetAvatar,
  normalizeCodeInput,
  sanitizeAvatarUrl,
  strictSearchDirectoryEntries,
  type SearchableDirectoryItem,
} from './src/utils/chatLogic.ts';
import {
  defaultBusinessAutomation,
  evaluateBusinessAutoReply,
  sanitizeBusinessAutomation,
  sanitizeBusinessProfile,
} from './src/utils/businessLogic.ts';
import {
  isPresenceRecordOnline,
  markPresenceTabOffline,
  markPresenceTabOnline,
  PRESENCE_TTL_MS,
  resolveConversationForParticipant,
  sweepExpiredPresenceMap,
  type PresenceRecordLike,
} from './src/utils/presenceLogic.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  resolvePublicBaseUrl,
} from './src/utils/seoLogic.ts';
import type { BusinessAutomationSettings, BusinessProfile } from './src/types/chat.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), 'storage_uploads');
const INDEX_FILE = path.resolve(UPLOAD_DIR, 'index.json');
const RELAY_DB_FILE = path.resolve(UPLOAD_DIR, 'relay_db.json');
const SECRET_FILE = path.resolve(UPLOAD_DIR, '.session_secret');
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per file

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(INDEX_FILE)) {
  fs.writeFileSync(INDEX_FILE, JSON.stringify({ files: [] }, null, 2), 'utf-8');
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf-8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600, encoding: 'utf-8' });
  return generated;
}

const SESSION_SECRET = getSessionSecret();

export interface StoredFileMeta {
  id: string;
  ownerUid: string;
  originalName: string;
  mimeType: string;
  size: number;
  category: string;
  url: string;
  createdAt: string;
}

export interface PrivacySettings {
  lastSeenVisibility: 'everyone' | 'friends' | 'nobody';
  onlineVisibility: 'everyone' | 'friends' | 'nobody';
  photoVisibility: 'everyone' | 'friends' | 'nobody';
  bioVisibility: 'everyone' | 'friends' | 'nobody';
  readReceipts: boolean;
  allowFriendRequests: boolean;
}

export interface RingtoneSetting {
  id: string;
  title: string;
  presetId?: string;
  audioUrl?: string;
  fileName?: string;
}

export interface UserSettings {
  theme: 'light' | 'dark' | 'system';
  accentColor: 'teal' | 'indigo' | 'rose' | 'amber' | 'emerald';
  chatWallpaper: 'clean' | 'grid' | 'warm' | 'slate';
  fontSize: 'sm' | 'md' | 'lg';
  notificationsEnabled: boolean;
  notificationSound: boolean;
  desktopNotifications: boolean;
  callRingbackEnabled?: boolean;
  ringtone?: RingtoneSetting;
  privacy: PrivacySettings;
  businessTools?: BusinessAutomationSettings;
}

export interface RelayProfile {
  uid: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  uniqueCode: string;
  privacy: 'public' | 'private';
  bio: string;
  isGuest?: boolean;
  suspended?: boolean;
  privacySettings?: PrivacySettings;
  businessProfile?: BusinessProfile;
  createdAt: string;
  updatedAt: string;
}

export interface RelayPrivateUser {
  uid: string;
  email: string;
  isGuest: boolean;
  authProvider?: 'guest' | 'email' | 'supabase';
  passwordHash?: string;
  settings: UserSettings;
  activeSessions: { id: string; label: string; lastActiveAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface DirectoryEntry {
  code: string;
  uid: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  privacy: 'public' | 'private';
  isGuest?: boolean;
  suspended?: boolean;
  businessProfile?: BusinessProfile;
  createdAt: string;
  updatedAt: string;
}

export interface FriendRequestRecord {
  id: string;
  fromUid: string;
  toUid: string;
  participantIds: string[];
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

export interface FriendshipRecord {
  id: string;
  participantIds: string[];
  createdAt: string;
}

export interface BlockRecord {
  id: string;
  blockerUid: string;
  blockedUid: string;
  createdAt: string;
}

export interface RelayConversation {
  conversationId: string;
  isGroup?: boolean;
  participantIds: string[];
  requesterId: string;
  recipientId: string;
  status: 'active' | 'pending' | 'declined';
  lastMessageText: string;
  lastMessageType: 'text' | 'file' | 'voice' | 'call_log' | 'request' | 'system';
  lastMessageSenderId: string;
  lastMessageReadBy?: string[];
  lastMessageAt: string;
  groupName?: string;
  groupDescription?: string;
  groupAvatar?: string;
  groupAdminIds?: string[];
  groupModeratorIds?: string[];
  inviteCode?: string;
  pinnedBy?: string[];
  archivedBy?: string[];
  mutedBy?: string[];
  favoritedBy?: string[];
  labelsByUser?: Record<string, string[]>;
  disappearingHours?: number;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  unreadCounts?: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface RelayMessageAttachment {
  fileId?: string;
  fileName: string;
  fileSize?: number;
  fileMime?: string;
  fileUrl: string;
}

export interface RelayMessage {
  id: string;
  senderId: string;
  type: 'text' | 'file' | 'voice' | 'call_log' | 'system';
  text: string;
  clientMsgId?: string;
  fileId?: string;
  fileName?: string;
  fileSize?: number;
  fileMime?: string;
  fileUrl?: string;
  attachments?: RelayMessageAttachment[];
  voiceDurationSec?: number;
  callMode?: 'audio' | 'video';
  callDurationSec?: number;
  replyToId?: string;
  replyToText?: string;
  replyToSenderName?: string;
  forwardedFrom?: string;
  edited?: boolean;
  deletedForEveryone?: boolean;
  hiddenFor?: string[];
  starredBy?: string[];
  reactions?: Record<string, string[]>;
  readBy?: string[];
  deliveredTo?: string[];
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RelayStatusMusic {
  id: string;
  title: string;
  artist: string;
  presetId?: string;
  audioUrl?: string;
  durationSec?: number;
}

export interface RelayStatus {
  id: string;
  uid: string;
  authorName: string;
  authorAvatar?: string;
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor?: string;
  mediaUrl?: string;
  music?: RelayStatusMusic;
  batchId?: string;
  privacy: 'everyone' | 'friends';
  viewerIds: string[];
  reactions: Record<string, string[]>;
  expiresAt: string;
  createdAt: string;
}

export interface RelayCallSession {
  id: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  participantIds: string[];
  mode: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'declined' | 'ended' | 'missed';
  offer: { type: 'offer'; sdp: string };
  answer?: { type: 'answer'; sdp: string };
  durationSec?: number;
  createdAt: string;
  updatedAt: string;
}

export interface RelayReport {
  id: string;
  reporterUid: string;
  targetUid: string;
  targetConversationId?: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: string;
  updatedAt: string;
}

export interface RelayAnnouncement {
  id: string;
  title: string;
  message: string;
  createdBy: string;
  active: boolean;
  createdAt: string;
}

interface RelayDatabase {
  profiles: Record<string, RelayProfile>;
  privateUsers: Record<string, RelayPrivateUser>;
  codeDirectory: Record<string, DirectoryEntry>;
  usernameDirectory: Record<string, { username: string; uid: string; code: string; createdAt: string }>;
  pendingCodeReservations: Record<string, { code: string; uid: string; reservedAt: string }>;
  friendRequests: Record<string, FriendRequestRecord>;
  friendships: Record<string, FriendshipRecord>;
  blocks: Record<string, BlockRecord>;
  conversations: Record<string, RelayConversation>;
  messages: Record<string, RelayMessage[]>;
  statuses: Record<string, RelayStatus>;
  calls: Record<string, RelayCallSession>;
  callCandidates: Record<string, { offer: unknown[]; answer: unknown[] }>;
  reports: Record<string, RelayReport>;
  announcements: RelayAnnouncement[];
}

function defaultUserSettings(): UserSettings {
  return {
    theme: 'light',
    accentColor: 'teal',
    chatWallpaper: 'clean',
    fontSize: 'md',
    notificationsEnabled: true,
    notificationSound: true,
    desktopNotifications: false,
    callRingbackEnabled: true,
    ringtone: {
      id: 'classic_ghanti',
      presetId: 'classic_ghanti',
      title: 'Classic Bell (Ghanti)',
    },
    privacy: {
      lastSeenVisibility: 'everyone',
      onlineVisibility: 'everyone',
      photoVisibility: 'everyone',
      bioVisibility: 'everyone',
      readReceipts: true,
      allowFriendRequests: true,
    },
    businessTools: defaultBusinessAutomation(),
  };
}

function mergeResolvedUserSettings(raw?: Partial<UserSettings> | null): UserSettings {
  const base = defaultUserSettings();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    ringtone: raw.ringtone || base.ringtone,
    privacy: { ...base.privacy, ...(raw.privacy || {}) },
    businessTools: {
      ...defaultBusinessAutomation(),
      ...(raw.businessTools || {}),
    },
  };
}

function emptyRelayDb(): RelayDatabase {
  return {
    profiles: {},
    privateUsers: {},
    codeDirectory: {},
    usernameDirectory: {},
    pendingCodeReservations: {},
    friendRequests: {},
    friendships: {},
    blocks: {},
    conversations: {},
    messages: {},
    statuses: {},
    calls: {},
    callCandidates: {},
    reports: {},
    announcements: [],
  };
}

function reconcileRelayDirectoryIndexes(db: RelayDatabase): boolean {
  let dirty = false;
  // Clean stale codeDirectory entries pointing to missing profiles or outdated codes
  for (const [codeKey, dirEntry] of Object.entries(db.codeDirectory)) {
    const prof = dirEntry?.uid ? db.profiles[dirEntry.uid] : undefined;
    const cleanCode = normalizeCodeInput(codeKey);
    if (!prof || normalizeCodeInput(prof.uniqueCode) !== cleanCode) {
      delete db.codeDirectory[codeKey];
      dirty = true;
    }
  }
  // Clean stale usernameDirectory entries pointing to missing profiles or outdated usernames
  for (const [uKey, uEntry] of Object.entries(db.usernameDirectory)) {
    const prof = uEntry?.uid ? db.profiles[uEntry.uid] : undefined;
    if (!prof || prof.username !== uKey) {
      delete db.usernameDirectory[uKey];
      dirty = true;
    }
  }
  // Ensure every profile is indexed in codeDirectory & usernameDirectory
  for (const prof of Object.values(db.profiles)) {
    if (!prof?.uid) continue;
    const normCode = normalizeCodeInput(prof.uniqueCode || '');
    if (normCode.length === 10) {
      if (prof.uniqueCode !== normCode) {
        prof.uniqueCode = normCode;
        dirty = true;
      }
      const existingDir = db.codeDirectory[normCode];
      const existingBizEnabled = Boolean(existingDir?.businessProfile?.enabled);
      const profBizEnabled = Boolean(prof.businessProfile?.enabled);
      if (
        !existingDir ||
        existingDir.uid !== prof.uid ||
        existingDir.nickname !== prof.nickname ||
        existingDir.avatarUrl !== prof.avatarUrl ||
        existingDir.username !== prof.username ||
        existingDir.privacy !== prof.privacy ||
        Boolean(existingDir.suspended) !== Boolean(prof.suspended) ||
        existingBizEnabled !== profBizEnabled ||
        Boolean(existingDir.businessProfile?.verified) !== Boolean(prof.businessProfile?.verified)
      ) {
        db.codeDirectory[normCode] = {
          code: normCode,
          uid: prof.uid,
          nickname: prof.nickname,
          ...(prof.username ? { username: prof.username } : {}),
          avatarUrl: prof.avatarUrl,
          privacy: prof.privacy,
          isGuest: prof.isGuest,
          suspended: prof.suspended,
          ...(prof.businessProfile?.enabled ? { businessProfile: prof.businessProfile } : {}),
          createdAt: prof.createdAt || new Date().toISOString(),
          updatedAt: prof.updatedAt || new Date().toISOString(),
        };
        dirty = true;
      }
    }
    if (prof.username) {
      const existingU = db.usernameDirectory[prof.username];
      if (!existingU || existingU.uid !== prof.uid || existingU.code !== prof.uniqueCode) {
        db.usernameDirectory[prof.username] = {
          username: prof.username,
          uid: prof.uid,
          code: prof.uniqueCode,
          createdAt: prof.createdAt || new Date().toISOString(),
        };
        dirty = true;
      }
    }
  }
  return dirty;
}

function loadRelayDb(): RelayDatabase {
  if (!fs.existsSync(RELAY_DB_FILE)) {
    const initial = emptyRelayDb();
    fs.writeFileSync(RELAY_DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(RELAY_DB_FILE, 'utf-8')) as Partial<RelayDatabase>;
    const db = { ...emptyRelayDb(), ...parsed };
    if (reconcileRelayDirectoryIndexes(db)) {
      const tmp = `${RELAY_DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
      fs.renameSync(tmp, RELAY_DB_FILE);
    }
    return db;
  } catch {
    return emptyRelayDb();
  }
}

let relayDbState: RelayDatabase = loadRelayDb();
let relayWriteQueue = Promise.resolve();

function persistRelayDb(): Promise<void> {
  relayWriteQueue = relayWriteQueue.then(() => {
    const tmp = `${RELAY_DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(relayDbState, null, 2), 'utf-8');
    fs.renameSync(tmp, RELAY_DB_FILE);
  });
  return relayWriteQueue;
}

// Presence tracking (in-memory with per-tab heartbeats and staleness TTL)
const presenceMap = new Map<string, PresenceRecordLike>();

// SSE Clients Map
const sseClients = new Map<string, Set<express.Response>>();
const sseClientTabs = new WeakMap<express.Response, string>();

function emitToUsers(uids: Iterable<string>, event: string, payload: unknown): void {
  const unique = new Set(uids);
  const body = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  unique.forEach((uid) => {
    const clients = sseClients.get(uid);
    if (!clients) return;
    clients.forEach((res) => {
      try {
        res.write(body);
      } catch {
        // Ignore broken sockets; close listener handles cleanup
      }
    });
  });
}

function emitBroadcast(event: string, payload: unknown): void {
  const body = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  sseClients.forEach((clients) => {
    clients.forEach((res) => {
      try {
        res.write(body);
      } catch {
        // Ignore
      }
    });
  });
}

function emitPresenceToViewers(targetUid: string): void {
  sseClients.forEach((clients, viewerUid) => {
    const payload = filterPresenceForViewer(viewerUid, targetUid);
    const body = `event: presence\ndata: ${JSON.stringify(payload)}\n\n`;
    clients.forEach((res) => {
      try {
        res.write(body);
      } catch {
        // Ignore broken sockets; close listener handles cleanup
      }
    });
  });
}

function generateAtomicUniqueCode(uid: string): string {
  // Check if user already has a permanent code or pending reservation
  const existingProfile = relayDbState.profiles[uid];
  if (existingProfile?.uniqueCode && /^[0-9]{10}$/.test(existingProfile.uniqueCode)) {
    return existingProfile.uniqueCode;
  }
  const existingReservation = Object.values(relayDbState.pendingCodeReservations).find(
    (r) => r.uid === uid,
  );
  if (existingReservation) {
    return existingReservation.code;
  }

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const num = crypto.randomInt(0, 10_000_000_000);
    const code = String(num).padStart(10, '0');
    if (!relayDbState.codeDirectory[code] && !relayDbState.pendingCodeReservations[code]) {
      relayDbState.pendingCodeReservations[code] = {
        code,
        uid,
        reservedAt: new Date().toISOString(),
      };
      return code;
    }
  }
  throw new Error('Unable to allocate unique 10-digit code after retries.');
}

function signGuestToken(payload: { uid: string; email: string }): string {
  const encodedPayload = Buffer.from(
    JSON.stringify({
      uid: payload.uid,
      email: payload.email,
      iat: Date.now(),
      exp: Date.now() + 30 * 24 * 3600 * 1000,
    }),
    'utf-8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`guest1.${encodedPayload}`)
    .digest('base64url');
  return `guest1.${encodedPayload}.${sig}`;
}

function verifyGuestToken(token: string): { uid: string; email: string } | null {
  if (!token.startsWith('guest1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`guest1.${encodedPayload}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as {
      uid?: string;
      email?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.email || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return { uid: decoded.uid, email: decoded.email };
  } catch {
    return null;
  }
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = (storedHash || '').split(':');
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

function signEmailToken(payload: { uid: string; email: string }): string {
  const encodedPayload = Buffer.from(
    JSON.stringify({
      uid: payload.uid,
      email: payload.email,
      iat: Date.now(),
      exp: Date.now() + 30 * 24 * 3600 * 1000,
    }),
    'utf-8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`email1.${encodedPayload}`)
    .digest('base64url');
  return `email1.${encodedPayload}.${sig}`;
}

function verifyEmailToken(token: string): { uid: string; email: string } | null {
  if (!token.startsWith('email1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`email1.${encodedPayload}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as {
      uid?: string;
      email?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.email || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return { uid: decoded.uid, email: decoded.email };
  } catch {
    return null;
  }
}

export interface AuthContext {
  uid: string;
  email: string;
  isGuest: boolean;
  isAdmin: boolean;
}

async function authenticateTokenString(token: string): Promise<AuthContext | null> {
  if (!token) return null;
  const guest = verifyGuestToken(token);
  if (guest) {
    return {
      uid: guest.uid,
      email: guest.email,
      isGuest: true,
      isAdmin: false,
    };
  }
  const emailAuth = verifyEmailToken(token);
  if (emailAuth) {
    const priv = relayDbState.privateUsers[emailAuth.uid];
    if (!priv || priv.isGuest) return null;
    return {
      uid: emailAuth.uid,
      email: emailAuth.email,
      isGuest: false,
      isAdmin: emailAuth.email.toLowerCase() === ADMIN_OWNER_EMAIL.toLowerCase(),
    };
  }
  const supaUser = await verifySupabaseJwt(token);
  if (supaUser) {
    let resolvedEmail = supaUser.email;
    if (!resolvedEmail && supabaseAdmin && hasSupabaseServiceRole) {
      try {
        const { data: adminUserData } = await supabaseAdmin.auth.admin.getUserById(supaUser.uid);
        resolvedEmail = (adminUserData?.user?.email || '').trim().toLowerCase();
      } catch {
        // Non-fatal
      }
    }
    if (!resolvedEmail) {
      const priv = relayDbState.privateUsers[supaUser.uid];
      if (priv && !priv.isGuest && priv.email) {
        resolvedEmail = priv.email.trim().toLowerCase();
      }
    }
    const isAdmin =
      supaUser.isAdmin ||
      resolvedEmail === ADMIN_OWNER_EMAIL.toLowerCase();
    return {
      uid: supaUser.uid,
      email: resolvedEmail,
      isGuest: false,
      isAdmin,
    };
  }
  return null;
}

async function requireAdminAuth(
  req: express.Request,
  res: express.Response,
): Promise<AuthContext | null> {
  const authCtx = await authenticateRequest(req);
  if (!authCtx) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return null;
  }
  if (!authCtx.isAdmin) {
    res.status(403).json({
      error: `Admin access is restricted to ${ADMIN_OWNER_EMAIL}.`,
    });
    return null;
  }
  return authCtx;
}

async function ensureRelayProfileByUid(uid: string): Promise<RelayProfile | null> {
  if (!uid) return null;
  const local = relayDbState.profiles[uid];
  if (local) return local;
  if (!supabaseAdmin) return null;

  try {
    const { data: pRow } = await supabaseAdmin
      .from('profiles')
      .select('uid, nickname, username, avatar_url, unique_code, privacy, bio, is_guest, suspended, created_at, updated_at')
      .eq('uid', uid)
      .maybeSingle();

    const row = pRow || (
      await supabaseAdmin
        .from('code_directory')
        .select('uid, nickname, username, avatar_url, code, privacy, bio, is_guest, created_at, updated_at')
        .eq('uid', uid)
        .maybeSingle()
    ).data;

    if (!row || !row.uid) return null;
    const now = new Date().toISOString();
    const rawCode = 'unique_code' in row ? row.unique_code : row.code;
    const uniqueCode = normalizeCodeInput(String(rawCode || '')) || generateAtomicUniqueCode(uid);
    const hydrated: RelayProfile = {
      uid: String(row.uid),
      nickname: String(row.nickname || 'Binary Messenger User'),
      ...(row.username ? { username: String(row.username) } : {}),
      avatarUrl: sanitizeAvatarUrl(row.avatar_url),
      uniqueCode,
      privacy: row.privacy === 'private' ? 'private' : 'public',
      bio: String(row.bio || ''),
      isGuest: Boolean(row.is_guest),
      suspended: Boolean('suspended' in row ? row.suspended : false),
      createdAt: String(row.created_at || now),
      updatedAt: String(row.updated_at || now),
    };
    relayDbState.profiles[hydrated.uid] = hydrated;
    reconcileRelayDirectoryIndexes(relayDbState);
    persistRelayDb().catch(() => {});
    return hydrated;
  } catch {
    return null;
  }
}

async function buildPeersForUids(uids: Iterable<string>): Promise<Record<string, RelayProfile>> {
  const peers: Record<string, RelayProfile> = {};
  const unique = Array.from(new Set(uids)).filter(Boolean);
  await Promise.all(
    unique.map(async (pUid) => {
      const p = await ensureRelayProfileByUid(pUid);
      if (p) peers[pUid] = p;
    }),
  );
  return peers;
}

async function authenticateRequest(req: express.Request): Promise<AuthContext | null> {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    return authenticateTokenString(token);
  }
  return null;
}

function isBlockedBetween(uidA: string, uidB: string): boolean {
  return Boolean(
    relayDbState.blocks[`${uidA}_${uidB}`] || relayDbState.blocks[`${uidB}_${uidA}`],
  );
}

function areFriends(uidA: string, uidB: string): boolean {
  const id = uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
  return Boolean(relayDbState.friendships[id]);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeMessageAttachments(raw: unknown): RelayMessageAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: RelayMessageAttachment[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const fileUrl = sanitizeText(obj.fileUrl, 1000);
    const fileName = sanitizeText(obj.fileName, 255) || 'photo.jpg';
    if (!fileUrl) continue;
    out.push({
      ...(obj.fileId ? { fileId: sanitizeText(obj.fileId, 128) } : {}),
      fileName,
      ...(typeof obj.fileSize === 'number' && Number.isFinite(obj.fileSize)
        ? { fileSize: obj.fileSize }
        : {}),
      ...(obj.fileMime ? { fileMime: sanitizeText(obj.fileMime, 128) } : {}),
      fileUrl,
    });
  }
  return out;
}

function sanitizeStatusMusic(raw: unknown): RelayStatusMusic | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeText(obj.id, 64);
  const title = sanitizeText(obj.title, 120);
  if (!id || !title) return undefined;
  const artist = sanitizeText(obj.artist, 80) || 'Music';
  const presetId = sanitizeText(obj.presetId, 64);
  const audioUrl = sanitizeText(obj.audioUrl, 1000);
  const durationSec =
    typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec)
      ? Math.max(1, Math.min(600, Math.round(obj.durationSec)))
      : undefined;
  return {
    id,
    title,
    artist,
    ...(presetId ? { presetId } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    ...(durationSec ? { durationSec } : {}),
  };
}

function sanitizeRingtoneSetting(raw: unknown): RingtoneSetting | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeText(obj.id, 64);
  const title = sanitizeText(obj.title, 120);
  if (!id || !title) return undefined;
  const presetId = sanitizeText(obj.presetId, 64);
  const rawAudioUrl = sanitizeText(obj.audioUrl, 1000);
  const audioUrl =
    rawAudioUrl &&
    (rawAudioUrl.startsWith('/api/storage/file/') || /^https?:\/\//i.test(rawAudioUrl))
      ? rawAudioUrl
      : undefined;
  const fileName = sanitizeText(obj.fileName, 160);
  return {
    id,
    title,
    ...(presetId ? { presetId } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    ...(fileName ? { fileName } : {}),
  };
}

function sanitizeUserSettingsInput(raw: unknown, base: UserSettings): UserSettings {
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const rawPrivacy =
    obj.privacy && typeof obj.privacy === 'object'
      ? (obj.privacy as Record<string, unknown>)
      : {};
  const vis = (val: unknown, fb: PrivacySettings['lastSeenVisibility']) =>
    val === 'everyone' || val === 'friends' || val === 'nobody' ? val : fb;

  const ringtone =
    obj.ringtone !== undefined
      ? sanitizeRingtoneSetting(obj.ringtone) || base.ringtone || defaultUserSettings().ringtone
      : base.ringtone || defaultUserSettings().ringtone;

  return {
    theme:
      obj.theme === 'light' || obj.theme === 'dark' || obj.theme === 'system'
        ? obj.theme
        : base.theme,
    accentColor:
      obj.accentColor === 'teal' ||
      obj.accentColor === 'indigo' ||
      obj.accentColor === 'rose' ||
      obj.accentColor === 'amber' ||
      obj.accentColor === 'emerald'
        ? obj.accentColor
        : base.accentColor,
    chatWallpaper:
      obj.chatWallpaper === 'clean' ||
      obj.chatWallpaper === 'grid' ||
      obj.chatWallpaper === 'warm' ||
      obj.chatWallpaper === 'slate'
        ? obj.chatWallpaper
        : base.chatWallpaper,
    fontSize: obj.fontSize === 'sm' || obj.fontSize === 'md' || obj.fontSize === 'lg' ? obj.fontSize : base.fontSize,
    notificationsEnabled:
      typeof obj.notificationsEnabled === 'boolean'
        ? obj.notificationsEnabled
        : base.notificationsEnabled,
    notificationSound:
      typeof obj.notificationSound === 'boolean' ? obj.notificationSound : base.notificationSound,
    desktopNotifications:
      typeof obj.desktopNotifications === 'boolean'
        ? obj.desktopNotifications
        : base.desktopNotifications,
    callRingbackEnabled:
      typeof obj.callRingbackEnabled === 'boolean'
        ? obj.callRingbackEnabled
        : base.callRingbackEnabled ?? true,
    ringtone,
    privacy: {
      lastSeenVisibility: vis(rawPrivacy.lastSeenVisibility, base.privacy.lastSeenVisibility),
      onlineVisibility: vis(rawPrivacy.onlineVisibility, base.privacy.onlineVisibility),
      photoVisibility: vis(rawPrivacy.photoVisibility, base.privacy.photoVisibility),
      bioVisibility: vis(rawPrivacy.bioVisibility, base.privacy.bioVisibility),
      readReceipts:
        typeof rawPrivacy.readReceipts === 'boolean'
          ? rawPrivacy.readReceipts
          : base.privacy.readReceipts,
      allowFriendRequests:
        typeof rawPrivacy.allowFriendRequests === 'boolean'
          ? rawPrivacy.allowFriendRequests
          : base.privacy.allowFriendRequests,
    },
    businessTools:
      obj.businessTools !== undefined
        ? sanitizeBusinessAutomation(
            obj.businessTools,
            base.businessTools || defaultBusinessAutomation(),
          )
        : base.businessTools || defaultBusinessAutomation(),
  };
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeUsernameServer(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
}

function filterPresenceForViewer(viewerUid: string, targetUid: string) {
  const profile = relayDbState.profiles[targetUid];
  const raw = presenceMap.get(targetUid);
  const now = Date.now();
  const isOnline = isPresenceRecordOnline(raw, now, PRESENCE_TTL_MS);
  const isTypingExpired = raw?.typingAt && now - raw.typingAt > 6000;
  const typingIn = raw?.typingIn && !isTypingExpired ? raw.typingIn : undefined;

  if (!profile) {
    return {
      uid: targetUid,
      online: isOnline,
      lastSeen: raw?.lastSeen ?? null,
      typingIn,
    };
  }

  const pSettings = profile.privacySettings || defaultUserSettings().privacy;
  const friend = areFriends(viewerUid, targetUid);

  const canSeeOnline =
    viewerUid === targetUid ||
    pSettings.onlineVisibility === 'everyone' ||
    (pSettings.onlineVisibility === 'friends' && friend);
  const canSeeLastSeen =
    viewerUid === targetUid ||
    pSettings.lastSeenVisibility === 'everyone' ||
    (pSettings.lastSeenVisibility === 'friends' && friend);

  return {
    uid: targetUid,
    online: canSeeOnline ? isOnline : false,
    lastSeen: canSeeLastSeen ? raw?.lastSeen || profile.updatedAt : null,
    typingIn,
  };
}

let writeQueue = Promise.resolve();

function readIndex(): { files: StoredFileMeta[] } {
  try {
    const raw = fs.readFileSync(INDEX_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as { files?: StoredFileMeta[] };
    return { files: Array.isArray(parsed.files) ? parsed.files : [] };
  } catch {
    return { files: [] };
  }
}

function enqueueIndexUpdate(mutator: (files: StoredFileMeta[]) => StoredFileMeta[]): Promise<void> {
  writeQueue = writeQueue.then(() => {
    const current = readIndex();
    const next = mutator(current.files);
    const tmpPath = `${INDEX_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ files: next }, null, 2), 'utf-8');
    fs.renameSync(tmpPath, INDEX_FILE);
  });
  return writeQueue;
}

function detectCategory(mimeType: string, fileName: string): string {
  const mime = mimeType.toLowerCase();
  const ext = path.extname(fileName).toLowerCase();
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
  if (['.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.rtf'].includes(ext)) {
    return 'document';
  }
  return 'other';
}

const SAFE_INLINE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/aac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/flac',
  'application/pdf',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveStoredFilePath(fileId: string): string | null {
  if (!UUID_REGEX.test(fileId)) {
    return null;
  }
  const resolved = path.resolve(UPLOAD_DIR, `${fileId}.bin`);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, _file, cb) => {
    const id = crypto.randomUUID();
    cb(null, `${id}.bin`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

// Scheduled cleanup for expired statuses & disappearing messages
function runExpirationSweep(): void {
  const now = Date.now();
  let changed = false;

  for (const [id, st] of Object.entries(relayDbState.statuses)) {
    if (Date.parse(st.expiresAt) <= now) {
      delete relayDbState.statuses[id];
      changed = true;
    }
  }

  for (const [convId, list] of Object.entries(relayDbState.messages)) {
    const filtered = list.filter((m) => !m.expiresAt || Date.parse(m.expiresAt) > now);
    if (filtered.length !== list.length) {
      relayDbState.messages[convId] = filtered;
      changed = true;
      const conv = relayDbState.conversations[convId];
      if (conv) {
        const last = filtered[filtered.length - 1];
        conv.lastMessageText = last ? last.text || 'Attachment' : 'Messages expired';
        emitToUsers(conv.participantIds, 'messages_expired', { conversationId: convId });
      }
    }
  }

  if (changed) {
    persistRelayDb().catch(() => {});
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Background cleanup every 60 seconds
  setInterval(runExpirationSweep, 60_000).unref();

  // Sweep stale presence tabs behind proxies or abruptly closed tabs
  setInterval(() => {
    const expired = sweepExpiredPresenceMap(presenceMap, Date.now(), PRESENCE_TTL_MS);
    expired.forEach(({ uid }) => {
      emitPresenceToViewers(uid);
    });
  }, 15_000).unref();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Supabase OAuth popup callback (posts code/hash back to iframe opener & closes cleanly)
  app.get(['/auth/callback', '/auth/callback/'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Binary Messenger Auth Callback</title></head>
  <body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0f172a;color:#f8fafc;">
    <p>Completing Google sign-in...</p>
    <script>
      (function () {
        var payload = {
          type: 'SUPABASE_OAUTH_CALLBACK',
          search: window.location.search || '',
          hash: window.location.hash || ''
        };
        if (window.opener && window.opener !== window) {
          try {
            window.opener.postMessage(payload, window.location.origin);
          } catch (e) {
            window.opener.postMessage(payload, '*');
          }
          setTimeout(function () { window.close(); }, 150);
        } else {
          window.location.replace('/' + (window.location.search || '') + (window.location.hash || ''));
        }
      })();
    </script>
  </body>
</html>`);
  });

  // --- Fallback Email + Password Auth (used only when Supabase is not configured) ---
  app.post('/api/auth/email/signup', async (req, res) => {
    if (isSupabaseServerConfigured) {
      res.status(400).json({ error: 'Use Supabase email authentication in this environment.' });
      return;
    }
    const rawEmail = sanitizeText(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const nickname = sanitizeText(req.body?.nickname, 32);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const existing = Object.values(relayDbState.privateUsers).find(
      (u) => !u.isGuest && u.email.toLowerCase() === rawEmail,
    );
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please log in instead.' });
      return;
    }

    const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const now = new Date().toISOString();
    const settings = defaultUserSettings();

    relayDbState.privateUsers[uid] = {
      uid,
      email: rawEmail,
      isGuest: false,
      authProvider: 'email',
      passwordHash: hashPasswordScrypt(password),
      settings,
      activeSessions: [{ id: crypto.randomUUID(), label: 'Email Password Session', lastActiveAt: now }],
      createdAt: now,
      updatedAt: now,
    };
    await persistRelayDb();

    const token = signEmailToken({ uid, email: rawEmail });
    res.status(201).json({
      token,
      uid,
      email: rawEmail,
      defaultNickname: nickname || rawEmail.split('@')[0],
      profile: null,
      settings,
    });
  });

  app.post('/api/auth/email/login', async (req, res) => {
    const rawEmail = sanitizeText(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || !password) {
      res.status(400).json({ error: 'Enter your email and password.' });
      return;
    }

    const configuredAdminEmail = (process.env.ADMIN_LOGIN_EMAIL || ADMIN_OWNER_EMAIL)
      .trim()
      .toLowerCase();
    const isAdminEmail =
      rawEmail === configuredAdminEmail || rawEmail === ADMIN_OWNER_EMAIL.toLowerCase();

    let existing = Object.values(relayDbState.privateUsers).find(
      (u) => !u.isGuest && u.email.toLowerCase() === rawEmail,
    );

    if (isSupabaseServerConfigured && !isAdminEmail && !existing?.passwordHash) {
      res.status(400).json({ error: 'Use Supabase email authentication in this environment.' });
      return;
    }

    let passwordMatched = false;
    if (existing?.passwordHash && verifyPasswordScrypt(password, existing.passwordHash)) {
      passwordMatched = true;
    }
    if (isAdminEmail && !passwordMatched) {
      const envAdminHash = (process.env.ADMIN_LOGIN_PASSWORD_HASH || '').trim();
      const envAdminPass = process.env.ADMIN_LOGIN_PASSWORD || '';
      if (envAdminHash && verifyPasswordScrypt(password, envAdminHash)) {
        passwordMatched = true;
      } else if (envAdminPass && timingSafeTextEqual(password, envAdminPass)) {
        passwordMatched = true;
      }
    }

    if (!passwordMatched) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const now = new Date().toISOString();
    if (!existing) {
      const uid = `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
      const settings = defaultUserSettings();
      existing = {
        uid,
        email: rawEmail,
        isGuest: false,
        authProvider: 'email',
        passwordHash: hashPasswordScrypt(password),
        settings,
        activeSessions: [{ id: crypto.randomUUID(), label: 'Admin Email Session', lastActiveAt: now }],
        createdAt: now,
        updatedAt: now,
      };
      relayDbState.privateUsers[uid] = existing;
    }

    let profile = relayDbState.profiles[existing.uid] || null;
    if (!profile && isAdminEmail) {
      const uniqueCode = generateAtomicUniqueCode(existing.uid);
      delete relayDbState.pendingCodeReservations[uniqueCode];
      profile = {
        uid: existing.uid,
        nickname: 'Admin',
        avatarUrl: '',
        uniqueCode,
        privacy: 'public',
        bio: 'Platform Administrator',
        isGuest: false,
        privacySettings: existing.settings.privacy,
        createdAt: now,
        updatedAt: now,
      };
      relayDbState.profiles[existing.uid] = profile;
      reconcileRelayDirectoryIndexes(relayDbState);
    }

    if (profile?.suspended && !isAdminEmail) {
      res.status(403).json({ error: 'This account has been suspended.' });
      return;
    }

    existing.updatedAt = now;
    existing.activeSessions = [
      {
        id: crypto.randomUUID(),
        label: isAdminEmail ? 'Admin Email Session' : 'Email Password Session',
        lastActiveAt: now,
      },
      ...(existing.activeSessions || []).slice(0, 4),
    ];
    await persistRelayDb();

    const token = signEmailToken({ uid: existing.uid, email: existing.email });
    res.json({
      token,
      uid: existing.uid,
      email: existing.email,
      isAdmin: isAdminEmail,
      openAdminPanel: isAdminEmail,
      profile,
      settings: mergeResolvedUserSettings(existing.settings),
    });
  });

  app.get('/api/auth/email/me', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx || authCtx.isGuest) {
      res.status(401).json({ error: 'Email session required' });
      return;
    }
    const profile = (await ensureRelayProfileByUid(authCtx.uid)) || null;
    const priv = relayDbState.privateUsers[authCtx.uid];
    res.json({
      uid: authCtx.uid,
      email: authCtx.email,
      isAdmin: authCtx.isAdmin,
      profile,
      settings: mergeResolvedUserSettings(priv?.settings),
    });
  });

  // --- Guest Mode Session Endpoint ---
  app.post('/api/guest/session', async (req, res) => {
    const rawEmail = sanitizeText(req.body?.email, 254).toLowerCase();
    const nicknameInput = sanitizeText(req.body?.nickname, 32);
    const usernameInput = normalizeUsernameServer(req.body?.username);
    const avatarUrl = sanitizeAvatarUrl(req.body?.avatarUrl);
    const avatarExplicit = Boolean(req.body?.avatarExplicit);
    const privacy = req.body?.privacy === 'private' ? 'private' : 'public';
    const bio = sanitizeText(req.body?.bio, 160);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email format (e.g. alex@domain.com).' });
      return;
    }

    // Resume existing guest account by email if one exists (preserves saved settings, business profile & chats)
    const existingPrivate = Object.values(relayDbState.privateUsers).find(
      (u) => u.isGuest && u.email.toLowerCase() === rawEmail,
    );

    if (existingPrivate && relayDbState.profiles[existingPrivate.uid]) {
      const profile = relayDbState.profiles[existingPrivate.uid];
      if (profile.suspended) {
        res.status(403).json({ error: 'This account has been suspended.' });
        return;
      }
      const now = new Date().toISOString();
      if (nicknameInput.length >= 2) {
        profile.nickname = nicknameInput;
      }
      const existingHasCustomAvatar =
        Boolean(profile.avatarUrl) && !isPlaceholderPresetAvatar(profile.avatarUrl);
      if (
        avatarUrl &&
        (avatarExplicit || !isPlaceholderPresetAvatar(avatarUrl) || !existingHasCustomAvatar)
      ) {
        profile.avatarUrl = avatarUrl;
      }
      profile.updatedAt = now;
      reconcileRelayDirectoryIndexes(relayDbState);
      existingPrivate.updatedAt = now;
      existingPrivate.settings = mergeResolvedUserSettings(existingPrivate.settings);
      existingPrivate.activeSessions = [
        { id: crypto.randomUUID(), label: 'Web Guest Session', lastActiveAt: now },
        ...(existingPrivate.activeSessions || []).slice(0, 4),
      ];
      await persistRelayDb();
      const token = signGuestToken({ uid: profile.uid, email: rawEmail });
      res.json({
        token,
        profile,
        settings: existingPrivate.settings,
        email: existingPrivate.email,
      });
      return;
    }

    if (nicknameInput.length < 2) {
      res.status(400).json({ error: 'Nickname must be at least 2 characters.' });
      return;
    }

    if (usernameInput && usernameInput.length < 3) {
      res.status(400).json({ error: 'Username must be 3–24 lowercase letters, numbers, or underscores.' });
      return;
    }
    if (usernameInput && relayDbState.usernameDirectory[usernameInput]) {
      res.status(409).json({ error: 'That @username is already taken.' });
      return;
    }

    const uid = `guest_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const uniqueCode = generateAtomicUniqueCode(uid);
    delete relayDbState.pendingCodeReservations[uniqueCode];

    const now = new Date().toISOString();
    const settings = defaultUserSettings();

    const profile: RelayProfile = {
      uid,
      nickname: nicknameInput,
      ...(usernameInput ? { username: usernameInput } : {}),
      avatarUrl,
      uniqueCode,
      privacy,
      bio,
      isGuest: true,
      privacySettings: settings.privacy,
      createdAt: now,
      updatedAt: now,
    };

    relayDbState.profiles[uid] = profile;
    relayDbState.privateUsers[uid] = {
      uid,
      email: rawEmail,
      isGuest: true,
      authProvider: 'guest',
      settings,
      activeSessions: [{ id: crypto.randomUUID(), label: 'Web Guest Session', lastActiveAt: now }],
      createdAt: now,
      updatedAt: now,
    };
    relayDbState.codeDirectory[uniqueCode] = {
      code: uniqueCode,
      uid,
      nickname: profile.nickname,
      ...(usernameInput ? { username: usernameInput } : {}),
      avatarUrl: profile.avatarUrl,
      privacy: profile.privacy,
      isGuest: true,
      createdAt: now,
      updatedAt: now,
    };
    if (usernameInput) {
      relayDbState.usernameDirectory[usernameInput] = {
        username: usernameInput,
        uid,
        code: uniqueCode,
        createdAt: now,
      };
    }

    await persistRelayDb();
    const token = signGuestToken({ uid, email: rawEmail });
    res.status(201).json({
      token,
      profile,
      settings,
      email: rawEmail,
    });
  });

  // --- Atomic 10-Digit Code Generator (preserves leading zeros) ---
  app.post('/api/code/generate', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    try {
      if (supabaseAdmin && hasSupabaseServiceRole && !authCtx.isGuest) {
        const { data: rpcCode, error: rpcErr } = await supabaseAdmin.rpc('allocate_unique_code', {
          target_uid: authCtx.uid,
        });
        if (!rpcErr && typeof rpcCode === 'string' && /^[0-9]{10}$/.test(rpcCode)) {
          relayDbState.pendingCodeReservations[rpcCode] = {
            code: rpcCode,
            uid: authCtx.uid,
            reservedAt: new Date().toISOString(),
          };
          await persistRelayDb();
          res.json({ code: rpcCode });
          return;
        }
      }
      const code = generateAtomicUniqueCode(authCtx.uid);
      await persistRelayDb();
      res.json({ code });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Code generation failed' });
    }
  });

  // --- Real-time 10-Digit Unique Code Availability Check ---
  app.get('/api/code/check', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const rawCode = sanitizeText(req.query.code, 16).replace(/[-\s]/g, '');
    if (!/^[0-9]{10}$/.test(rawCode)) {
      res.json({ code: rawCode, available: false, reason: 'Code must be exactly 10 digits.' });
      return;
    }

    const dirEntry = relayDbState.codeDirectory[rawCode];
    if (dirEntry && dirEntry.uid !== authCtx.uid) {
      res.json({ code: rawCode, available: false, reason: 'Already claimed by another user.' });
      return;
    }
    const pending = relayDbState.pendingCodeReservations[rawCode];
    if (pending && pending.uid !== authCtx.uid) {
      res.json({ code: rawCode, available: false, reason: 'Reserved by another onboarding user.' });
      return;
    }
    const matchingProfile = Object.values(relayDbState.profiles).find(
      (p) => p.uniqueCode === rawCode && p.uid !== authCtx.uid,
    );
    if (matchingProfile) {
      res.json({ code: rawCode, available: false, reason: 'Already in use.' });
      return;
    }

    if (supabaseAdmin) {
      try {
        const [{ data: sbDir }, { data: sbProf }] = await Promise.all([
          supabaseAdmin.from('code_directory').select('uid').eq('code', rawCode).maybeSingle(),
          supabaseAdmin.from('profiles').select('uid').eq('unique_code', rawCode).maybeSingle(),
        ]);
        if ((sbDir && sbDir.uid !== authCtx.uid) || (sbProf && sbProf.uid !== authCtx.uid)) {
          res.json({ code: rawCode, available: false, reason: 'Already claimed by another user.' });
          return;
        }
      } catch {
        // Non-fatal
      }
    }

    res.json({ code: rawCode, available: true });
  });

  // --- Sync Supabase / Guest Profile into Shared Directory ---
  app.post('/api/directory/sync', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const existing = relayDbState.profiles[authCtx.uid];
    if (existing?.suspended) {
      res.status(403).json({ error: 'Account suspended.' });
      return;
    }

    const nickname = sanitizeText(req.body?.nickname, 32) || existing?.nickname || 'Binary Messenger User';
    const username = normalizeUsernameServer(req.body?.username || existing?.username);
    const incomingAvatar = sanitizeAvatarUrl(req.body?.avatarUrl);
    const existingAvatar = sanitizeAvatarUrl(existing?.avatarUrl);
    const avatarUrl =
      incomingAvatar && (!isPlaceholderPresetAvatar(incomingAvatar) || !existingAvatar)
        ? incomingAvatar
        : existingAvatar || incomingAvatar;
    const privacy = req.body?.privacy === 'private' ? 'private' : 'public';
    const bio = sanitizeText(req.body?.bio, 160);
    const requestedCode = normalizeCodeInput(sanitizeText(req.body?.uniqueCode, 20));

    const canClaimRequestedCode =
      /^[0-9]{10}$/.test(requestedCode) &&
      (!relayDbState.codeDirectory[requestedCode] ||
        relayDbState.codeDirectory[requestedCode].uid === authCtx.uid) &&
      !Object.values(relayDbState.profiles).some(
        (p) => p.uid !== authCtx.uid && normalizeCodeInput(p.uniqueCode) === requestedCode,
      );

    // Preserve permanent code unless syncing a valid unclaimed 10-digit code (e.g. edited from another tab/Supabase)
    const uniqueCode = canClaimRequestedCode
      ? requestedCode
      : existing?.uniqueCode && /^[0-9]{10}$/.test(existing.uniqueCode)
        ? existing.uniqueCode
        : generateAtomicUniqueCode(authCtx.uid);

    if (existing?.uniqueCode && existing.uniqueCode !== uniqueCode) {
      delete relayDbState.codeDirectory[existing.uniqueCode];
    }
    delete relayDbState.pendingCodeReservations[uniqueCode];

    if (username && relayDbState.usernameDirectory[username] && relayDbState.usernameDirectory[username].uid !== authCtx.uid) {
      res.status(409).json({ error: 'Username is already claimed by another user.' });
      return;
    }

    const now = new Date().toISOString();
    if (existing?.username && existing.username !== username) {
      delete relayDbState.usernameDirectory[existing.username];
    }

    const prevPrivate = relayDbState.privateUsers[authCtx.uid];
    const nextSettings = sanitizeUserSettingsInput(
      req.body?.settings,
      mergeResolvedUserSettings(prevPrivate?.settings),
    );
    const nextBusiness =
      req.body?.businessProfile !== undefined
        ? {
            ...sanitizeBusinessProfile(req.body.businessProfile, existing?.businessProfile),
            verified: Boolean(existing?.businessProfile?.verified),
          }
        : existing?.businessProfile;

    const profile: RelayProfile = {
      uid: authCtx.uid,
      nickname,
      ...(username ? { username } : {}),
      avatarUrl,
      uniqueCode,
      privacy,
      bio,
      isGuest: authCtx.isGuest,
      privacySettings: nextSettings.privacy,
      ...(nextBusiness ? { businessProfile: nextBusiness } : {}),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    relayDbState.profiles[authCtx.uid] = profile;
    relayDbState.privateUsers[authCtx.uid] = {
      uid: authCtx.uid,
      email: authCtx.email || prevPrivate?.email || '',
      isGuest: authCtx.isGuest,
      settings: nextSettings,
      activeSessions: prevPrivate?.activeSessions || [
        { id: crypto.randomUUID(), label: 'Web Browser Session', lastActiveAt: now },
      ],
      createdAt: prevPrivate?.createdAt || now,
      updatedAt: now,
    };
    reconcileRelayDirectoryIndexes(relayDbState);

    await persistRelayDb();
    emitBroadcast('peer_updated', { profile });
    res.json({ profile, settings: nextSettings });
  });

  // --- Batch Peer Profile Hydration (guarantees avatars & names never stay missing) ---
  app.get('/api/directory/profiles', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const uidsRaw = sanitizeText(req.query.uids, 4000);
    const uids = uidsRaw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 100);
    const profiles = await buildPeersForUids(uids);
    res.json({ profiles });
  });

  // --- Exact User Lookup (No email/PII leaked) ---
  app.get('/api/directory/lookup', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const rawCodeQuery = sanitizeText(req.query.code, 32);
    const codeParam = rawCodeQuery.replace(/\D/g, '');
    const usernameParam = normalizeUsernameServer(req.query.username);

    if (rawCodeQuery) {
      if (!/^[0-9]{10}$/.test(codeParam)) {
        res.status(400).json({ error: 'Code must be exactly 10 digits.' });
        return;
      }
      let prof =
        (relayDbState.codeDirectory[codeParam]
          ? relayDbState.profiles[relayDbState.codeDirectory[codeParam].uid]
          : undefined) ||
        Object.values(relayDbState.profiles).find(
          (p) => normalizeCodeInput(p.uniqueCode || '') === codeParam,
        );

      if (!prof && supabaseAdmin) {
        try {
          const [{ data: sbDir }, { data: sbProf }] = await Promise.all([
            supabaseAdmin
              .from('code_directory')
              .select('code, uid')
              .eq('code', codeParam)
              .maybeSingle(),
            supabaseAdmin
              .from('profiles')
              .select('unique_code, uid')
              .eq('unique_code', codeParam)
              .maybeSingle(),
          ]);
          const matchedUid = sbProf?.uid || sbDir?.uid;
          if (matchedUid) {
            prof = (await ensureRelayProfileByUid(String(matchedUid))) || undefined;
          }
        } catch {
          // Non-fatal
        }
      }
      if (!prof || prof.suspended) {
        res.json({ entry: null });
        return;
      }
      reconcileRelayDirectoryIndexes(relayDbState);
      res.json({
        entry: {
          code: prof.uniqueCode,
          uid: prof.uid,
          nickname: prof.nickname,
          username: prof.username,
          avatarUrl: prof.avatarUrl,
          privacy: prof.privacy,
          bio: prof.bio || '',
          isGuest: prof.isGuest,
          ...(prof.businessProfile?.enabled ? { businessProfile: prof.businessProfile } : {}),
        },
      });
      return;
    }

    if (usernameParam) {
      const uEntry = relayDbState.usernameDirectory[usernameParam];
      let prof =
        (uEntry?.uid ? relayDbState.profiles[uEntry.uid] : undefined) ||
        Object.values(relayDbState.profiles).find((p) => p.username === usernameParam);

      if (!prof && supabaseAdmin) {
        try {
          const [{ data: sbU }, { data: sbProf }] = await Promise.all([
            supabaseAdmin
              .from('username_directory')
              .select('username, uid')
              .eq('username', usernameParam)
              .maybeSingle(),
            supabaseAdmin
              .from('profiles')
              .select('uid')
              .eq('username', usernameParam)
              .maybeSingle(),
          ]);
          const matchedUid = sbProf?.uid || sbU?.uid;
          if (matchedUid) {
            prof = (await ensureRelayProfileByUid(String(matchedUid))) || undefined;
          }
        } catch {
          // Non-fatal
        }
      }
      if (!prof || prof.suspended) {
        res.json({ entry: null });
        return;
      }
      res.json({
        entry: {
          code: prof.uniqueCode,
          uid: prof.uid,
          nickname: prof.nickname,
          username: prof.username,
          avatarUrl: prof.avatarUrl,
          privacy: prof.privacy,
          bio: prof.bio || '',
          isGuest: prof.isGuest,
          ...(prof.businessProfile?.enabled ? { businessProfile: prof.businessProfile } : {}),
        },
      });
      return;
    }

    res.status(400).json({ error: 'Provide code or username query parameter.' });
  });

  // --- Global User Directory Search (Strict 10-digit code rule + Live Username/Name Suggestions) ---
  app.get('/api/directory/search', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const rawQ = sanitizeText(req.query.q, 64);
    const classified = classifyDirectoryQuery(rawQ);
    if (classified.mode === 'partial_code') {
      res.json({ users: [], mode: 'partial_code', digitsEntered: classified.digits.length });
      return;
    }

    reconcileRelayDirectoryIndexes(relayDbState);

    // Build combined local entries giving authoritative precedence to relayDbState.profiles
    const byUid = new Map<string, SearchableDirectoryItem>();
    Object.values(relayDbState.profiles).forEach((p) => {
      if (!p?.uid) return;
      byUid.set(p.uid, {
        code: normalizeCodeInput(p.uniqueCode || ''),
        uid: p.uid,
        nickname: p.nickname,
        username: p.username,
        avatarUrl: p.avatarUrl,
        privacy: p.privacy,
        bio: p.bio || '',
        isGuest: p.isGuest,
        suspended: p.suspended,
        ...(p.businessProfile?.enabled ? { businessProfile: p.businessProfile } : {}),
      } as SearchableDirectoryItem);
    });
    Object.values(relayDbState.codeDirectory).forEach((entry) => {
      if (!entry?.uid) return;
      if (byUid.has(entry.uid)) return;
      byUid.set(entry.uid, {
        code: normalizeCodeInput(entry.code || ''),
        uid: entry.uid,
        nickname: entry.nickname,
        username: entry.username,
        avatarUrl: entry.avatarUrl,
        privacy: entry.privacy,
        bio: '',
        isGuest: entry.isGuest,
        suspended: entry.suspended,
      });
    });

    if (supabaseAdmin) {
      try {
        let dirQuery = supabaseAdmin
          .from('code_directory')
          .select('code, uid, nickname, username, avatar_url, privacy, bio, is_guest, created_at, updated_at')
          .limit(200);
        let profQuery = supabaseAdmin
          .from('profiles')
          .select('unique_code, uid, nickname, username, avatar_url, privacy, bio, is_guest, suspended, created_at, updated_at')
          .limit(200);

        if (classified.mode === 'full_code') {
          dirQuery = dirQuery.eq('code', classified.digits);
          profQuery = profQuery.eq('unique_code', classified.digits);
        } else if (classified.mode === 'text' && classified.cleanText) {
          const safe = classified.cleanText.replace(/[%_,()]/g, '');
          if (safe) {
            const orStr = `username.ilike.%${safe}%,nickname.ilike.%${safe}%`;
            dirQuery = dirQuery.or(orStr);
            profQuery = profQuery.or(orStr);
          }
        }

        const [{ data: dirRows }, { data: profRows }] = await Promise.all([dirQuery, profQuery]);
        let dirty = false;
        const ingestSupabaseRow = (row: Record<string, unknown>, codeField: 'code' | 'unique_code') => {
          const rUid = String(row.uid || '');
          const rCode = normalizeCodeInput(String(row[codeField] || ''));
          if (!rUid) return;
          const existingLocal = byUid.get(rUid);
          const incomingAvatar = sanitizeAvatarUrl(row.avatar_url);
          const existingAvatar = sanitizeAvatarUrl(existingLocal?.avatarUrl);
          const resolvedAvatar =
            incomingAvatar && (!isPlaceholderPresetAvatar(incomingAvatar) || !existingAvatar)
              ? incomingAvatar
              : existingAvatar || incomingAvatar;
          const candidate: SearchableDirectoryItem = {
            code: rCode || existingLocal?.code || '',
            uid: rUid,
            nickname: String(row.nickname || existingLocal?.nickname || 'Binary Messenger User'),
            ...(row.username
              ? { username: String(row.username) }
              : existingLocal?.username
                ? { username: existingLocal.username }
                : {}),
            avatarUrl: resolvedAvatar,
            privacy: row.privacy === 'private' ? 'private' : 'public',
            bio: String(row.bio || existingLocal?.bio || ''),
            isGuest: Boolean(row.is_guest),
            suspended: Boolean(row.suspended),
          };
          byUid.set(rUid, candidate);

          const existingProf = relayDbState.profiles[rUid];
          const nowIso = new Date().toISOString();
          if (
            !existingProf ||
            existingProf.uniqueCode !== candidate.code ||
            existingProf.nickname !== candidate.nickname ||
            existingProf.avatarUrl !== candidate.avatarUrl ||
            existingProf.username !== candidate.username
          ) {
            if (existingProf?.uniqueCode && existingProf.uniqueCode !== candidate.code) {
              delete relayDbState.codeDirectory[existingProf.uniqueCode];
            }
            if (existingProf?.username && existingProf.username !== candidate.username) {
              delete relayDbState.usernameDirectory[existingProf.username];
            }
            relayDbState.profiles[rUid] = {
              uid: rUid,
              nickname: candidate.nickname,
              ...(candidate.username ? { username: candidate.username } : {}),
              avatarUrl: candidate.avatarUrl,
              uniqueCode: candidate.code,
              privacy: candidate.privacy,
              bio: candidate.bio || '',
              isGuest: candidate.isGuest,
              suspended: candidate.suspended,
              createdAt: existingProf?.createdAt || String(row.created_at || nowIso),
              updatedAt: String(row.updated_at || nowIso),
            };
            dirty = true;
          }
        };

        if (Array.isArray(dirRows)) {
          dirRows.forEach((r) => ingestSupabaseRow(r as Record<string, unknown>, 'code'));
        }
        // Profiles table is authoritative if code_directory lagged behind
        if (Array.isArray(profRows)) {
          profRows.forEach((r) => ingestSupabaseRow(r as Record<string, unknown>, 'unique_code'));
        }
        if (dirty) {
          reconcileRelayDirectoryIndexes(relayDbState);
          persistRelayDb().catch(() => {});
        }
      } catch {
        // Non-fatal fallback to local directory cache
      }
    }

    const merged = strictSearchDirectoryEntries(
      Array.from(byUid.values()),
      rawQ,
      authCtx.uid,
      50,
    );

    res.json({ users: merged, mode: classified.mode });
  });

  // --- Server-Sent Events Real-Time Stream ---
  app.get('/api/realtime/events', async (req, res) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const authCtx = (await authenticateRequest(req)) || (await authenticateTokenString(queryToken));
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const uid = authCtx.uid;
    const tabId =
      sanitizeText(req.query.tabId, 64) || `sse_${crypto.randomUUID().slice(0, 8)}`;
    let set = sseClients.get(uid);
    if (!set) {
      set = new Set();
      sseClients.set(uid, set);
    }
    sseClientTabs.set(res, tabId);
    set.add(res);

    const nowMs = Date.now();
    const updated = markPresenceTabOnline(presenceMap.get(uid), tabId, nowMs, PRESENCE_TTL_MS);
    presenceMap.set(uid, updated);
    emitPresenceToViewers(uid);

    res.write(`event: connected\ndata: ${JSON.stringify({ uid, ts: updated.lastSeen })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // Ignore
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const clientSet = sseClients.get(uid);
      if (clientSet) {
        clientSet.delete(res);
        const closedTabId = sseClientTabs.get(res) || tabId;
        const tabStillHasSse = Array.from(clientSet).some(
          (otherRes) => sseClientTabs.get(otherRes) === closedTabId,
        );
        if (clientSet.size === 0) {
          sseClients.delete(uid);
        }
        if (!tabStillHasSse) {
          const nextRec = markPresenceTabOffline(
            presenceMap.get(uid),
            closedTabId,
            Date.now(),
            PRESENCE_TTL_MS,
          );
          presenceMap.set(uid, nextRec);
          emitPresenceToViewers(uid);
        }
      }
    });
  });

  // --- Presence & Typing ---
  app.post('/api/presence/heartbeat', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const online = req.body?.online !== false;
    const tabId = sanitizeText(req.body?.tabId, 64) || 'default';
    const nowMs = Date.now();
    const prev = presenceMap.get(authCtx.uid);
    const nextRec = online
      ? markPresenceTabOnline(prev, tabId, nowMs, PRESENCE_TTL_MS)
      : markPresenceTabOffline(prev, tabId, nowMs, PRESENCE_TTL_MS);
    presenceMap.set(authCtx.uid, nextRec);
    emitPresenceToViewers(authCtx.uid);
    res.json({ ok: true, online: isPresenceRecordOnline(nextRec, nowMs, PRESENCE_TTL_MS) });
  });

  app.post('/api/presence/typing', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conversationId = sanitizeText(req.body?.conversationId, 128);
    const isTyping = Boolean(req.body?.isTyping);
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      conversationId,
      authCtx.uid,
    );
    if (!conv) {
      res.json({ ok: true });
      return;
    }

    const nowMs = Date.now();
    const tabId = sanitizeText(req.body?.tabId, 64) || 'default';
    const prev = presenceMap.get(authCtx.uid);
    const base = isTyping
      ? markPresenceTabOnline(prev, tabId, nowMs, PRESENCE_TTL_MS)
      : prev || { online: false, lastSeen: new Date(nowMs).toISOString() };
    presenceMap.set(authCtx.uid, {
      ...base,
      typingIn: isTyping ? conv.conversationId : undefined,
      typingAt: isTyping ? nowMs : undefined,
    });

    const others = conv.participantIds.filter((id) => id !== authCtx.uid);
    emitToUsers(others, 'typing', {
      conversationId: conv.conversationId,
      uid: authCtx.uid,
      isTyping,
    });
    res.json({ ok: true });
  });

  app.get('/api/presence', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const uidsRaw = typeof req.query.uids === 'string' ? req.query.uids : '';
    const uids = uidsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 100);

    const result: Record<string, ReturnType<typeof filterPresenceForViewer>> = {};
    uids.forEach((u) => {
      result[u] = filterPresenceForViewer(authCtx.uid, u);
    });
    res.json({ presence: result });
  });

  // --- Relay Bootstrap (Conversations, Peers, Friends, Blocks, Statuses, Announcements, Calls) ---
  app.get('/api/relay/bootstrap', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const uid = authCtx.uid;
    const conversations = Object.values(relayDbState.conversations)
      .filter((c) => c.participantIds.includes(uid) && c.status !== 'declined')
      .sort((a, b) => (a.lastMessageAt < b.lastMessageAt ? 1 : -1));

    const friendRequests = Object.values(relayDbState.friendRequests).filter((r) =>
      r.participantIds.includes(uid),
    );
    const friendships = Object.values(relayDbState.friendships).filter((f) =>
      f.participantIds.includes(uid),
    );
    const blocks = Object.values(relayDbState.blocks).filter(
      (b) => b.blockerUid === uid || b.blockedUid === uid,
    );

    const now = Date.now();
    const statuses = Object.values(relayDbState.statuses)
      .filter((s) => Date.parse(s.expiresAt) > now)
      .filter(
        (s) =>
          s.uid === uid ||
          s.privacy === 'everyone' ||
          (s.privacy === 'friends' && areFriends(uid, s.uid)),
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    const calls = Object.values(relayDbState.calls)
      .filter((c) => c.participantIds.includes(uid))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 40);

    const peerUids = new Set<string>([uid]);
    conversations.forEach((c) => {
      c.participantIds.forEach((p) => peerUids.add(p));
      (relayDbState.messages[c.conversationId] || []).forEach((m) => {
        if (m.senderId) peerUids.add(m.senderId);
      });
    });
    friendRequests.forEach((r) => r.participantIds.forEach((p) => peerUids.add(p)));
    friendships.forEach((f) => f.participantIds.forEach((p) => peerUids.add(p)));
    blocks.forEach((b) => {
      peerUids.add(b.blockerUid);
      peerUids.add(b.blockedUid);
    });
    statuses.forEach((s) => peerUids.add(s.uid));
    calls.forEach((c) => c.participantIds.forEach((p) => peerUids.add(p)));

    const peers = await buildPeersForUids(peerUids);

    const announcements = relayDbState.announcements.filter((a) => a.active);
    const privateInfo = relayDbState.privateUsers[uid];

    const resolvedSettings: UserSettings = mergeResolvedUserSettings(privateInfo?.settings);

    res.json({
      profile: peers[uid] || relayDbState.profiles[uid] || null,
      isAdmin: authCtx.isAdmin,
      email: authCtx.email,
      settings: resolvedSettings,
      activeSessions: privateInfo?.activeSessions || [],
      conversations,
      peers,
      friendRequests,
      friendships,
      blocks,
      statuses,
      calls,
      announcements,
    });
  });

  // --- Update Own Profile, Avatar, Settings & Editable 10-Digit Unique Code ---
  app.post('/api/relay/profile', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const profile = relayDbState.profiles[authCtx.uid];
    if (!profile) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    if (profile.suspended) {
      res.status(403).json({ error: 'Account is suspended' });
      return;
    }

    const nickname = sanitizeText(req.body?.nickname, 32);
    if (nickname && nickname.length < 2) {
      res.status(400).json({ error: 'Nickname must be at least 2 characters.' });
      return;
    }
    const username =
      req.body?.username !== undefined
        ? normalizeUsernameServer(req.body.username)
        : profile.username;

    if (username && username.length < 3) {
      res.status(400).json({ error: 'Username must be 3–24 lowercase alphanumeric characters or underscores.' });
      return;
    }
    if (
      username &&
      relayDbState.usernameDirectory[username] &&
      relayDbState.usernameDirectory[username].uid !== authCtx.uid
    ) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    // Optional editable 10-digit unique code update (only if available)
    const oldCode = profile.uniqueCode;
    let nextCode = oldCode;
    if (typeof req.body?.uniqueCode === 'string') {
      const cleanedCode = req.body.uniqueCode.replace(/[-\s]/g, '').trim();
      if (cleanedCode && cleanedCode !== oldCode) {
        if (!/^[0-9]{10}$/.test(cleanedCode)) {
          res.status(400).json({ error: 'Unique code must be exactly 10 digits.' });
          return;
        }
        const dirConflict = relayDbState.codeDirectory[cleanedCode];
        const resConflict = relayDbState.pendingCodeReservations[cleanedCode];
        const profConflict = Object.values(relayDbState.profiles).find(
          (p) => p.uniqueCode === cleanedCode && p.uid !== authCtx.uid,
        );
        if (
          (dirConflict && dirConflict.uid !== authCtx.uid) ||
          (resConflict && resConflict.uid !== authCtx.uid) ||
          profConflict
        ) {
          res.status(409).json({ error: 'That 10-digit unique code is already claimed by another user.' });
          return;
        }
        if (supabaseAdmin) {
          const [{ data: sbDir }, { data: sbProf }] = await Promise.all([
            supabaseAdmin.from('code_directory').select('uid').eq('code', cleanedCode).maybeSingle(),
            supabaseAdmin.from('profiles').select('uid').eq('unique_code', cleanedCode).maybeSingle(),
          ]);
          if ((sbDir && sbDir.uid !== authCtx.uid) || (sbProf && sbProf.uid !== authCtx.uid)) {
            res.status(409).json({ error: 'That 10-digit unique code is already claimed by another user.' });
            return;
          }
        }
        nextCode = cleanedCode;
      }
    }

    if (profile.username && profile.username !== username) {
      delete relayDbState.usernameDirectory[profile.username];
    }

    const now = new Date().toISOString();
    if (nickname) profile.nickname = nickname;
    if (req.body?.username !== undefined) {
      if (username) {
        profile.username = username;
      } else {
        delete profile.username;
      }
    }
    if (typeof req.body?.avatarUrl === 'string') {
      const cleanAvatar = sanitizeAvatarUrl(req.body.avatarUrl);
      if (cleanAvatar) {
        profile.avatarUrl = cleanAvatar;
      }
    }
    if (req.body?.privacy === 'public' || req.body?.privacy === 'private') {
      profile.privacy = req.body.privacy;
    }
    if (typeof req.body?.bio === 'string') {
      profile.bio = sanitizeText(req.body.bio, 160);
    }
    if (req.body?.businessProfile !== undefined) {
      profile.businessProfile = {
        ...sanitizeBusinessProfile(req.body.businessProfile, profile.businessProfile),
        verified: Boolean(profile.businessProfile?.verified),
      };
    }
    if (nextCode !== oldCode) {
      delete relayDbState.codeDirectory[oldCode];
      delete relayDbState.pendingCodeReservations[nextCode];
      profile.uniqueCode = nextCode;
    }
    if (req.body?.settings) {
      const priv = relayDbState.privateUsers[authCtx.uid] || {
        uid: authCtx.uid,
        email: authCtx.email,
        isGuest: authCtx.isGuest,
        settings: defaultUserSettings(),
        activeSessions: [],
        createdAt: now,
        updatedAt: now,
      };
      priv.settings = sanitizeUserSettingsInput(
        req.body.settings,
        mergeResolvedUserSettings(priv.settings),
      );
      priv.updatedAt = now;
      relayDbState.privateUsers[authCtx.uid] = priv;
      profile.privacySettings = priv.settings.privacy;
    }
    profile.updatedAt = now;

    relayDbState.codeDirectory[profile.uniqueCode] = {
      code: profile.uniqueCode,
      uid: authCtx.uid,
      nickname: profile.nickname,
      ...(profile.username ? { username: profile.username } : {}),
      avatarUrl: profile.avatarUrl,
      privacy: profile.privacy,
      isGuest: profile.isGuest,
      suspended: profile.suspended,
      ...(profile.businessProfile?.enabled ? { businessProfile: profile.businessProfile } : {}),
      createdAt: profile.createdAt,
      updatedAt: now,
    };
    if (profile.username) {
      relayDbState.usernameDirectory[profile.username] = {
        username: profile.username,
        uid: authCtx.uid,
        code: profile.uniqueCode,
        createdAt: now,
      };
    }

    // Keep user's active story avatars and names synced with updated profile
    Object.values(relayDbState.statuses).forEach((st) => {
      if (st.uid === authCtx.uid) {
        st.authorName = profile.nickname;
        st.authorAvatar = profile.avatarUrl;
      }
    });

    if (supabaseAdmin && hasSupabaseServiceRole && !authCtx.isGuest) {
      try {
        if (nextCode !== oldCode) {
          await supabaseAdmin.from('code_directory').delete().eq('code', oldCode).eq('uid', authCtx.uid);
        }
        await supabaseAdmin
          .from('profiles')
          .update({
            nickname: profile.nickname,
            username: profile.username || null,
            avatar_url: profile.avatarUrl,
            unique_code: profile.uniqueCode,
            privacy: profile.privacy,
            bio: profile.bio,
            updated_at: now,
          })
          .eq('uid', authCtx.uid);
        await supabaseAdmin.from('code_directory').upsert({
          code: profile.uniqueCode,
          uid: authCtx.uid,
          nickname: profile.nickname,
          username: profile.username || null,
          avatar_url: profile.avatarUrl,
          privacy: profile.privacy,
          bio: profile.bio,
          is_guest: false,
          updated_at: now,
        });
      } catch {
        // Non-fatal
      }
    }

    await persistRelayDb();
    emitBroadcast('peer_updated', { profile });
    res.json({
      profile,
      settings: mergeResolvedUserSettings(relayDbState.privateUsers[authCtx.uid]?.settings),
    });
  });

  // --- Account Deletion ---
  app.post('/api/auth/delete-account', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const uid = authCtx.uid;
    const prof = relayDbState.profiles[uid];
    if (prof?.uniqueCode) delete relayDbState.codeDirectory[prof.uniqueCode];
    if (prof?.username) delete relayDbState.usernameDirectory[prof.username];
    delete relayDbState.profiles[uid];
    delete relayDbState.privateUsers[uid];

    for (const [id, r] of Object.entries(relayDbState.friendRequests)) {
      if (r.participantIds.includes(uid)) delete relayDbState.friendRequests[id];
    }
    for (const [id, f] of Object.entries(relayDbState.friendships)) {
      if (f.participantIds.includes(uid)) delete relayDbState.friendships[id];
    }
    for (const [id, b] of Object.entries(relayDbState.blocks)) {
      if (b.blockerUid === uid || b.blockedUid === uid) delete relayDbState.blocks[id];
    }
    for (const [id, st] of Object.entries(relayDbState.statuses)) {
      if (st.uid === uid) delete relayDbState.statuses[id];
    }
    presenceMap.delete(uid);

    // Delete stored files owned by user
    const { files } = readIndex();
    const toDelete = files.filter((f) => f.ownerUid === uid);
    for (const f of toDelete) {
      const p = resolveStoredFilePath(f.id);
      if (p && fs.existsSync(p)) fs.unlinkSync(p);
    }
    await enqueueIndexUpdate((curr) => curr.filter((f) => f.ownerUid !== uid));
    await persistRelayDb();

    if (supabaseAdmin && hasSupabaseServiceRole && !authCtx.isGuest) {
      await supabaseAdmin.from('profiles').delete().eq('uid', uid);
      await supabaseAdmin.from('code_directory').delete().eq('uid', uid);
      await supabaseAdmin.from('username_directory').delete().eq('uid', uid);
      await supabaseAdmin.auth.admin.deleteUser(uid).catch(() => {});
    }

    res.json({ deleted: true });
  });

  // --- Start or Open 1:1 Conversation ---
  app.post('/api/relay/conversations/start', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const targetUid = sanitizeText(req.body?.targetUid, 128);
    if (!targetUid || targetUid === authCtx.uid) {
      res.status(400).json({ error: 'Invalid target user' });
      return;
    }
    if (isBlockedBetween(authCtx.uid, targetUid)) {
      res.status(403).json({ error: 'Cannot message this user due to block settings.' });
      return;
    }
    const targetProfile = await ensureRelayProfileByUid(targetUid);
    if (!targetProfile || targetProfile.suspended) {
      res.status(404).json({ error: 'Target user not found.' });
      return;
    }

    const conversationId =
      authCtx.uid < targetUid ? `${authCtx.uid}_${targetUid}` : `${targetUid}_${authCtx.uid}`;
    const existing = relayDbState.conversations[conversationId];
    if (existing) {
      res.json({ conversation: existing, peer: targetProfile });
      return;
    }

    const now = new Date().toISOString();
    const isFriend = areFriends(authCtx.uid, targetUid);
    const status =
      targetProfile.privacy === 'public' || isFriend ? 'active' : 'pending';

    const conv: RelayConversation = {
      conversationId,
      isGroup: false,
      participantIds: [authCtx.uid, targetUid].sort(),
      requesterId: authCtx.uid,
      recipientId: targetUid,
      status,
      lastMessageText:
        status === 'pending' ? 'Sent a private chat request' : 'Started a conversation',
      lastMessageType: 'request',
      lastMessageSenderId: authCtx.uid,
      lastMessageAt: now,
      unreadCounts: { [authCtx.uid]: 0, [targetUid]: status === 'pending' ? 1 : 0 },
      createdAt: now,
      updatedAt: now,
    };

    relayDbState.conversations[conversationId] = conv;
    await persistRelayDb();
    const convPeers = await buildPeersForUids(conv.participantIds);
    emitToUsers(conv.participantIds, 'conversation_updated', {
      conversation: conv,
      peers: convPeers,
    });
    res.status(201).json({ conversation: conv, peer: targetProfile });
  });

  // --- Respond to Chat Request ---
  app.post('/api/relay/conversations/:id/respond', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      req.params.id,
      authCtx.uid,
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    if (conv.recipientId !== authCtx.uid) {
      res.status(403).json({ error: 'Only the recipient can respond to this request.' });
      return;
    }
    const decision = req.body?.decision === 'active' ? 'active' : 'declined';
    const now = new Date().toISOString();
    conv.status = decision;
    conv.lastMessageText =
      decision === 'active' ? 'Accepted chat request' : 'Declined chat request';
    conv.lastMessageType = 'request';
    conv.lastMessageSenderId = authCtx.uid;
    conv.lastMessageAt = now;
    conv.updatedAt = now;

    await persistRelayDb();
    emitToUsers(conv.participantIds, 'conversation_updated', { conversation: conv });
    res.json({ conversation: conv });
  });

  // --- Conversation Metadata (Pin, Archive, Mute, Favorite, Disappearing Timer, Pinned Message) ---
  app.post('/api/relay/conversations/:id/meta', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      req.params.id,
      authCtx.uid,
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const toggleList = (key: 'pinnedBy' | 'archivedBy' | 'mutedBy' | 'favoritedBy', enabled?: boolean) => {
      if (typeof enabled !== 'boolean') return;
      const set = new Set(conv[key] || []);
      if (enabled) set.add(authCtx.uid);
      else set.delete(authCtx.uid);
      conv[key] = Array.from(set);
    };

    toggleList('pinnedBy', req.body?.pinned);
    toggleList('archivedBy', req.body?.archived);
    toggleList('mutedBy', req.body?.muted);
    toggleList('favoritedBy', req.body?.favorited);

    if (typeof req.body?.disappearingHours === 'number') {
      const hrs = Math.max(0, Math.min(720, Math.floor(req.body.disappearingHours)));
      conv.disappearingHours = hrs;
    }

    if (Array.isArray(req.body?.labels)) {
      const nextLabels = Array.from(
        new Set(
          (req.body.labels as unknown[])
            .map((l) => sanitizeText(l, 32))
            .filter(Boolean),
        ),
      ).slice(0, 5);
      conv.labelsByUser = conv.labelsByUser || {};
      conv.labelsByUser[authCtx.uid] = nextLabels;
    }

    if (req.body?.pinnedMessageId !== undefined) {
      if (req.body.pinnedMessageId) {
        conv.pinnedMessageId = sanitizeText(req.body.pinnedMessageId, 128);
        conv.pinnedMessageText = sanitizeText(req.body.pinnedMessageText, 400);
      } else {
        delete conv.pinnedMessageId;
        delete conv.pinnedMessageText;
      }
    }

    conv.updatedAt = new Date().toISOString();
    await persistRelayDb();
    emitToUsers(conv.participantIds, 'conversation_updated', { conversation: conv });
    res.json({ conversation: conv });
  });

  // --- Groups: Create, Manage, Join via Invite ---
  app.post('/api/relay/groups', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const groupName = sanitizeText(req.body?.groupName, 64);
    const groupDescription = sanitizeText(req.body?.groupDescription, 240);
    const groupAvatar = sanitizeText(req.body?.groupAvatar, 500);
    const memberUids = Array.isArray(req.body?.memberUids)
      ? (req.body.memberUids as unknown[])
          .filter((u): u is string => typeof u === 'string' && Boolean(relayDbState.profiles[u]))
          .slice(0, 99)
      : [];

    if (groupName.length < 2) {
      res.status(400).json({ error: 'Group name must be at least 2 characters.' });
      return;
    }

    const participants = Array.from(new Set([authCtx.uid, ...memberUids]));
    const conversationId = `grp_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const inviteCode = crypto.randomBytes(5).toString('hex');
    const now = new Date().toISOString();

    const group: RelayConversation = {
      conversationId,
      isGroup: true,
      participantIds: participants,
      requesterId: authCtx.uid,
      recipientId: authCtx.uid,
      status: 'active',
      groupName,
      groupDescription,
      groupAvatar,
      groupAdminIds: [authCtx.uid],
      groupModeratorIds: [],
      inviteCode,
      lastMessageText: `Group "${groupName}" created`,
      lastMessageType: 'system',
      lastMessageSenderId: authCtx.uid,
      lastMessageAt: now,
      unreadCounts: {},
      createdAt: now,
      updatedAt: now,
    };

    relayDbState.conversations[conversationId] = group;
    relayDbState.messages[conversationId] = [
      {
        id: crypto.randomUUID(),
        senderId: authCtx.uid,
        type: 'system',
        text: `Group "${groupName}" created`,
        readBy: [authCtx.uid],
        deliveredTo: participants,
        createdAt: now,
      },
    ];

    await persistRelayDb();
    emitToUsers(participants, 'conversation_updated', { conversation: group });
    res.status(201).json({ conversation: group });
  });

  app.post('/api/relay/groups/:id/manage', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conv = relayDbState.conversations[req.params.id];
    if (!conv || !conv.isGroup || !conv.participantIds.includes(authCtx.uid)) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }

    const action = sanitizeText(req.body?.action, 32);
    const targetUid = sanitizeText(req.body?.targetUid, 128);
    const isAdmin = Boolean(conv.groupAdminIds?.includes(authCtx.uid));
    const isMod = isAdmin || Boolean(conv.groupModeratorIds?.includes(authCtx.uid));
    const now = new Date().toISOString();

    if (action === 'leave') {
      conv.participantIds = conv.participantIds.filter((id) => id !== authCtx.uid);
      conv.groupAdminIds = (conv.groupAdminIds || []).filter((id) => id !== authCtx.uid);
      conv.groupModeratorIds = (conv.groupModeratorIds || []).filter((id) => id !== authCtx.uid);
      if (conv.groupAdminIds.length === 0 && conv.participantIds.length > 0) {
        conv.groupAdminIds = [conv.participantIds[0]];
      }
      conv.updatedAt = now;
      await persistRelayDb();
      emitToUsers([...conv.participantIds, authCtx.uid], 'conversation_updated', { conversation: conv });
      res.json({ conversation: conv });
      return;
    }

    if (!isMod) {
      res.status(403).json({ error: 'Only group admins or moderators can manage this group.' });
      return;
    }

    if (action === 'addMembers' && Array.isArray(req.body?.memberUids)) {
      const additions = (req.body.memberUids as unknown[]).filter(
        (u): u is string => typeof u === 'string' && Boolean(relayDbState.profiles[u]),
      );
      conv.participantIds = Array.from(new Set([...conv.participantIds, ...additions])).slice(0, 100);
    } else if (action === 'removeMember' && targetUid) {
      if (!isAdmin && conv.groupAdminIds?.includes(targetUid)) {
        res.status(403).json({ error: 'Cannot remove a group admin.' });
        return;
      }
      conv.participantIds = conv.participantIds.filter((id) => id !== targetUid);
      conv.groupAdminIds = (conv.groupAdminIds || []).filter((id) => id !== targetUid);
      conv.groupModeratorIds = (conv.groupModeratorIds || []).filter((id) => id !== targetUid);
    } else if (action === 'promoteModerator' && targetUid && isAdmin) {
      conv.groupModeratorIds = Array.from(new Set([...(conv.groupModeratorIds || []), targetUid]));
    } else if (action === 'demoteModerator' && targetUid && isAdmin) {
      conv.groupModeratorIds = (conv.groupModeratorIds || []).filter((id) => id !== targetUid);
    } else if (action === 'promoteAdmin' && targetUid && isAdmin) {
      conv.groupAdminIds = Array.from(new Set([...(conv.groupAdminIds || []), targetUid]));
    } else if (action === 'updateInfo' && isAdmin) {
      if (typeof req.body?.groupName === 'string' && req.body.groupName.trim().length >= 2) {
        conv.groupName = sanitizeText(req.body.groupName, 64);
      }
      if (typeof req.body?.groupDescription === 'string') {
        conv.groupDescription = sanitizeText(req.body.groupDescription, 240);
      }
      if (typeof req.body?.groupAvatar === 'string') {
        conv.groupAvatar = sanitizeText(req.body.groupAvatar, 500);
      }
    } else if (action === 'regenerateInvite' && isAdmin) {
      conv.inviteCode = crypto.randomBytes(5).toString('hex');
    } else {
      res.status(400).json({ error: 'Invalid or unauthorized group action.' });
      return;
    }

    conv.updatedAt = now;
    await persistRelayDb();
    emitToUsers([...conv.participantIds, targetUid].filter(Boolean), 'conversation_updated', {
      conversation: conv,
    });
    res.json({ conversation: conv });
  });

  app.post('/api/relay/groups/join/:inviteCode', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const inviteCode = sanitizeText(req.params.inviteCode, 64);
    const group = Object.values(relayDbState.conversations).find(
      (c) => c.isGroup && c.inviteCode === inviteCode,
    );
    if (!group) {
      res.status(404).json({ error: 'Invalid or expired group invite link.' });
      return;
    }
    if (!group.participantIds.includes(authCtx.uid)) {
      if (group.participantIds.length >= 100) {
        res.status(400).json({ error: 'Group has reached the maximum member limit.' });
        return;
      }
      group.participantIds.push(authCtx.uid);
      group.updatedAt = new Date().toISOString();
      await persistRelayDb();
      emitToUsers(group.participantIds, 'conversation_updated', { conversation: group });
    }
    res.json({ conversation: group });
  });

  // --- Messages: Paginated History, Send, Edit, Delete, React, Star, Read ---
  app.get('/api/relay/conversations/:id/messages', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      req.params.id,
      authCtx.uid,
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
    const beforeId = sanitizeText(req.query.beforeId, 128);
    const now = Date.now();

    const all = (relayDbState.messages[conv.conversationId] || []).filter(
      (m) =>
        (!m.hiddenFor || !m.hiddenFor.includes(authCtx.uid)) &&
        (!m.expiresAt || Date.parse(m.expiresAt) > now),
    );

    let endIdx = all.length;
    if (beforeId) {
      const idx = all.findIndex((m) => m.id === beforeId);
      if (idx >= 0) endIdx = idx;
    }
    const startIdx = Math.max(0, endIdx - limit);
    const slice = all.slice(startIdx, endIdx);
    const neededUids = new Set<string>(conv.participantIds);
    slice.forEach((m) => {
      if (m.senderId) neededUids.add(m.senderId);
    });
    const peers = await buildPeersForUids(neededUids);

    res.json({
      messages: slice,
      hasMore: startIdx > 0,
      peers,
    });
  });

  app.post('/api/relay/conversations/:id/messages', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const prof = relayDbState.profiles[authCtx.uid];
    if (prof?.suspended) {
      res.status(403).json({ error: 'Your account is suspended.' });
      return;
    }
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      req.params.id,
      authCtx.uid,
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    if (conv.status !== 'active') {
      res.status(403).json({ error: 'Chat request has not been accepted yet.' });
      return;
    }
    if (!conv.isGroup) {
      const other = conv.participantIds.find((p) => p !== authCtx.uid);
      if (other && isBlockedBetween(authCtx.uid, other)) {
        res.status(403).json({ error: 'Messaging blocked between users.' });
        return;
      }
    }

    const type = (['text', 'file', 'voice', 'call_log', 'system'].includes(req.body?.type)
      ? req.body.type
      : 'text') as RelayMessage['type'];
    const text = sanitizeText(req.body?.text, 4000);
    const clientMsgId = sanitizeText(req.body?.clientMsgId, 96);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const expiresAt =
      conv.disappearingHours && conv.disappearingHours > 0
        ? new Date(nowDate.getTime() + conv.disappearingHours * 3600 * 1000).toISOString()
        : undefined;
    const attachments = sanitizeMessageAttachments(req.body?.attachments);
    const primaryAttachment = attachments[0];
    const resolvedFileId = req.body?.fileId
      ? sanitizeText(req.body.fileId, 128)
      : primaryAttachment?.fileId;
    const resolvedFileName = req.body?.fileName
      ? sanitizeText(req.body.fileName, 255)
      : primaryAttachment?.fileName;
    const resolvedFileSize =
      typeof req.body?.fileSize === 'number'
        ? req.body.fileSize
        : primaryAttachment?.fileSize;
    const resolvedFileMime = req.body?.fileMime
      ? sanitizeText(req.body.fileMime, 128)
      : primaryAttachment?.fileMime;
    const resolvedFileUrl = req.body?.fileUrl
      ? sanitizeText(req.body.fileUrl, 500)
      : primaryAttachment?.fileUrl;

    const msg: RelayMessage = {
      id: crypto.randomUUID(),
      senderId: authCtx.uid,
      type,
      text,
      ...(clientMsgId ? { clientMsgId } : {}),
      ...(resolvedFileId ? { fileId: resolvedFileId } : {}),
      ...(resolvedFileName ? { fileName: resolvedFileName } : {}),
      ...(typeof resolvedFileSize === 'number' ? { fileSize: resolvedFileSize } : {}),
      ...(resolvedFileMime ? { fileMime: resolvedFileMime } : {}),
      ...(resolvedFileUrl ? { fileUrl: resolvedFileUrl } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(typeof req.body?.voiceDurationSec === 'number'
        ? { voiceDurationSec: req.body.voiceDurationSec }
        : {}),
      ...(req.body?.callMode ? { callMode: req.body.callMode } : {}),
      ...(typeof req.body?.callDurationSec === 'number'
        ? { callDurationSec: req.body.callDurationSec }
        : {}),
      ...(req.body?.replyToId ? { replyToId: sanitizeText(req.body.replyToId, 128) } : {}),
      ...(req.body?.replyToText ? { replyToText: sanitizeText(req.body.replyToText, 300) } : {}),
      ...(req.body?.replyToSenderName
        ? { replyToSenderName: sanitizeText(req.body.replyToSenderName, 64) }
        : {}),
      ...(req.body?.forwardedFrom ? { forwardedFrom: sanitizeText(req.body.forwardedFrom, 64) } : {}),
      reactions: {},
      readBy: [authCtx.uid],
      deliveredTo: [authCtx.uid],
      ...(expiresAt ? { expiresAt } : {}),
      createdAt: now,
    };

    if (!relayDbState.messages[conv.conversationId]) {
      relayDbState.messages[conv.conversationId] = [];
    }
    relayDbState.messages[conv.conversationId].push(msg);

    conv.lastMessageText =
      type === 'file'
        ? attachments.length >= 2
          ? text
            ? `📷 ${attachments.length} Photos · ${text.slice(0, 200)}`
            : `📷 ${attachments.length} Photos`
          : `File: ${msg.fileName || 'Attachment'}`
        : type === 'voice'
          ? 'Voice message'
          : text.slice(0, 400) || 'Message';
    conv.lastMessageType = type;
    conv.lastMessageSenderId = authCtx.uid;
    conv.lastMessageReadBy = [authCtx.uid];
    conv.lastMessageAt = now;
    conv.updatedAt = now;
    conv.unreadCounts = conv.unreadCounts || {};
    conv.participantIds.forEach((pUid) => {
      if (pUid === authCtx.uid) {
        conv.unreadCounts![pUid] = 0;
      } else {
        conv.unreadCounts![pUid] = (conv.unreadCounts![pUid] || 0) + 1;
      }
    });

    await persistRelayDb();
    const senderProfile = await ensureRelayProfileByUid(authCtx.uid);
    emitToUsers(conv.participantIds, 'message_created', {
      conversationId: conv.conversationId,
      message: msg,
      conversation: conv,
      ...(senderProfile ? { senderProfile } : {}),
      ...(clientMsgId ? { clientMsgId } : {}),
    });

    // Server-side WhatsApp Business Greeting / Away Auto-Reply (1:1 DMs only, loop-guarded)
    if (!conv.isGroup) {
      const otherUid = conv.participantIds.find((p) => p !== authCtx.uid);
      if (otherUid) {
        const recipientProfile = await ensureRelayProfileByUid(otherUid);
        const recipientSettings = relayDbState.privateUsers[otherUid]?.settings;
        const allConvMsgs = relayDbState.messages[conv.conversationId] || [];
        const autoReply = evaluateBusinessAutoReply({
          recipientProfile: recipientProfile || undefined,
          recipientSettings,
          previousMessages: allConvMsgs.slice(0, -1),
          incomingSenderId: authCtx.uid,
          incomingMsgType: type,
          incomingClientMsgId: clientMsgId,
        });
        if (autoReply && recipientProfile) {
          const replyNow = new Date(Date.now() + 150).toISOString();
          const replyMsg: RelayMessage = {
            id: crypto.randomUUID(),
            senderId: otherUid,
            type: 'text',
            text: autoReply.text,
            clientMsgId: `auto_reply_${autoReply.kind}_${Date.now()}`,
            reactions: {},
            readBy: [otherUid],
            deliveredTo: [otherUid, authCtx.uid],
            ...(expiresAt ? { expiresAt } : {}),
            createdAt: replyNow,
          };
          allConvMsgs.push(replyMsg);
          conv.lastMessageText = autoReply.text.slice(0, 400);
          conv.lastMessageType = 'text';
          conv.lastMessageSenderId = otherUid;
          conv.lastMessageReadBy = [otherUid];
          conv.lastMessageAt = replyNow;
          conv.updatedAt = replyNow;
          conv.unreadCounts[authCtx.uid] = (conv.unreadCounts[authCtx.uid] || 0) + 1;
          await persistRelayDb();
          emitToUsers(conv.participantIds, 'message_created', {
            conversationId: conv.conversationId,
            message: replyMsg,
            conversation: conv,
            senderProfile: recipientProfile,
          });
        }
      }
    }

    res.status(201).json({
      message: msg,
      conversation: conv,
      ...(senderProfile ? { senderProfile } : {}),
      ...(clientMsgId ? { clientMsgId } : {}),
    });
  });

  app.patch('/api/relay/conversations/:id/messages/:msgId', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      req.params.id,
      authCtx.uid,
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const list = relayDbState.messages[conv.conversationId] || [];
    const msg = list.find((m) => m.id === req.params.msgId);
    if (!msg) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }

    const action = sanitizeText(req.body?.action, 32);
    const now = new Date().toISOString();

    if (action === 'edit') {
      if (msg.senderId !== authCtx.uid || msg.deletedForEveryone) {
        res.status(403).json({ error: 'Only the sender can edit this message.' });
        return;
      }
      msg.text = sanitizeText(req.body?.text, 4000);
      msg.edited = true;
      msg.updatedAt = now;
    } else if (action === 'deleteForEveryone') {
      const isGroupAdmin = Boolean(conv.isGroup && conv.groupAdminIds?.includes(authCtx.uid));
      if (msg.senderId !== authCtx.uid && !isGroupAdmin) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      msg.text = 'This message was deleted';
      msg.deletedForEveryone = true;
      delete msg.fileUrl;
      delete msg.fileName;
      delete msg.attachments;
      msg.updatedAt = now;
    } else if (action === 'deleteForMe') {
      msg.hiddenFor = Array.from(new Set([...(msg.hiddenFor || []), authCtx.uid]));
      msg.updatedAt = now;
    } else if (action === 'star') {
      const starred = new Set(msg.starredBy || []);
      if (starred.has(authCtx.uid)) starred.delete(authCtx.uid);
      else starred.add(authCtx.uid);
      msg.starredBy = Array.from(starred);
      msg.updatedAt = now;
    } else if (action === 'react') {
      const emoji = sanitizeText(req.body?.emoji, 16);
      if (!emoji) {
        res.status(400).json({ error: 'Emoji required' });
        return;
      }
      msg.reactions = msg.reactions || {};
      const current = new Set(msg.reactions[emoji] || []);
      if (current.has(authCtx.uid)) current.delete(authCtx.uid);
      else current.add(authCtx.uid);
      if (current.size === 0) delete msg.reactions[emoji];
      else msg.reactions[emoji] = Array.from(current);
      msg.updatedAt = now;
    } else if (action === 'markRead') {
      const priv = relayDbState.privateUsers[authCtx.uid];
      const sendReceipt = priv?.settings?.privacy?.readReceipts !== false;
      if (sendReceipt) {
        msg.readBy = Array.from(new Set([...(msg.readBy || []), authCtx.uid]));
        conv.lastMessageReadBy = Array.from(
          new Set([...(conv.lastMessageReadBy || [conv.lastMessageSenderId]), authCtx.uid]),
        );
      }
      msg.deliveredTo = Array.from(new Set([...(msg.deliveredTo || []), authCtx.uid]));
      if (conv.unreadCounts) {
        conv.unreadCounts[authCtx.uid] = 0;
      }
    } else {
      res.status(400).json({ error: 'Unknown message action' });
      return;
    }

    await persistRelayDb();
    emitToUsers(conv.participantIds, 'message_updated', {
      conversationId: conv.conversationId,
      message: msg,
      conversation: conv,
    });
    res.json({ message: msg, conversation: conv });
  });

  // Mark entire conversation read
  app.post('/api/relay/conversations/:id/read', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conv = resolveConversationForParticipant(
      relayDbState.conversations,
      req.params.id,
      authCtx.uid,
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const priv = relayDbState.privateUsers[authCtx.uid];
    const sendReceipt = priv?.settings?.privacy?.readReceipts !== false;

    const msgs = relayDbState.messages[conv.conversationId] || [];
    let touched = false;
    msgs.forEach((m) => {
      if (sendReceipt && (!m.readBy || !m.readBy.includes(authCtx.uid))) {
        m.readBy = Array.from(new Set([...(m.readBy || []), authCtx.uid]));
        touched = true;
      }
      if (!m.deliveredTo || !m.deliveredTo.includes(authCtx.uid)) {
        m.deliveredTo = Array.from(new Set([...(m.deliveredTo || []), authCtx.uid]));
        touched = true;
      }
    });
    if (sendReceipt && (!conv.lastMessageReadBy || !conv.lastMessageReadBy.includes(authCtx.uid))) {
      conv.lastMessageReadBy = Array.from(
        new Set([...(conv.lastMessageReadBy || [conv.lastMessageSenderId].filter(Boolean)), authCtx.uid]),
      );
      touched = true;
    }
    if (conv.unreadCounts && conv.unreadCounts[authCtx.uid] !== 0) {
      conv.unreadCounts[authCtx.uid] = 0;
      touched = true;
    }
    if (touched) {
      await persistRelayDb();
      emitToUsers(conv.participantIds, 'conversation_read', {
        conversationId: conv.conversationId,
        readerUid: sendReceipt ? authCtx.uid : null,
      });
    }
    res.json({ ok: true });
  });

  // --- Friend Requests, Friendships & Blocking ---
  app.post('/api/relay/friends/request', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const toUid = sanitizeText(req.body?.toUid, 128);
    if (!toUid || toUid === authCtx.uid) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    if (isBlockedBetween(authCtx.uid, toUid)) {
      res.status(403).json({ error: 'Cannot send friend request due to block settings.' });
      return;
    }
    const targetPriv = relayDbState.privateUsers[toUid];
    if (targetPriv?.settings?.privacy?.allowFriendRequests === false) {
      res.status(403).json({ error: 'This user has disabled incoming friend requests.' });
      return;
    }
    if (areFriends(authCtx.uid, toUid)) {
      res.status(400).json({ error: 'You are already friends.' });
      return;
    }

    const reqId = authCtx.uid < toUid ? `${authCtx.uid}_${toUid}` : `${toUid}_${authCtx.uid}`;
    const existing = relayDbState.friendRequests[reqId];
    if (existing && existing.status === 'pending') {
      res.json({ request: existing });
      return;
    }

    const now = new Date().toISOString();
    const record: FriendRequestRecord = {
      id: reqId,
      fromUid: authCtx.uid,
      toUid,
      participantIds: [authCtx.uid, toUid].sort(),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    relayDbState.friendRequests[reqId] = record;
    await persistRelayDb();
    emitToUsers(record.participantIds, 'friend_updated', { request: record });
    res.status(201).json({ request: record });
  });

  app.post('/api/relay/friends/request/:id/respond', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const record = relayDbState.friendRequests[req.params.id];
    if (!record || !record.participantIds.includes(authCtx.uid)) {
      res.status(404).json({ error: 'Friend request not found' });
      return;
    }
    const decision = sanitizeText(req.body?.decision, 16) as FriendRequestRecord['status'];
    if (
      (decision === 'accepted' || decision === 'rejected') &&
      record.toUid !== authCtx.uid
    ) {
      res.status(403).json({ error: 'Only recipient can accept or reject.' });
      return;
    }
    if (decision === 'cancelled' && record.fromUid !== authCtx.uid) {
      res.status(403).json({ error: 'Only sender can cancel.' });
      return;
    }

    const now = new Date().toISOString();
    record.status = decision;
    record.updatedAt = now;
    if (decision === 'accepted') {
      const fId = record.participantIds.join('_');
      relayDbState.friendships[fId] = {
        id: fId,
        participantIds: record.participantIds,
        createdAt: now,
      };
    }
    await persistRelayDb();
    emitToUsers(record.participantIds, 'friend_updated', { request: record });
    res.json({ request: record });
  });

  app.delete('/api/relay/friends/:peerUid', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const peerUid = sanitizeText(req.params.peerUid, 128);
    const fId = authCtx.uid < peerUid ? `${authCtx.uid}_${peerUid}` : `${peerUid}_${authCtx.uid}`;
    delete relayDbState.friendships[fId];
    delete relayDbState.friendRequests[fId];
    await persistRelayDb();
    emitToUsers([authCtx.uid, peerUid], 'friend_updated', { removedId: fId });
    res.json({ ok: true });
  });

  app.post('/api/relay/blocks', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const blockedUid = sanitizeText(req.body?.blockedUid, 128);
    if (!blockedUid || blockedUid === authCtx.uid) {
      res.status(400).json({ error: 'Invalid target user' });
      return;
    }
    const blockId = `${authCtx.uid}_${blockedUid}`;
    const record: BlockRecord = {
      id: blockId,
      blockerUid: authCtx.uid,
      blockedUid,
      createdAt: new Date().toISOString(),
    };
    relayDbState.blocks[blockId] = record;
    // Remove friendship if any
    const fId =
      authCtx.uid < blockedUid ? `${authCtx.uid}_${blockedUid}` : `${blockedUid}_${authCtx.uid}`;
    delete relayDbState.friendships[fId];
    await persistRelayDb();
    emitToUsers([authCtx.uid, blockedUid], 'block_updated', { block: record });
    res.status(201).json({ block: record });
  });

  app.delete('/api/relay/blocks/:targetUid', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const targetUid = sanitizeText(req.params.targetUid, 128);
    const blockId = `${authCtx.uid}_${targetUid}`;
    delete relayDbState.blocks[blockId];
    await persistRelayDb();
    emitToUsers([authCtx.uid, targetUid], 'block_updated', { unblockedId: blockId });
    res.json({ ok: true });
  });

  // --- WhatsApp Status Updates (24h TTL, multi-image batch & music support) ---
  async function ensureStatusAuthorProfile(authCtx: AuthContext): Promise<RelayProfile> {
    let prof = relayDbState.profiles[authCtx.uid];
    if (!prof && supabaseAdmin) {
      try {
        const { data: sbProf } = await supabaseAdmin
          .from('users_public')
          .select('uid, nickname, username, avatar_url, unique_code, privacy, bio, created_at, updated_at')
          .eq('uid', authCtx.uid)
          .maybeSingle();
        if (sbProf?.uid) {
          const fallbackNow = new Date().toISOString();
          prof = {
            uid: String(sbProf.uid),
            nickname: String(sbProf.nickname || authCtx.email.split('@')[0] || 'Binary Messenger User'),
            ...(sbProf.username ? { username: String(sbProf.username) } : {}),
            avatarUrl: sanitizeAvatarUrl(sbProf.avatar_url),
            uniqueCode:
              String(sbProf.unique_code || '') || generateAtomicUniqueCode(authCtx.uid),
            privacy: sbProf.privacy === 'private' ? 'private' : 'public',
            bio: String(sbProf.bio || ''),
            isGuest: authCtx.isGuest,
            createdAt: String(sbProf.created_at || fallbackNow),
            updatedAt: String(sbProf.updated_at || fallbackNow),
          };
          relayDbState.profiles[authCtx.uid] = prof;
        }
      } catch {
        // Ignore Supabase profile lookup error
      }
    }
    if (!prof) {
      const nowIso = new Date().toISOString();
      const code = generateAtomicUniqueCode(authCtx.uid);
      prof = {
        uid: authCtx.uid,
        nickname: (authCtx.email.split('@')[0] || 'Binary Messenger User').slice(0, 32),
        avatarUrl: '',
        uniqueCode: code,
        privacy: 'public',
        bio: '',
        isGuest: authCtx.isGuest,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      relayDbState.profiles[authCtx.uid] = prof;
      relayDbState.codeDirectory[code] = {
        code,
        uid: authCtx.uid,
        nickname: prof.nickname,
        avatarUrl: prof.avatarUrl,
        privacy: prof.privacy,
        isGuest: authCtx.isGuest,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }
    return prof;
  }

  app.post('/api/relay/statuses', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const prof = await ensureStatusAuthorProfile(authCtx);
    if (prof.suspended) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }

    const type = (['text', 'image', 'video'].includes(req.body?.type)
      ? req.body.type
      : 'text') as RelayStatus['type'];
    const text = sanitizeText(req.body?.text, 500);
    const mediaUrl = sanitizeText(req.body?.mediaUrl, 2000);
    const bgColor = sanitizeText(req.body?.bgColor, 32) || '#0f766e';
    const privacy = req.body?.privacy === 'friends' ? 'friends' : 'everyone';
    const music = sanitizeStatusMusic(req.body?.music);

    if (type === 'text' && !text) {
      res.status(400).json({ error: 'Status text cannot be empty.' });
      return;
    }
    if ((type === 'image' || type === 'video') && !mediaUrl && !text) {
      res.status(400).json({ error: 'Select a photo/video or write a status caption.' });
      return;
    }

    const now = new Date();
    const status: RelayStatus = {
      id: crypto.randomUUID(),
      uid: authCtx.uid,
      authorName: prof.nickname,
      authorAvatar:
        prof.avatarUrl || '/src/assets/images/avatar_preset_one_1796391601551.jpg',
      type,
      text,
      bgColor,
      ...(mediaUrl ? { mediaUrl } : {}),
      ...(music ? { music } : {}),
      privacy,
      viewerIds: [authCtx.uid],
      reactions: {},
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
    };
    relayDbState.statuses[status.id] = status;
    await persistRelayDb();
    emitBroadcast('status_updated', { status });
    res.status(201).json({ status });
  });

  app.post('/api/relay/statuses/batch', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const prof = await ensureStatusAuthorProfile(authCtx);
    if (prof.suspended) {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }

    const rawSlides = Array.isArray(req.body?.slides) ? req.body.slides.slice(0, 30) : [];
    if (rawSlides.length === 0) {
      res.status(400).json({ error: 'Add at least one status photo, video, or text slide.' });
      return;
    }

    const privacy = req.body?.privacy === 'friends' ? 'friends' : 'everyone';
    const music = sanitizeStatusMusic(req.body?.music);
    const batchId = crypto.randomUUID();
    const baseMs = Date.now();
    const created: RelayStatus[] = [];

    for (let i = 0; i < rawSlides.length; i += 1) {
      const slide = rawSlides[i] as Record<string, unknown>;
      const type = (['text', 'image', 'video'].includes(String(slide?.type || ''))
        ? String(slide.type)
        : 'text') as RelayStatus['type'];
      const text = sanitizeText(slide?.text, 500);
      const mediaUrl = sanitizeText(slide?.mediaUrl, 2000);
      const bgColor = sanitizeText(slide?.bgColor, 32) || '#008069';

      if (type === 'text' && !text) continue;
      if ((type === 'image' || type === 'video') && !mediaUrl && !text) continue;

      const createdAtMs = baseMs + i;
      const st: RelayStatus = {
        id: crypto.randomUUID(),
        uid: authCtx.uid,
        authorName: prof.nickname,
        authorAvatar:
          prof.avatarUrl || '/src/assets/images/avatar_preset_one_1796391601551.jpg',
        type,
        text,
        bgColor,
        ...(mediaUrl ? { mediaUrl } : {}),
        ...(music ? { music } : {}),
        batchId,
        privacy,
        viewerIds: [authCtx.uid],
        reactions: {},
        createdAt: new Date(createdAtMs).toISOString(),
        expiresAt: new Date(createdAtMs + 24 * 3600 * 1000).toISOString(),
      };
      relayDbState.statuses[st.id] = st;
      created.push(st);
    }

    if (created.length === 0) {
      res.status(400).json({ error: 'No valid status slides found.' });
      return;
    }

    await persistRelayDb();
    created.forEach((st) => emitBroadcast('status_updated', { status: st }));
    res.status(201).json({ statuses: created });
  });

  app.post('/api/relay/statuses/:id/view', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const st = relayDbState.statuses[req.params.id];
    if (!st) {
      res.status(404).json({ error: 'Status not found' });
      return;
    }
    if (!st.viewerIds.includes(authCtx.uid)) {
      st.viewerIds.push(authCtx.uid);
      await persistRelayDb();
      emitToUsers([st.uid], 'status_updated', { status: st });
    }
    res.json({ status: st });
  });

  app.post('/api/relay/statuses/:id/react', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const st = relayDbState.statuses[req.params.id];
    if (!st) {
      res.status(404).json({ error: 'Status not found' });
      return;
    }
    const emoji = sanitizeText(req.body?.emoji, 16) || '❤️';
    st.reactions[emoji] = Array.from(new Set([...(st.reactions[emoji] || []), authCtx.uid]));
    await persistRelayDb();
    emitToUsers([st.uid], 'status_updated', { status: st });
    res.json({ status: st });
  });

  app.delete('/api/relay/statuses/:id', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const st = relayDbState.statuses[req.params.id];
    if (!st) {
      res.status(404).json({ error: 'Status not found' });
      return;
    }
    if (st.uid !== authCtx.uid && !authCtx.isAdmin) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    delete relayDbState.statuses[req.params.id];
    await persistRelayDb();
    emitBroadcast('status_deleted', { id: req.params.id });
    res.json({ ok: true });
  });

  // --- WebRTC Call Signaling (Guest / Cross-mode Relay) ---
  app.post('/api/relay/calls', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conversationId = sanitizeText(req.body?.conversationId, 128);
    const calleeId = sanitizeText(req.body?.calleeId, 128);
    const mode = req.body?.mode === 'video' ? 'video' : 'audio';
    const offer = req.body?.offer as { type: 'offer'; sdp: string };

    if (!conversationId || !calleeId || !offer?.sdp) {
      res.status(400).json({ error: 'Invalid call payload' });
      return;
    }
    if (isBlockedBetween(authCtx.uid, calleeId)) {
      res.status(403).json({ error: 'Call blocked between users.' });
      return;
    }

    const now = new Date().toISOString();
    const call: RelayCallSession = {
      id: crypto.randomUUID(),
      conversationId,
      callerId: authCtx.uid,
      calleeId,
      participantIds: [authCtx.uid, calleeId].sort(),
      mode,
      status: 'ringing',
      offer,
      createdAt: now,
      updatedAt: now,
    };
    relayDbState.calls[call.id] = call;
    relayDbState.callCandidates[call.id] = { offer: [], answer: [] };
    await persistRelayDb();
    emitToUsers(call.participantIds, 'call_updated', { call });
    res.status(201).json({ call });
  });

  app.post('/api/relay/calls/:id/answer', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const call = relayDbState.calls[req.params.id];
    if (!call || call.calleeId !== authCtx.uid) {
      res.status(404).json({ error: 'Call not found' });
      return;
    }
    call.status = 'accepted';
    call.answer = req.body?.answer;
    call.updatedAt = new Date().toISOString();
    await persistRelayDb();
    emitToUsers(call.participantIds, 'call_updated', {
      call,
      candidates: relayDbState.callCandidates[call.id] || { offer: [], answer: [] },
    });
    res.json({
      call,
      candidates: relayDbState.callCandidates[call.id] || { offer: [], answer: [] },
    });
  });

  app.post('/api/relay/calls/:id/status', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const call = relayDbState.calls[req.params.id];
    if (!call || !call.participantIds.includes(authCtx.uid)) {
      res.status(404).json({ error: 'Call not found' });
      return;
    }
    const status = sanitizeText(req.body?.status, 16) as RelayCallSession['status'];
    if (!['declined', 'ended', 'missed'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    call.status = status;
    if (typeof req.body?.durationSec === 'number') {
      call.durationSec = req.body.durationSec;
    }
    call.updatedAt = new Date().toISOString();
    await persistRelayDb();
    emitToUsers(call.participantIds, 'call_updated', { call });
    res.json({ call });
  });

  app.post('/api/relay/calls/:id/candidate', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const call = relayDbState.calls[req.params.id];
    if (!call || !call.participantIds.includes(authCtx.uid)) {
      res.status(404).json({ error: 'Call not found' });
      return;
    }
    const role = authCtx.uid === call.callerId ? 'offer' : 'answer';
    if (!relayDbState.callCandidates[call.id]) {
      relayDbState.callCandidates[call.id] = { offer: [], answer: [] };
    }
    const candidate = req.body?.candidate;
    if (candidate) {
      relayDbState.callCandidates[call.id][role].push(candidate);
      const other = call.participantIds.find((p) => p !== authCtx.uid);
      if (other) {
        emitToUsers([other], 'call_candidate', {
          callId: call.id,
          role,
          candidate,
        });
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/relay/calls/:id/renegotiate', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const call = relayDbState.calls[req.params.id];
    if (!call || !call.participantIds.includes(authCtx.uid)) {
      res.status(404).json({ error: 'Call not found' });
      return;
    }
    const sdp = req.body?.sdp as { type?: 'offer' | 'answer'; sdp?: string } | undefined;
    if (!sdp || (sdp.type !== 'offer' && sdp.type !== 'answer') || !sdp.sdp) {
      res.status(400).json({ error: 'Invalid SDP renegotiation payload' });
      return;
    }
    const other = call.participantIds.find((p) => p !== authCtx.uid);
    if (other) {
      emitToUsers([other], 'call_renegotiate', {
        callId: call.id,
        fromUid: authCtx.uid,
        sdp: { type: sdp.type, sdp: sdp.sdp },
      });
    }
    res.json({ ok: true });
  });

  // --- WebRTC TURN Credentials (Server-Side Secrets Only, Never VITE_*) ---
  let cachedServerEphemeralTurn: {
    username: string;
    credential: string;
    expiresAtMs: number;
  } | null = null;

  app.post('/api/webrtc/turn-credentials', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    const meteredApp = (process.env.METERED_APP_NAME || '').trim();
    const meteredSecret = (process.env.METERED_SECRET_KEY || '').trim();
    const turnUrls = process.env.TURN_URLS;
    const turnHostname = process.env.TURN_HOSTNAME;

    // Tier 1: Prefer short-lived ephemeral Metered API credentials if configured
    if (meteredApp && meteredSecret) {
      try {
        const now = Date.now();
        if (!cachedServerEphemeralTurn || cachedServerEphemeralTurn.expiresAtMs <= now + 120_000) {
          const endpoint = `https://${encodeURIComponent(meteredApp)}.metered.live/api/v1/turn/credential?secretKey=${encodeURIComponent(meteredSecret)}`;
          const apiRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expiryInSeconds: 7200,
              label: `relay-${authCtx.uid.slice(0, 16)}`,
            }),
          });
          if (apiRes.ok) {
            const payload = (await apiRes.json()) as {
              username?: string;
              password?: string;
              expiryInSeconds?: number;
            };
            if (payload.username && payload.password) {
              const ttlSec = typeof payload.expiryInSeconds === 'number' ? payload.expiryInSeconds : 7200;
              cachedServerEphemeralTurn = {
                username: payload.username,
                credential: payload.password,
                expiresAtMs: now + ttlSec * 1000,
              };
            }
          }
        }
        if (cachedServerEphemeralTurn && cachedServerEphemeralTurn.expiresAtMs > now) {
          const iceServers = buildMeteredIceServers({
            username: cachedServerEphemeralTurn.username,
            credential: cachedServerEphemeralTurn.credential,
            turnUrls,
            turnHostname,
          });
          res.json({
            iceServers,
            turnConfigured: true,
            credentialMode: 'ephemeral',
            ttl: Math.min(
              3600,
              Math.max(60, Math.floor((cachedServerEphemeralTurn.expiresAtMs - now) / 1000)),
            ),
          });
          return;
        }
      } catch {
        // Fall through to TURN_USERNAME / TURN_CREDENTIAL secret if Metered API is temporarily unreachable
      }
    }

    // Tier 2: Read TURN_USERNAME and TURN_CREDENTIAL from server/Edge secrets
    const username = process.env.TURN_USERNAME;
    const credential = process.env.TURN_CREDENTIAL;

    if (!username || !credential) {
      res.json({
        iceServers: DEFAULT_STUN_SERVERS,
        turnConfigured: false,
        credentialMode: 'stun-only',
        ttl: 300,
      });
      return;
    }

    try {
      const iceServers = buildMeteredIceServers({
        username,
        credential,
        turnUrls,
        turnHostname,
      });
      res.json({
        iceServers,
        turnConfigured: true,
        credentialMode: 'secret',
        ttl: 300,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Invalid server TURN configuration.',
      });
    }
  });

  // --- Reports ---
  app.post('/api/relay/reports', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const targetUid = sanitizeText(req.body?.targetUid, 128);
    const reason = sanitizeText(req.body?.reason, 120);
    const details = sanitizeText(req.body?.details, 1000);
    const targetConversationId = sanitizeText(req.body?.targetConversationId, 128);
    if (!targetUid || reason.length < 2) {
      res.status(400).json({ error: 'Provide target user and report reason.' });
      return;
    }
    const now = new Date().toISOString();
    const report: RelayReport = {
      id: crypto.randomUUID(),
      reporterUid: authCtx.uid,
      targetUid,
      ...(targetConversationId ? { targetConversationId } : {}),
      reason,
      ...(details ? { details } : {}),
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    relayDbState.reports[report.id] = report;
    await persistRelayDb();
    res.status(201).json({ report });
  });

  // --- Gemini AI Assistant (Server-Side Only) ---
  app.post('/api/ai/assist', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server secrets.',
      });
      return;
    }

    const action = sanitizeText(req.body?.action, 32);
    const text = sanitizeText(req.body?.text, 4000);
    const targetLanguage = sanitizeText(req.body?.targetLanguage, 40) || 'English';
    const tone = sanitizeText(req.body?.tone, 32) || 'professional';
    const messagesContext = Array.isArray(req.body?.messages)
      ? (req.body.messages as { sender?: string; text?: string }[])
          .slice(-25)
          .map((m) => `${sanitizeText(m.sender, 32)}: ${sanitizeText(m.text, 500)}`)
          .join('\n')
      : '';

    let prompt = '';
    if (action === 'translate') {
      prompt = `Translate the following message accurately into ${targetLanguage}. Return only the translated text without commentary.\n\nMessage:\n${text}`;
    } else if (action === 'summarize') {
      prompt = `Summarize this chat conversation clearly in 3-5 concise bullet points highlighting decisions, questions, and action items.\n\nConversation:\n${messagesContext || text}`;
    } else if (action === 'suggestReplies') {
      prompt = `Based on this recent chat context, suggest 3 concise, natural reply options separated by newlines (one per line, no numbering or quotes).\n\nContext:\n${messagesContext || text}`;
    } else if (action === 'improveGrammar') {
      prompt = `Fix grammar, spelling, and clarity of this draft message while keeping its meaning and natural voice. Return only the improved message.\n\nDraft:\n${text}`;
    } else if (action === 'rewriteTone') {
      prompt = `Rewrite the following message in a ${tone} tone while preserving its exact intent. Return only the rewritten message.\n\nMessage:\n${text}`;
    } else if (action === 'explain') {
      prompt = `Explain what the following message means clearly and briefly.\n\nMessage:\n${text}`;
    } else {
      res.status(400).json({ error: 'Invalid AI assistant action.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      });
      res.json({ result: (response.text || '').trim() });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI assistant request failed.',
      });
    }
  });

  // --- Admin Panel Endpoints (Strictly Admin Verified) ---
  app.get('/api/admin/overview', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const now = Date.now();
    const users = Object.values(relayDbState.profiles).map((p) => {
      const pres = presenceMap.get(p.uid);
      return {
        ...p,
        email: relayDbState.privateUsers[p.uid]?.email || '',
        isOnline: isPresenceRecordOnline(pres, now, PRESENCE_TTL_MS),
        lastSeen: pres?.lastSeen || p.updatedAt || null,
      };
    });
    const groups = Object.values(relayDbState.conversations).filter((c) => c.isGroup);
    const reports = Object.values(relayDbState.reports).sort((a, b) =>
      a.createdAt < b.createdAt ? 1 : -1,
    );
    const totalMessages = Object.values(relayDbState.messages).reduce(
      (sum, list) => sum + list.length,
      0,
    );
    const statuses = Object.values(relayDbState.statuses)
      .filter((s) => Date.parse(s.expiresAt) > now)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const { files } = readIndex();
    const sortedFiles = [...files].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 200);
    const onlineUsers = users.filter((u) => u.isOnline).length;
    const guestUsers = users.filter((u) => u.isGuest).length;

    res.json({
      stats: {
        totalUsers: users.length,
        onlineUsers,
        offlineUsers: users.length - onlineUsers,
        accountUsers: users.length - guestUsers,
        guestUsers,
        businessUsers: users.filter((u) => u.businessProfile?.enabled).length,
        suspendedUsers: users.filter((u) => u.suspended).length,
        totalConversations: Object.keys(relayDbState.conversations).length,
        totalGroups: groups.length,
        totalMessages,
        activeStatuses: statuses.length,
        openReports: reports.filter((r) => r.status === 'open').length,
        storedFiles: files.length,
      },
      users,
      groups,
      statuses,
      files: sortedFiles,
      reports,
      announcements: relayDbState.announcements,
    });
  });

  app.patch('/api/admin/users/:uid', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const targetUid = sanitizeText(req.params.uid, 128);
    const prof = relayDbState.profiles[targetUid];
    if (!prof) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const now = new Date().toISOString();
    if (typeof req.body?.nickname === 'string') {
      const nick = sanitizeText(req.body.nickname, 32);
      if (nick.length < 2) {
        res.status(400).json({ error: 'Display name must be at least 2 characters.' });
        return;
      }
      prof.nickname = nick;
    }

    if (req.body?.username !== undefined) {
      const nextU = normalizeUsernameServer(req.body.username);
      if (nextU && nextU.length < 3) {
        res.status(400).json({ error: 'Username must be 3–24 characters.' });
        return;
      }
      if (nextU && relayDbState.usernameDirectory[nextU] && relayDbState.usernameDirectory[nextU].uid !== targetUid) {
        res.status(409).json({ error: 'That username is already taken.' });
        return;
      }
      if (prof.username && prof.username !== nextU) {
        delete relayDbState.usernameDirectory[prof.username];
      }
      if (nextU) prof.username = nextU;
      else delete prof.username;
    }

    if (typeof req.body?.uniqueCode === 'string') {
      const cleaned = req.body.uniqueCode.replace(/[-\s]/g, '').trim();
      if (cleaned && cleaned !== prof.uniqueCode) {
        if (!/^[0-9]{10}$/.test(cleaned)) {
          res.status(400).json({ error: 'Unique code must be exactly 10 digits.' });
          return;
        }
        const conflict = Object.values(relayDbState.profiles).find(
          (p) => p.uid !== targetUid && normalizeCodeInput(p.uniqueCode) === cleaned,
        );
        if (conflict || (relayDbState.codeDirectory[cleaned] && relayDbState.codeDirectory[cleaned].uid !== targetUid)) {
          res.status(409).json({ error: 'That 10-digit unique code is already claimed.' });
          return;
        }
        delete relayDbState.codeDirectory[prof.uniqueCode];
        prof.uniqueCode = cleaned;
      }
    }

    if (typeof req.body?.bio === 'string') {
      prof.bio = sanitizeText(req.body.bio, 160);
    }
    if (req.body?.privacy === 'public' || req.body?.privacy === 'private') {
      prof.privacy = req.body.privacy;
    }
    if (req.body?.businessProfile && typeof req.body.businessProfile === 'object') {
      const merged = sanitizeBusinessProfile(
        { ...(prof.businessProfile || {}), ...req.body.businessProfile },
        prof.businessProfile,
      );
      if (typeof req.body.businessProfile.verified === 'boolean') {
        merged.verified = req.body.businessProfile.verified;
      }
      prof.businessProfile = merged;
    }

    prof.updatedAt = now;
    reconcileRelayDirectoryIndexes(relayDbState);
    await persistRelayDb();
    emitBroadcast('peer_updated', { profile: prof });
    res.json({ profile: prof });
  });

  app.post('/api/admin/users/:uid/suspend', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const targetUid = sanitizeText(req.params.uid, 128);
    const prof = relayDbState.profiles[targetUid];
    if (!prof) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const suspended = Boolean(req.body?.suspended);
    prof.suspended = suspended;
    prof.updatedAt = new Date().toISOString();
    if (relayDbState.codeDirectory[prof.uniqueCode]) {
      relayDbState.codeDirectory[prof.uniqueCode].suspended = suspended;
    }
    await persistRelayDb();
    emitToUsers([targetUid], 'account_status', { suspended });
    res.json({ profile: prof });
  });

  app.delete('/api/admin/files/:id', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const fileId = sanitizeText(req.params.id, 128);
    const filePath = resolveStoredFilePath(fileId);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }
    const { files } = readIndex();
    const exists = files.some((f) => f.id === fileId);
    if (!exists) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    await enqueueIndexUpdate((curr) => curr.filter((f) => f.id !== fileId));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ deleted: true, id: fileId });
  });

  app.delete('/api/admin/conversations/:id/messages/:msgId', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const conv = relayDbState.conversations[req.params.id];
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const list = relayDbState.messages[conv.conversationId] || [];
    const msg = list.find((m) => m.id === req.params.msgId);
    if (!msg) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    // Zero-trace moderation: never modifies readBy, deliveredTo, or unreadCounts
    const now = new Date().toISOString();
    msg.text = 'This message was removed by moderation';
    msg.deletedForEveryone = true;
    delete msg.fileUrl;
    delete msg.fileName;
    delete msg.attachments;
    msg.updatedAt = now;
    if (list[list.length - 1]?.id === msg.id) {
      conv.lastMessageText = msg.text;
    }
    await persistRelayDb();
    emitToUsers(conv.participantIds, 'message_updated', {
      conversationId: conv.conversationId,
      message: msg,
      conversation: conv,
    });
    res.json({ message: msg });
  });

  app.post('/api/admin/reports/:id', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const rep = relayDbState.reports[req.params.id];
    if (!rep) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }
    const status = sanitizeText(req.body?.status, 16) as RelayReport['status'];
    if (!['open', 'reviewed', 'resolved'].includes(status)) {
      res.status(400).json({ error: 'Invalid report status' });
      return;
    }
    rep.status = status;
    rep.updatedAt = new Date().toISOString();
    await persistRelayDb();
    res.json({ report: rep });
  });

  app.delete('/api/admin/groups/:id', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const conv = relayDbState.conversations[req.params.id];
    if (!conv || !conv.isGroup) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    const participants = [...conv.participantIds];
    delete relayDbState.conversations[req.params.id];
    delete relayDbState.messages[req.params.id];
    await persistRelayDb();
    emitToUsers(participants, 'group_removed', { conversationId: req.params.id });
    res.json({ ok: true });
  });

  app.delete('/api/admin/users/:uid', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const targetUid = sanitizeText(req.params.uid, 128);
    if (!targetUid || targetUid === authCtx.uid) {
      res.status(400).json({ error: 'Cannot delete the active admin session account.' });
      return;
    }
    const prof = relayDbState.profiles[targetUid];
    const priv = relayDbState.privateUsers[targetUid];
    if (!prof && !priv) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (prof?.uniqueCode) delete relayDbState.codeDirectory[prof.uniqueCode];
    if (prof?.username) delete relayDbState.usernameDirectory[prof.username];
    delete relayDbState.profiles[targetUid];
    delete relayDbState.privateUsers[targetUid];
    presenceMap.delete(targetUid);

    for (const [id, r] of Object.entries(relayDbState.friendRequests)) {
      if (r.participantIds.includes(targetUid)) delete relayDbState.friendRequests[id];
    }
    for (const [id, f] of Object.entries(relayDbState.friendships)) {
      if (f.participantIds.includes(targetUid)) delete relayDbState.friendships[id];
    }
    for (const [id, b] of Object.entries(relayDbState.blocks)) {
      if (b.blockerUid === targetUid || b.blockedUid === targetUid) delete relayDbState.blocks[id];
    }
    for (const [id, st] of Object.entries(relayDbState.statuses)) {
      if (st.uid === targetUid) delete relayDbState.statuses[id];
    }

    for (const [convId, conv] of Object.entries(relayDbState.conversations)) {
      if (!conv.participantIds.includes(targetUid)) continue;
      if (!conv.isGroup) {
        delete relayDbState.conversations[convId];
        delete relayDbState.messages[convId];
        emitToUsers(
          conv.participantIds.filter((p) => p !== targetUid),
          'conversation_removed',
          { conversationId: convId },
        );
      } else {
        conv.participantIds = conv.participantIds.filter((p) => p !== targetUid);
        conv.groupAdminIds = (conv.groupAdminIds || []).filter((p) => p !== targetUid);
        conv.groupModeratorIds = (conv.groupModeratorIds || []).filter((p) => p !== targetUid);
        if (conv.participantIds.length === 0) {
          delete relayDbState.conversations[convId];
          delete relayDbState.messages[convId];
        } else {
          emitToUsers(conv.participantIds, 'conversation_updated', { conversation: conv });
        }
      }
    }

    const { files } = readIndex();
    const toDelete = files.filter((f) => f.ownerUid === targetUid);
    for (const f of toDelete) {
      const p = resolveStoredFilePath(f.id);
      if (p && fs.existsSync(p)) fs.unlinkSync(p);
    }
    await enqueueIndexUpdate((curr) => curr.filter((f) => f.ownerUid !== targetUid));

    if (supabaseAdmin && hasSupabaseServiceRole && !prof?.isGuest) {
      await supabaseAdmin.from('profiles').delete().eq('uid', targetUid);
      await supabaseAdmin.from('code_directory').delete().eq('uid', targetUid);
      await supabaseAdmin.from('username_directory').delete().eq('uid', targetUid);
      await supabaseAdmin.from('users_private').delete().eq('uid', targetUid);
      await supabaseAdmin.auth.admin.deleteUser(targetUid).catch(() => {});
    }

    await persistRelayDb();
    emitToUsers([targetUid], 'account_deleted', { uid: targetUid });
    res.json({ deleted: true, uid: targetUid });
  });

  app.get('/api/admin/conversations', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;

    const filterUid = sanitizeText(
      typeof req.query.uid === 'string' ? req.query.uid : '',
      128,
    );

    const sortedConvs = Object.values(relayDbState.conversations)
      .filter((conv) => !filterUid || conv.participantIds.includes(filterUid))
      .sort((a, b) => ((a.lastMessageAt || '') < (b.lastMessageAt || '') ? 1 : -1));

    // Strictly zero-trace read: never mutates readBy, deliveredTo, unreadCounts, or presenceMap
    const neededUids = new Set<string>();
    sortedConvs.forEach((conv) => conv.participantIds.forEach((pUid) => neededUids.add(pUid)));
    const peersMap = await buildPeersForUids(neededUids);

    const items = sortedConvs.map((conv) => {
      const participants = conv.participantIds.map((pUid) => {
        const prof = peersMap[pUid] || relayDbState.profiles[pUid];
        return {
          uid: pUid,
          nickname: prof?.nickname || 'Unknown User',
          username: prof?.username,
          uniqueCode: prof?.uniqueCode || '',
          avatarUrl: prof?.avatarUrl || '',
          isGuest: Boolean(prof?.isGuest),
          suspended: Boolean(prof?.suspended),
        };
      });
      const msgs = relayDbState.messages[conv.conversationId] || [];
      return {
        conversation: conv,
        participants,
        messageCount: msgs.length,
      };
    });

    res.json({ conversations: items });
  });

  app.get('/api/admin/conversations/:id/messages', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const conv = relayDbState.conversations[req.params.id];
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = relayDbState.messages[conv.conversationId] || [];
    const uidSet = new Set<string>(conv.participantIds);
    messages.forEach((m) => {
      if (m.senderId) uidSet.add(m.senderId);
    });
    // Strictly zero-trace read: never modifies readBy, deliveredTo, unreadCounts, or presenceMap
    const participants = await buildPeersForUids(uidSet);
    res.json({ conversation: conv, participants, messages });
  });

  app.post('/api/admin/send-message', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;

    const text = sanitizeText(req.body?.text, 4000);
    const requestedFrom = sanitizeText(req.body?.fromUid, 128);
    const toUid = sanitizeText(req.body?.toUid, 128);
    const conversationIdParam = sanitizeText(req.body?.conversationId, 128);
    const clientMsgId = sanitizeText(req.body?.clientMsgId, 128);
    const replyToId = sanitizeText(req.body?.replyToId, 128);
    const replyToText = sanitizeText(req.body?.replyToText, 300);
    const replyToSenderName = sanitizeText(req.body?.replyToSenderName, 80);

    if (!text) {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }

    const senderUid = requestedFrom && requestedFrom !== 'ADMIN' ? requestedFrom : authCtx.uid;
    let senderProfile = await ensureRelayProfileByUid(senderUid);
    if (!senderProfile && senderUid === authCtx.uid) {
      const nowIso = new Date().toISOString();
      const adminCode = generateAtomicUniqueCode(authCtx.uid);
      delete relayDbState.pendingCodeReservations[adminCode];
      senderProfile = {
        uid: authCtx.uid,
        nickname: 'Binary Messenger Admin',
        avatarUrl: '/pwa-192x192.png',
        uniqueCode: adminCode,
        privacy: 'public',
        bio: 'Official Binary Messenger Administrator',
        isGuest: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      relayDbState.profiles[authCtx.uid] = senderProfile;
      relayDbState.codeDirectory[adminCode] = {
        code: adminCode,
        uid: authCtx.uid,
        nickname: senderProfile.nickname,
        avatarUrl: senderProfile.avatarUrl,
        privacy: 'public',
        isGuest: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    if (!senderProfile) {
      res.status(404).json({ error: 'Selected sender profile not found.' });
      return;
    }

    let conv: RelayConversation | undefined;
    if (conversationIdParam) {
      conv = relayDbState.conversations[conversationIdParam];
      if (!conv) {
        res.status(404).json({ error: 'Target conversation not found.' });
        return;
      }
    } else {
      if (!toUid || toUid === senderUid) {
        res.status(400).json({ error: 'Choose a recipient distinct from the sender.' });
        return;
      }
      const recipientProfile = await ensureRelayProfileByUid(toUid);
      if (!recipientProfile) {
        res.status(404).json({ error: 'Recipient user not found.' });
        return;
      }
      const dmId = senderUid < toUid ? `${senderUid}_${toUid}` : `${toUid}_${senderUid}`;
      conv = relayDbState.conversations[dmId];
      if (!conv) {
        const now = new Date().toISOString();
        conv = {
          conversationId: dmId,
          isGroup: false,
          participantIds: [senderUid, toUid].sort(),
          requesterId: senderUid,
          recipientId: toUid,
          status: 'active',
          lastMessageText: text.slice(0, 400),
          lastMessageType: 'text',
          lastMessageSenderId: senderUid,
          lastMessageReadBy: [senderUid],
          lastMessageAt: now,
          unreadCounts: { [senderUid]: 0, [toUid]: 0 },
          createdAt: now,
          updatedAt: now,
        };
        relayDbState.conversations[dmId] = conv;
      } else if (conv.status !== 'active') {
        conv.status = 'active';
      }
    }

    const now = new Date().toISOString();
    const msg: RelayMessage = {
      id: crypto.randomUUID(),
      senderId: senderUid,
      type: 'text',
      text,
      ...(clientMsgId ? { clientMsgId } : {}),
      ...(replyToId ? { replyToId } : {}),
      ...(replyToText ? { replyToText } : {}),
      ...(replyToSenderName ? { replyToSenderName } : {}),
      reactions: {},
      readBy: [senderUid],
      deliveredTo: [senderUid],
      createdAt: now,
    };

    if (!relayDbState.messages[conv.conversationId]) {
      relayDbState.messages[conv.conversationId] = [];
    }
    relayDbState.messages[conv.conversationId].push(msg);

    conv.lastMessageText = text.slice(0, 400);
    conv.lastMessageType = 'text';
    conv.lastMessageSenderId = senderUid;
    conv.lastMessageReadBy = [senderUid];
    conv.lastMessageAt = now;
    conv.updatedAt = now;
    conv.unreadCounts = conv.unreadCounts || {};
    conv.participantIds.forEach((pUid) => {
      if (pUid === senderUid) conv!.unreadCounts![pUid] = 0;
      else conv!.unreadCounts![pUid] = (conv!.unreadCounts![pUid] || 0) + 1;
    });

    await persistRelayDb();
    emitToUsers(conv.participantIds, 'message_created', {
      conversationId: conv.conversationId,
      message: msg,
      conversation: conv,
      senderProfile,
    });
    res.status(201).json({ message: msg, conversation: conv, senderProfile });
  });

  app.post('/api/admin/announcements', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    const title = sanitizeText(req.body?.title, 120);
    const message = sanitizeText(req.body?.message, 600);
    if (title.length < 2 || message.length < 2) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const ann: RelayAnnouncement = {
      id: crypto.randomUUID(),
      title,
      message,
      createdBy: authCtx.uid,
      active: true,
      createdAt: new Date().toISOString(),
    };
    relayDbState.announcements.unshift(ann);
    await persistRelayDb();
    emitBroadcast('announcement', { announcement: ann });
    res.status(201).json({ announcement: ann });
  });

  app.delete('/api/admin/announcements/:id', async (req, res) => {
    const authCtx = await requireAdminAuth(req, res);
    if (!authCtx) return;
    relayDbState.announcements = relayDbState.announcements.filter((a) => a.id !== req.params.id);
    await persistRelayDb();
    emitBroadcast('announcement_removed', { id: req.params.id });
    res.json({ ok: true });
  });

  // --- Universal File Storage Endpoints (Google + Guest Users) ---
  app.get('/api/storage/files', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const { files } = readIndex();
    const userFiles = files
      .filter((f) => f.ownerUid === authCtx.uid)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const totalBytes = userFiles.reduce((sum, f) => sum + f.size, 0);
    res.json({
      files: userFiles,
      totalBytes,
      fileCount: userFiles.length,
      quotaBytes: 500 * 1024 * 1024,
    });
  });

  app.post('/api/storage/upload', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    upload.single('file')(req, res, async (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'File upload failed';
        res.status(400).json({ error: message });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }

      const fileId = path.basename(req.file.filename, '.bin');
      if (!UUID_REGEX.test(fileId)) {
        res.status(500).json({ error: 'Invalid generated file identifier' });
        return;
      }

      const cleanName =
        path.basename(req.file.originalname || 'file').replace(/[\r\n"]/g, '_').slice(0, 200) ||
        'file';
      const mimeType = (req.file.mimetype || 'application/octet-stream').slice(0, 120);
      const category = detectCategory(mimeType, cleanName);
      const record: StoredFileMeta = {
        id: fileId,
        ownerUid: authCtx.uid,
        originalName: cleanName,
        mimeType,
        size: req.file.size,
        category,
        url: `/api/storage/file/${fileId}`,
        createdAt: new Date().toISOString(),
      };

      await enqueueIndexUpdate((files) => [record, ...files]);
      res.status(201).json(record);
    });
  });

  app.get('/api/storage/file/:fileId', (req, res) => {
    const { fileId } = req.params;
    const filePath = resolveStoredFilePath(fileId);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const { files } = readIndex();
    const meta = files.find((f) => f.id === fileId);
    const mimeType = meta?.mimeType || 'application/octet-stream';
    const fileName = meta?.originalName || `${fileId}.bin`;
    const stat = fs.statSync(filePath);
    const forceDownload = req.query.download === '1';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');

    const safeInline = !forceDownload && SAFE_INLINE_MIMES.has(mimeType.toLowerCase());
    const encodedName = encodeURIComponent(fileName);
    res.setHeader(
      'Content-Disposition',
      `${safeInline ? 'inline' : 'attachment'}; filename="${fileName.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`,
    );
    res.setHeader('Content-Type', safeInline ? mimeType : 'application/octet-stream');

    const rangeHeader = req.headers.range;
    if (rangeHeader && safeInline) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (Number.isNaN(start) || start >= stat.size || end >= stat.size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(filePath).pipe(res);
  });

  app.delete('/api/storage/file/:fileId', async (req, res) => {
    const authCtx = await authenticateRequest(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const { fileId } = req.params;
    const filePath = resolveStoredFilePath(fileId);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid file ID' });
      return;
    }

    const { files } = readIndex();
    const target = files.find((f) => f.id === fileId);
    if (!target) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    if (target.ownerUid !== authCtx.uid && !authCtx.isAdmin) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    await enqueueIndexUpdate((curr) => curr.filter((f) => f.id !== fileId));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ deleted: true, id: fileId });
  });

  app.get(['/robots.txt', '//robots.txt', '/robots.txt/'], (req, res) => {
    const baseUrl = resolvePublicBaseUrl({
      appUrl: process.env.APP_URL,
      forwardedProto: Array.isArray(req.headers['x-forwarded-proto'])
        ? req.headers['x-forwarded-proto'][0]
        : req.headers['x-forwarded-proto'],
      forwardedHost: Array.isArray(req.headers['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req.headers['x-forwarded-host'],
      host: req.headers.host,
    });
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(200).send(buildRobotsTxt(baseUrl));
  });

  app.get(['/sitemap.xml', '//sitemap.xml', '/sitemap.xml/'], (req, res) => {
    const baseUrl = resolvePublicBaseUrl({
      appUrl: process.env.APP_URL,
      forwardedProto: Array.isArray(req.headers['x-forwarded-proto'])
        ? req.headers['x-forwarded-proto'][0]
        : req.headers['x-forwarded-proto'],
      forwardedHost: Array.isArray(req.headers['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req.headers['x-forwarded-host'],
      host: req.headers.host,
    });
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.status(200).send(buildSitemapXml(baseUrl));
  });

  app.get('/google8b4b5e2da84a6f16.html', (_req, res) => {
    const verificationFile = path.resolve(process.cwd(), 'public', 'google8b4b5e2da84a6f16.html');
    if (fs.existsSync(verificationFile)) {
      res.type('text/html; charset=utf-8').sendFile(verificationFile);
      return;
    }
    res.type('text/html; charset=utf-8').send('google-site-verification: google8b4b5e2da84a6f16.html');
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Binary Messenger server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
