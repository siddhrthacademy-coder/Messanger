import type { ChatMessage, Conversation, UserProfile } from '../types/chat';
import {
  formatCodeSpaced,
  getDetailedMessageTickStatus,
  getDisplayName,
  type DetailedTickStatus,
} from './chatLogic';

export interface AdminParticipantSummary {
  uid: string;
  nickname: string;
  username?: string;
  uniqueCode: string;
  avatarUrl: string;
  isGuest?: boolean;
  suspended?: boolean;
}

export interface AdminConversationViewItem {
  conversation: Conversation;
  participants: AdminParticipantSummary[];
  messageCount: number;
}

export interface AdminConversationHeaderMeta {
  title: string;
  subtitle: string;
  avatarUrl: string;
  peerUid: string | null;
  rightPerspectiveUid: string;
  isGroup: boolean;
}

export interface AdminBubblePerspective {
  isRightAligned: boolean;
  showSenderName: boolean;
  senderDisplayName: string;
  senderAvatarUrl: string;
  tickStatus: DetailedTickStatus | null;
}

/**
 * Resolves which user's perspective ("You" on the right side in green bubbles) is active
 * for a given conversation.
 */
export function resolveActivePerspectiveUid(
  item: AdminConversationViewItem,
  requestedPerspectiveUid?: string | null,
): string {
  const req = (requestedPerspectiveUid || '').trim();
  if (req && item.conversation.participantIds.includes(req)) {
    return req;
  }
  return item.participants[0]?.uid || item.conversation.participantIds[0] || '';
}

/**
 * Filters conversations to the selected perspective user (if provided) and search query.
 */
export function filterConversationsForPerspective<T extends AdminConversationViewItem>(
  conversations: T[],
  perspectiveUid: string,
  searchQuery: string,
): T[] {
  const cleanUid = (perspectiveUid || '').trim();
  const q = (searchQuery || '').trim().toLowerCase();
  const digits = q.replace(/\D/g, '');

  return conversations.filter((item) => {
    if (cleanUid && !item.conversation.participantIds.includes(cleanUid)) {
      return false;
    }
    if (!q) return true;
    if ((item.conversation.groupName || '').toLowerCase().includes(q)) return true;
    if ((item.conversation.lastMessageText || '').toLowerCase().includes(q)) return true;

    return item.participants.some((p) => {
      if (cleanUid && p.uid === cleanUid) return false;
      return (
        p.nickname.toLowerCase().includes(q) ||
        (p.username || '').toLowerCase().includes(q) ||
        Boolean(digits && p.uniqueCode.includes(digits))
      );
    });
  });
}

/**
 * Computes an authentic WhatsApp/Relay sidebar or chat header label without exposing
 * admin surveillance terminology when viewing as a user.
 */
export function resolveAdminConversationHeader(
  item: AdminConversationViewItem,
  perspectiveUid?: string | null,
): AdminConversationHeaderMeta {
  const isGroup = Boolean(item.conversation.isGroup);
  const rightPerspectiveUid = resolveActivePerspectiveUid(item, perspectiveUid);

  if (isGroup) {
    return {
      title: item.conversation.groupName || 'Group Chat',
      subtitle: `${item.participants.length} members`,
      avatarUrl: item.conversation.groupAvatar || item.participants[0]?.avatarUrl || '',
      peerUid: null,
      rightPerspectiveUid,
      isGroup: true,
    };
  }

  const peer =
    item.participants.find((p) => p.uid !== rightPerspectiveUid) || item.participants[0] || null;
  const selfParticipant = item.participants.find((p) => p.uid === rightPerspectiveUid) || null;
  const isViewingSingleUser = Boolean(
    perspectiveUid && item.conversation.participantIds.includes(perspectiveUid),
  );

  if (!peer) {
    return {
      title: 'Direct Chat',
      subtitle: '',
      avatarUrl: '',
      peerUid: null,
      rightPerspectiveUid,
      isGroup: false,
    };
  }

  const peerName = getDisplayName(peer, 'Binary Messenger User');
  const subtitle = isViewingSingleUser
    ? peer.uniqueCode
      ? formatCodeSpaced(peer.uniqueCode)
      : 'Direct chat'
    : selfParticipant && selfParticipant.uid !== peer.uid
      ? `${getDisplayName(selfParticipant)} · ${peer.uniqueCode ? formatCodeSpaced(peer.uniqueCode) : ''}`.trim()
      : peer.uniqueCode
        ? formatCodeSpaced(peer.uniqueCode)
        : '';

  return {
    title: peerName,
    subtitle,
    avatarUrl: peer.avatarUrl || '',
    peerUid: peer.uid,
    rightPerspectiveUid,
    isGroup: false,
  };
}

