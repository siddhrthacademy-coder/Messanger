import { supabase } from '../lib/supabase';
import {
  classifyDirectoryQuery,
  strictSearchDirectoryEntries,
} from '../utils/chatLogic';
import {
  getActiveBearerToken,
  getCachedBearerTokenSync,
  getTabClientId,
} from './authSession';
import type {
  AdminReport,
  AnnouncementBanner,
  BlockRecord,
  BusinessProfile,
  CallMode,
  CallSession,
  ChatMessage,
  CodeDirectoryEntry,
  Conversation,
  FriendRequestRecord,
  FriendshipRecord,
  MessageAttachmentItem,
  PresenceState,
  StatusMusicTrack,
  StatusStory,
  StoredFileRecord,
  UserProfile,
  UserSettings,
} from '../types/chat';

async function authFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const buildHeaders = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return headers;
  };

  let token = await getActiveBearerToken();
  let res = await fetch(url, { ...init, headers: buildHeaders(token) });

  // Refresh Supabase JWT automatically on 401 before failing
  if (res.status === 401 && supabase) {
    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    const nextToken = refreshed?.data?.session?.access_token;
    if (nextToken && nextToken !== token) {
      token = nextToken;
      res = await fetch(url, { ...init, headers: buildHeaders(token) });
    }
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function generateServerUniqueCode(): Promise<string> {
  const res = await authFetch<{ code: string }>('/api/code/generate', { method: 'POST' });
  return res.code;
}

export async function syncProfileToDirectory(params: {
  nickname: string;
  username?: string;
  avatarUrl: string;
  uniqueCode: string;
  privacy: 'public' | 'private';
  bio: string;
  businessProfile?: BusinessProfile;
  settings?: UserSettings;
}): Promise<{ profile: UserProfile; settings: UserSettings }> {
  return authFetch('/api/directory/sync', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function lookupDirectoryExact(params: {
  code?: string;
  username?: string;
}): Promise<CodeDirectoryEntry | null> {
  const qs = new URLSearchParams();
  if (params.code) qs.set('code', params.code);
  if (params.username) qs.set('username', params.username);
  const res = await authFetch<{ entry: CodeDirectoryEntry | null }>(
    `/api/directory/lookup?${qs.toString()}`,
  );
  return res.entry;
}

export async function checkCodeAvailability(
  code: string,
): Promise<{ code: string; available: boolean; reason?: string }> {
  return authFetch(`/api/code/check?code=${encodeURIComponent(code)}`);
}

export async function searchDirectoryUsers(
  query: string,
  currentUid?: string,
): Promise<CodeDirectoryEntry[]> {
  const classified = classifyDirectoryQuery(query);
  if (classified.mode === 'partial_code') {
    return [];
  }

  const serverUsers: CodeDirectoryEntry[] = [];
  try {
    const res = await authFetch<{ users: CodeDirectoryEntry[] }>(
      `/api/directory/search?q=${encodeURIComponent(query)}`,
    );
    if (Array.isArray(res.users)) {
      serverUsers.push(...res.users);
    }
  } catch {
    // Fall through to Supabase client fallback below
  }

  const supabaseUsers: CodeDirectoryEntry[] = [];
  if (supabase) {
    try {
      const { data: sess } = await supabase.auth.getSession();
      if (sess.session?.user) {
        let dirQb = supabase
          .from('code_directory')
          .select('code, uid, nickname, username, avatar_url, privacy, bio, is_guest')
          .limit(100);
        let profQb = supabase
          .from('profiles')
          .select('unique_code, uid, nickname, username, avatar_url, privacy, bio, is_guest')
          .limit(100);
        if (classified.mode === 'full_code') {
          dirQb = dirQb.eq('code', classified.digits);
          profQb = profQb.eq('unique_code', classified.digits);
        } else if (classified.mode === 'text' && classified.cleanText) {
          const safe = classified.cleanText.replace(/[%_,()]/g, '');
          if (safe) {
            const orClause = `username.ilike.%${safe}%,nickname.ilike.%${safe}%`;
            dirQb = dirQb.or(orClause);
            profQb = profQb.or(orClause);
          }
        }
        const [{ data: dirData }, { data: profData }] = await Promise.all([dirQb, profQb]);
        if (Array.isArray(dirData)) {
          dirData.forEach((row) => {
            supabaseUsers.push({
              code: String(row.code || ''),
              uid: String(row.uid || ''),
              nickname: String(row.nickname || 'Binary Messenger User'),
              ...(row.username ? { username: String(row.username) } : {}),
              avatarUrl: String(row.avatar_url || ''),
              privacy: row.privacy === 'private' ? 'private' : 'public',
              bio: String(row.bio || ''),
              isGuest: Boolean(row.is_guest),
            });
          });
        }
        if (Array.isArray(profData)) {
          profData.forEach((row) => {
            supabaseUsers.push({
              code: String(row.unique_code || ''),
              uid: String(row.uid || ''),
              nickname: String(row.nickname || 'Binary Messenger User'),
              ...(row.username ? { username: String(row.username) } : {}),
              avatarUrl: String(row.avatar_url || ''),
              privacy: row.privacy === 'private' ? 'private' : 'public',
              bio: String(row.bio || ''),
              isGuest: Boolean(row.is_guest),
            });
          });
        }
      }
    } catch {
      // Ignore fallback error
    }
  }

  return strictSearchDirectoryEntries(
    [...serverUsers, ...supabaseUsers],
    query,
    currentUid,
    50,
  );
}

export async function fetchPeerProfilesBatch(
  uids: string[],
): Promise<Record<string, UserProfile>> {
  const unique = Array.from(new Set(uids.filter(Boolean))).slice(0, 100);
  if (unique.length === 0) return {};
  const res = await authFetch<{ profiles: Record<string, UserProfile> }>(
    `/api/directory/profiles?uids=${encodeURIComponent(unique.join(','))}`,
  );
  return res.profiles || {};
}

export interface RelayBootstrapData {
  profile: UserProfile | null;
  isAdmin?: boolean;
  email?: string;
  settings: UserSettings;
  activeSessions: { id: string; label: string; lastActiveAt: string }[];
  conversations: Conversation[];
  peers: Record<string, UserProfile>;
  friendRequests: FriendRequestRecord[];
  friendships: FriendshipRecord[];
  blocks: BlockRecord[];
  statuses: StatusStory[];
  calls: CallSession[];
  announcements: AnnouncementBanner[];
}

export async function fetchRelayBootstrap(): Promise<RelayBootstrapData> {
  return authFetch('/api/relay/bootstrap');
}

export async function updateRelayProfile(params: {
  nickname?: string;
  username?: string;
  uniqueCode?: string;
  avatarUrl?: string;
  privacy?: 'public' | 'private';
  bio?: string;
  businessProfile?: BusinessProfile;
  settings?: Partial<UserSettings>;
}): Promise<{ profile: UserProfile; settings: UserSettings }> {
  return authFetch('/api/relay/profile', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function deleteAccountEverywhere(): Promise<void> {
  await authFetch('/api/auth/delete-account', { method: 'POST' });
}

export async function startRelayConversation(targetUid: string): Promise<{
  conversation: Conversation;
  peer: UserProfile;
}> {
  return authFetch('/api/relay/conversations/start', {
    method: 'POST',
    body: JSON.stringify({ targetUid }),
  });
}

export async function respondRelayConversation(
  conversationId: string,
  decision: 'active' | 'declined',
): Promise<Conversation> {
  const res = await authFetch<{ conversation: Conversation }>(
    `/api/relay/conversations/${encodeURIComponent(conversationId)}/respond`,
    {
      method: 'POST',
      body: JSON.stringify({ decision }),
    },
  );
  return res.conversation;
}

export async function updateConversationMeta(
  conversationId: string,
  patch: {
    pinned?: boolean;
    archived?: boolean;
    muted?: boolean;
    favorited?: boolean;
    labels?: string[];
    disappearingHours?: number;
    pinnedMessageId?: string | null;
    pinnedMessageText?: string;
  },
): Promise<Conversation> {
  const res = await authFetch<{ conversation: Conversation }>(
    `/api/relay/conversations/${encodeURIComponent(conversationId)}/meta`,
    {
      method: 'POST',
      body: JSON.stringify(patch),
    },
  );
  return res.conversation;
}

export async function createGroupChat(params: {
  groupName: string;
  groupDescription?: string;
  groupAvatar?: string;
  memberUids: string[];
}): Promise<Conversation> {
  const res = await authFetch<{ conversation: Conversation }>('/api/relay/groups', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.conversation;
}

export async function manageGroupChat(
  conversationId: string,
  payload: Record<string, unknown>,
): Promise<Conversation> {
  const res = await authFetch<{ conversation: Conversation }>(
    `/api/relay/groups/${encodeURIComponent(conversationId)}/manage`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return res.conversation;
}

export async function joinGroupByInvite(inviteCode: string): Promise<Conversation> {
  const res = await authFetch<{ conversation: Conversation }>(
    `/api/relay/groups/join/${encodeURIComponent(inviteCode)}`,
    { method: 'POST' },
  );
  return res.conversation;
}

export async function fetchConversationMessages(
  conversationId: string,
  opts: { limit?: number; beforeId?: string } = {},
): Promise<{ messages: ChatMessage[]; hasMore: boolean; peers?: Record<string, UserProfile> }> {
  const qs = new URLSearchParams();
  if (opts.limit) qs.set('limit', String(opts.limit));
  if (opts.beforeId) qs.set('beforeId', opts.beforeId);
  return authFetch(
    `/api/relay/conversations/${encodeURIComponent(conversationId)}/messages?${qs.toString()}`,
  );
}

export async function sendRelayMessage(
  conversationId: string,
  payload: {
    type: ChatMessage['type'];
    text: string;
    clientMsgId?: string;
    fileId?: string;
    fileName?: string;
    fileSize?: number;
    fileMime?: string;
    fileUrl?: string;
    attachments?: MessageAttachmentItem[];
    voiceDurationSec?: number;
    callMode?: CallMode;
    callDurationSec?: number;
    replyToId?: string;
    replyToText?: string;
    replyToSenderName?: string;
    forwardedFrom?: string;
  },
): Promise<{
  message: ChatMessage;
  conversation: Conversation;
  senderProfile?: UserProfile;
  clientMsgId?: string;
}> {
  return authFetch(`/api/relay/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function mutateRelayMessage(
  conversationId: string,
  msgId: string,
  payload: {
    action: 'edit' | 'deleteForEveryone' | 'deleteForMe' | 'star' | 'react' | 'markRead';
    text?: string;
    emoji?: string;
  },
): Promise<{ message: ChatMessage; conversation: Conversation }> {
  return authFetch(
    `/api/relay/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(msgId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

export async function markRelayConversationRead(conversationId: string): Promise<void> {
  await authFetch(`/api/relay/conversations/${encodeURIComponent(conversationId)}/read`, {
    method: 'POST',
  });
}

// Presence & Typing
export async function sendPresenceHeartbeat(
  online = true,
  opts?: { keepalive?: boolean },
): Promise<void> {
  await authFetch('/api/presence/heartbeat', {
    method: 'POST',
    keepalive: Boolean(opts?.keepalive),
    body: JSON.stringify({ online, tabId: getTabClientId() }),
  }).catch(() => {});
}

export function sendOfflinePresenceBeacon(): void {
  const token = getCachedBearerTokenSync();
  if (!token) return;
  try {
    void fetch('/api/presence/heartbeat', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ online: false, tabId: getTabClientId() }),
    }).catch(() => {});
  } catch {
    // Ignore unload errors
  }
}

export async function sendTypingIndicator(conversationId: string, isTyping: boolean): Promise<void> {
  await authFetch('/api/presence/typing', {
    method: 'POST',
    body: JSON.stringify({ conversationId, isTyping, tabId: getTabClientId() }),
  }).catch(() => {});
}

export async function fetchPresenceBatch(uids: string[]): Promise<Record<string, PresenceState>> {
  if (uids.length === 0) return {};
  const res = await authFetch<{ presence: Record<string, PresenceState> }>(
    `/api/presence?uids=${encodeURIComponent(uids.join(','))}`,
  );
  return res.presence || {};
}

// Friends & Blocks
export async function sendFriendRequestApi(toUid: string): Promise<FriendRequestRecord> {
  const res = await authFetch<{ request: FriendRequestRecord }>('/api/relay/friends/request', {
    method: 'POST',
    body: JSON.stringify({ toUid }),
  });
  return res.request;
}

export async function respondFriendRequestApi(
  requestId: string,
  decision: 'accepted' | 'rejected' | 'cancelled',
): Promise<FriendRequestRecord> {
  const res = await authFetch<{ request: FriendRequestRecord }>(
    `/api/relay/friends/request/${encodeURIComponent(requestId)}/respond`,
    {
      method: 'POST',
      body: JSON.stringify({ decision }),
    },
  );
  return res.request;
}

export async function removeFriendApi(peerUid: string): Promise<void> {
  await authFetch(`/api/relay/friends/${encodeURIComponent(peerUid)}`, {
    method: 'DELETE',
  });
}

export async function blockUserApi(blockedUid: string): Promise<BlockRecord> {
  const res = await authFetch<{ block: BlockRecord }>('/api/relay/blocks', {
    method: 'POST',
    body: JSON.stringify({ blockedUid }),
  });
  return res.block;
}

export async function unblockUserApi(targetUid: string): Promise<void> {
  await authFetch(`/api/relay/blocks/${encodeURIComponent(targetUid)}`, {
    method: 'DELETE',
  });
}

// Statuses (WhatsApp Status Updates)
export async function createStatusApi(params: {
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor?: string;
  mediaUrl?: string;
  music?: StatusMusicTrack;
  privacy: 'everyone' | 'friends';
}): Promise<StatusStory> {
  const res = await authFetch<{ status: StatusStory }>('/api/relay/statuses', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.status;
}

export async function createStatusBatchApi(params: {
  slides: Array<{
    type: 'text' | 'image' | 'video';
    text: string;
    bgColor?: string;
    mediaUrl?: string;
  }>;
  music?: StatusMusicTrack;
  privacy: 'everyone' | 'friends';
}): Promise<StatusStory[]> {
  const res = await authFetch<{ statuses: StatusStory[] }>('/api/relay/statuses/batch', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.statuses;
}

export async function viewStatusApi(statusId: string): Promise<StatusStory> {
  const res = await authFetch<{ status: StatusStory }>(
    `/api/relay/statuses/${encodeURIComponent(statusId)}/view`,
    { method: 'POST' },
  );
  return res.status;
}

export async function reactStatusApi(statusId: string, emoji: string): Promise<StatusStory> {
  const res = await authFetch<{ status: StatusStory }>(
    `/api/relay/statuses/${encodeURIComponent(statusId)}/react`,
    {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    },
  );
  return res.status;
}

export async function deleteStatusApi(statusId: string): Promise<void> {
  await authFetch(`/api/relay/statuses/${encodeURIComponent(statusId)}`, {
    method: 'DELETE',
  });
}

// Calls
export async function createRelayCall(params: {
  conversationId: string;
  calleeId: string;
  mode: CallMode;
  offer: { type: 'offer'; sdp: string };
}): Promise<CallSession> {
  const res = await authFetch<{ call: CallSession }>('/api/relay/calls', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.call;
}

export async function answerRelayCall(
  callId: string,
  answer: { type: 'answer'; sdp: string },
): Promise<{ call: CallSession; candidates: { offer: RTCIceCandidateInit[]; answer: RTCIceCandidateInit[] } }> {
  return authFetch(`/api/relay/calls/${encodeURIComponent(callId)}/answer`, {
    method: 'POST',
    body: JSON.stringify({ answer }),
  });
}

export async function updateRelayCallStatus(
  callId: string,
  status: 'declined' | 'ended' | 'missed',
  durationSec?: number,
): Promise<CallSession> {
  const res = await authFetch<{ call: CallSession }>(
    `/api/relay/calls/${encodeURIComponent(callId)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status, durationSec }),
    },
  );
  return res.call;
}

export async function sendRelayIceCandidate(
  callId: string,
  candidate: RTCIceCandidateInit,
): Promise<void> {
  await authFetch(`/api/relay/calls/${encodeURIComponent(callId)}/candidate`, {
    method: 'POST',
    body: JSON.stringify({ candidate }),
  }).catch(() => {});
}

export async function renegotiateRelayCall(
  callId: string,
  sdp: { type: 'offer' | 'answer'; sdp: string },
): Promise<void> {
  await authFetch(`/api/relay/calls/${encodeURIComponent(callId)}/renegotiate`, {
    method: 'POST',
    body: JSON.stringify({ sdp }),
  });
}

// Reports
export async function submitReportApi(params: {
  targetUid: string;
  targetConversationId?: string;
  reason: string;
  details?: string;
}): Promise<AdminReport> {
  const res = await authFetch<{ report: AdminReport }>('/api/relay/reports', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.report;
}

// Admin APIs
export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    onlineUsers: number;
    offlineUsers: number;
    accountUsers: number;
    guestUsers: number;
    businessUsers: number;
    suspendedUsers: number;
    totalConversations: number;
    totalGroups: number;
    totalMessages: number;
    activeStatuses: number;
    openReports: number;
    storedFiles: number;
  };
  users: (UserProfile & { email: string; isOnline?: boolean; lastSeen?: string | null })[];
  groups: Conversation[];
  statuses: StatusStory[];
  files: StoredFileRecord[];
  reports: AdminReport[];
  announcements: AnnouncementBanner[];
}

export async function fetchAdminOverview(): Promise<AdminOverviewData> {
  return authFetch('/api/admin/overview');
}

export async function adminToggleSuspendUser(uid: string, suspended: boolean): Promise<UserProfile> {
  const res = await authFetch<{ profile: UserProfile }>(
    `/api/admin/users/${encodeURIComponent(uid)}/suspend`,
    {
      method: 'POST',
      body: JSON.stringify({ suspended }),
    },
  );
  return res.profile;
}

export async function adminUpdateUser(
  uid: string,
  patch: {
    nickname?: string;
    username?: string;
    uniqueCode?: string;
    bio?: string;
    privacy?: 'public' | 'private';
    businessProfile?: Partial<BusinessProfile>;
  },
): Promise<UserProfile> {
  const res = await authFetch<{ profile: UserProfile }>(
    `/api/admin/users/${encodeURIComponent(uid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
  return res.profile;
}

export async function adminUpdateReportStatus(
  reportId: string,
  status: 'open' | 'reviewed' | 'resolved',
): Promise<AdminReport> {
  const res = await authFetch<{ report: AdminReport }>(
    `/api/admin/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'POST',
      body: JSON.stringify({ status }),
    },
  );
  return res.report;
}

export async function adminDeleteGroup(conversationId: string): Promise<void> {
  await authFetch(`/api/admin/groups/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
  });
}

export async function adminDeleteUser(uid: string): Promise<void> {
  await authFetch(`/api/admin/users/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
  });
}

export async function adminDeleteFile(fileId: string): Promise<void> {
  await authFetch(`/api/admin/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

export async function adminDeleteMessage(
  conversationId: string,
  msgId: string,
): Promise<ChatMessage> {
  const res = await authFetch<{ message: ChatMessage }>(
    `/api/admin/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(msgId)}`,
    { method: 'DELETE' },
  );
  return res.message;
}

export interface AdminConversationSummary {
  conversation: Conversation;
  participants: Array<{
    uid: string;
    nickname: string;
    username?: string;
    uniqueCode: string;
    avatarUrl: string;
    isGuest?: boolean;
    suspended?: boolean;
  }>;
  messageCount: number;
}

export async function fetchAdminConversations(
  uid?: string,
): Promise<AdminConversationSummary[]> {
  const qs = uid ? `?uid=${encodeURIComponent(uid)}` : '';
  const res = await authFetch<{ conversations: AdminConversationSummary[] }>(
    `/api/admin/conversations${qs}`,
  );
  return res.conversations || [];
}

export async function fetchAdminConversationMessages(conversationId: string): Promise<{
  conversation: Conversation;
  participants: Record<string, UserProfile>;
  messages: ChatMessage[];
}> {
  return authFetch(`/api/admin/conversations/${encodeURIComponent(conversationId)}/messages`);
}

export async function adminSendMessageAs(params: {
  fromUid: string;
  toUid?: string;
  conversationId?: string;
  text: string;
  clientMsgId?: string;
  replyToId?: string;
  replyToText?: string;
  replyToSenderName?: string;
}): Promise<{ message: ChatMessage; conversation: Conversation }> {
  return authFetch('/api/admin/send-message', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function adminCreateAnnouncement(params: {
  title: string;
  message: string;
}): Promise<AnnouncementBanner> {
  const res = await authFetch<{ announcement: AnnouncementBanner }>('/api/admin/announcements', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.announcement;
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  await authFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

