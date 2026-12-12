import type { FileCategory, PrivacyMode } from '../utils/chatLogic';

export type VisibilityScope = 'everyone' | 'friends' | 'nobody';
export type ThemeChoice = 'light' | 'dark' | 'system';
export type AccentColor = 'teal' | 'indigo' | 'rose' | 'amber' | 'emerald';
export type ChatWallpaper = 'clean' | 'grid' | 'warm' | 'slate';
export type FontSizeChoice = 'sm' | 'md' | 'lg';

export interface PrivacySettings {
  lastSeenVisibility: VisibilityScope;
  onlineVisibility: VisibilityScope;
  photoVisibility: VisibilityScope;
  bioVisibility: VisibilityScope;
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

export interface BusinessCatalogItem {
  id: string;
  title: string;
  price: string;
  currency: string;
  description: string;
  imageUrl?: string;
  inStock: boolean;
  createdAt: string;
}

export interface BusinessProfile {
  enabled: boolean;
  businessName: string;
  category: string;
  verified?: boolean;
  description: string;
  address?: string;
  website?: string;
  businessEmail?: string;
  hours?: string;
  awayMode?: boolean;
  catalog: BusinessCatalogItem[];
}

export interface BusinessQuickReply {
  id: string;
  shortcut: string;
  message: string;
  category?: string;
}

export interface BusinessAutomationSettings {
  greetingEnabled: boolean;
  greetingMessage: string;
  awayEnabled: boolean;
  awayMessage: string;
  quickReplies: BusinessQuickReply[];
}

export interface UserSettings {
  theme: ThemeChoice;
  accentColor: AccentColor;
  chatWallpaper: ChatWallpaper;
  fontSize: FontSizeChoice;
  notificationsEnabled: boolean;
  notificationSound: boolean;
  desktopNotifications: boolean;
  callRingbackEnabled?: boolean;
  ringtone?: RingtoneSetting;
  privacy: PrivacySettings;
  businessTools?: BusinessAutomationSettings;
}

export interface UserProfile {
  uid: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  uniqueCode: string;
  privacy: PrivacyMode;
  bio: string;
  isGuest?: boolean;
  suspended?: boolean;
  privacySettings?: PrivacySettings;
  businessProfile?: BusinessProfile;
  createdAt?: string;
  updatedAt?: string;
}

export interface CodeDirectoryEntry {
  code: string;
  uid: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  privacy: PrivacyMode;
  bio?: string;
  isGuest?: boolean;
  businessProfile?: BusinessProfile;
}

export type ConversationStatus = 'active' | 'pending' | 'declined';
export type LastMessageType = 'text' | 'file' | 'voice' | 'call_log' | 'request' | 'system';

export interface Conversation {
  conversationId: string;
  isGroup?: boolean;
  participantIds: string[];
  requesterId: string;
  recipientId: string;
  status: ConversationStatus;
  lastMessageText: string;
  lastMessageType: LastMessageType;
  lastMessageSenderId: string;
  lastMessageReadBy?: string[];
  lastMessageAt?: string;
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
  createdAt?: string;
  updatedAt?: string;
}

export type MessageType = 'text' | 'file' | 'voice' | 'call_log' | 'system';

export interface MessageAttachmentItem {
  fileId?: string;
  fileName: string;
  fileSize?: number;
  fileMime?: string;
  fileUrl: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  type: MessageType;
  text: string;
  fileId?: string;
  fileName?: string;
  fileSize?: number;
  fileMime?: string;
  fileUrl?: string;
  attachments?: MessageAttachmentItem[];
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
  clientMsgId?: string;
  localStatus?: 'sending' | 'sent' | 'failed';
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CallMode = 'audio' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'ended' | 'missed';

export interface CallSession {
  id: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  participantIds: string[];
  mode: CallMode;
  status: CallStatus;
  offer: { type: 'offer'; sdp: string };
  answer?: { type: 'answer'; sdp: string };
  durationSec?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface StoredFileRecord {
  id: string;
  ownerUid: string;
  originalName: string;
  mimeType: string;
  size: number;
  category: FileCategory | string;
  url: string;
  createdAt: string;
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

export interface StatusMusicTrack {
  id: string;
  title: string;
  artist: string;
  presetId?: string;
  audioUrl?: string;
  durationSec?: number;
}

export interface StatusStory {
  id: string;
  uid: string;
  authorName: string;
  authorAvatar?: string;
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor?: string;
  mediaUrl?: string;
  music?: StatusMusicTrack;
  batchId?: string;
  privacy: 'everyone' | 'friends';
  viewerIds: string[];
  reactions: Record<string, string[]>;
  expiresAt: string;
  createdAt: string;
}

export interface AnnouncementBanner {
  id: string;
  title: string;
  message: string;
  createdBy: string;
  active: boolean;
  createdAt: string;
}

export interface AdminReport {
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

export interface PresenceState {
  uid: string;
  online: boolean;
  lastSeen: string | null;
  typingIn?: string;
}