/**
 * Resolves WhatsApp bubble alignment, sender header visibility, and passive tick status
 * strictly from stored readBy data (never mutating read receipts).
 */
export function resolveAdminBubblePerspective(
  msg: ChatMessage,
  activePerspectiveUid: string,
  isGroup: boolean,
  participantsMap: Record<string, UserProfile | AdminParticipantSummary>,
): AdminBubblePerspective {
  const isRightAligned = Boolean(activePerspectiveUid && msg.senderId === activePerspectiveUid);
  const sender = participantsMap[msg.senderId];
  return {
    isRightAligned,
    showSenderName: Boolean(isGroup && !isRightAligned),
    senderDisplayName: getDisplayName(sender, 'Member'),
    senderAvatarUrl: sender?.avatarUrl || '',
    tickStatus: isRightAligned ? getDetailedMessageTickStatus(msg, msg.senderId) : null,
  };
}

/**
 * Picks the default sender UID when replying from the stealth chat composer.
 */
export function resolveDefaultComposerSenderUid(
  item: AdminConversationViewItem,
  perspectiveUid: string,
  adminUid: string,
): string {
  const cleanPerspective = (perspectiveUid || '').trim();
  if (cleanPerspective && item.conversation.participantIds.includes(cleanPerspective)) {
    return cleanPerspective;
  }
  return item.participants[0]?.uid || adminUid;
}

export type AdminUserFilter =
  | 'all'
  | 'online'
  | 'offline'
  | 'accounts'
  | 'guests'
  | 'business'
  | 'suspended';

export interface AdminDirectoryUserLike {
  uid: string;
  nickname: string;
  username?: string;
  uniqueCode: string;
  email: string;
  isGuest?: boolean;
  suspended?: boolean;
  isOnline?: boolean;
  businessProfile?: {
    enabled?: boolean;
    verified?: boolean;
    businessName?: string;
  };
}

export interface AdminUserCounts {
  all: number;
  online: number;
  offline: number;
  accounts: number;
  guests: number;
  business: number;
  suspended: number;
}

export function computeAdminUserStats(users: AdminDirectoryUserLike[]): AdminUserCounts {
  let online = 0;
  let offline = 0;
  let accounts = 0;
  let guests = 0;
  let business = 0;
  let suspended = 0;

  for (const u of users) {
    if (u.isOnline) online += 1;
    else offline += 1;
    if (u.isGuest) guests += 1;
    else accounts += 1;
    if (u.businessProfile?.enabled) business += 1;
    if (u.suspended) suspended += 1;
  }

  return {
    all: users.length,
    online,
    offline,
    accounts,
    guests,
    business,
    suspended,
  };
}

export function filterAdminUsers<T extends AdminDirectoryUserLike>(
  users: T[],
  filter: AdminUserFilter,
  searchQuery: string,
): T[] {
  const q = (searchQuery || '').trim().toLowerCase();
  const digits = q.replace(/\D/g, '');

  return users.filter((u) => {
    if (filter === 'online' && !u.isOnline) return false;
    if (filter === 'offline' && u.isOnline) return false;
    if (filter === 'accounts' && u.isGuest) return false;
    if (filter === 'guests' && !u.isGuest) return false;
    if (filter === 'business' && !u.businessProfile?.enabled) return false;
    if (filter === 'suspended' && !u.suspended) return false;

    if (!q) return true;
    return (
      Boolean(digits && u.uniqueCode.includes(digits)) ||
      u.nickname.toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.businessProfile?.businessName || '').toLowerCase().includes(q)
    );
  });
}

