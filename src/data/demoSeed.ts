import type {
  ChatMessage,
  CodeDirectoryEntry,
  Conversation,
  StatusStory,
  StoredFileRecord,
  UserProfile,
  UserSettings,
} from '../types/chat';

import avatarPresetOne from '../assets/images/avatar_preset_one_1796391601551.jpg';
import avatarPresetTwo from '../assets/images/avatar_preset_two_1796391602288.jpg';
import avatarPresetThree from '../assets/images/avatar_preset_three_1796391602495.jpg';
import signinBackdropImg from '../assets/images/relay_signin_backdrop_1796391602695.jpg';

export const SIGNIN_BACKDROP_URL = signinBackdropImg;

export const AVATAR_PRESETS = [
  {
    id: 'preset-1',
    label: 'Teal Geometric',
    url: avatarPresetOne,
  },
  {
    id: 'preset-2',
    label: 'Studio Portrait',
    url: avatarPresetTwo,
  },
  {
    id: 'preset-3',
    label: 'Slate Sculpture',
    url: avatarPresetThree,
  },
];

export const DEFAULT_USER_SETTINGS: UserSettings = {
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
  businessTools: {
    greetingEnabled: false,
    greetingMessage: 'Hello! Thank you for reaching out. How can we assist you today?',
    awayEnabled: false,
    awayMessage: 'Thanks for your message. We are currently away and will reply as soon as possible.',
    quickReplies: [],
  },
};

export const DEMO_CURRENT_PROFILE: UserProfile = {
  uid: 'demo_user_01',
  nickname: 'Rohan Verma',
  username: 'rohan_v',
  avatarUrl: avatarPresetOne,
  uniqueCode: '0482910384',
  privacy: 'private',
  bio: 'Product architect · Available for quick syncs',
};

export const DEMO_PEERS: Record<string, UserProfile> = {
  peer_ananya: {
    uid: 'peer_ananya',
    nickname: 'Ananya Kapoor',
    username: 'ananya_k',
    avatarUrl: avatarPresetTwo,
    uniqueCode: '7391048261',
    privacy: 'public',
    bio: 'Design systems & brand lead',
  },
  peer_kabir: {
    uid: 'peer_kabir',
    nickname: 'Kabir Mehta',
    username: 'kabir_dev',
    avatarUrl: avatarPresetThree,
    uniqueCode: '9102837465',
    privacy: 'private',
    bio: 'Backend infrastructure engineer',
  },
};

export const DEMO_DIRECTORY: Record<string, CodeDirectoryEntry> = {
  '7391048261': {
    code: '7391048261',
    uid: 'peer_ananya',
    nickname: 'Ananya Kapoor',
    username: 'ananya_k',
    avatarUrl: avatarPresetTwo,
    privacy: 'public',
  },
  '9102837465': {
    code: '9102837465',
    uid: 'peer_kabir',
    nickname: 'Kabir Mehta',
    username: 'kabir_dev',
    avatarUrl: avatarPresetThree,
    privacy: 'private',
  },
  '5501928374': {
    code: '5501928374',
    uid: 'peer_sara',
    nickname: 'Sara Khan',
    username: 'sara_k',
    avatarUrl: avatarPresetTwo,
    privacy: 'public',
  },
};

export const DEMO_CONVERSATIONS: Conversation[] = [
  {
    conversationId: 'demo_user_01_peer_ananya',
    isGroup: false,
    participantIds: ['demo_user_01', 'peer_ananya'],
    requesterId: 'demo_user_01',
    recipientId: 'peer_ananya',
    status: 'active',
    lastMessageText: 'Updated the architecture spec PDF and sprint notes.',
    lastMessageType: 'text',
    lastMessageSenderId: 'peer_ananya',
    lastMessageAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
    pinnedBy: ['demo_user_01'],
    favoritedBy: ['demo_user_01'],
    unreadCounts: { demo_user_01: 0 },
  },
  {
    conversationId: 'demo_group_design',
    isGroup: true,
    groupName: 'Binary Messenger Core',
    groupDescription: 'Product sprint room and media reviews',
    groupAvatar: avatarPresetThree,
    groupAdminIds: ['demo_user_01'],
    groupModeratorIds: [],
    inviteCode: 'relaydemo1',
    participantIds: ['demo_user_01', 'peer_ananya', 'peer_kabir'],
    requesterId: 'demo_user_01',
    recipientId: 'demo_user_01',
    status: 'active',
    lastMessageText: 'Sprint review starts at 4 PM IST.',
    lastMessageType: 'text',
    lastMessageSenderId: 'peer_ananya',
    lastMessageAt: new Date(Date.now() - 1000 * 60 * 19).toISOString(),
    unreadCounts: { demo_user_01: 1 },
  },
  {
    conversationId: 'demo_user_01_peer_kabir',
    isGroup: false,
    participantIds: ['demo_user_01', 'peer_kabir'],
    requesterId: 'peer_kabir',
    recipientId: 'demo_user_01',
    status: 'pending',
    lastMessageText: 'Sent a private chat request',
    lastMessageType: 'request',
    lastMessageSenderId: 'peer_kabir',
    lastMessageAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    unreadCounts: { demo_user_01: 1 },
  },
];

export const DEMO_MESSAGES: Record<string, ChatMessage[]> = {
  demo_user_01_peer_ananya: [
    {
      id: 'm1',
      senderId: 'peer_ananya',
      type: 'text',
      text: 'Hey Rohan! **Welcome to Binary Messenger** — try `**bold**`, `*italic*`, `~~strike~~`, or fenced code blocks.\n\n> All file types and WebRTC audio/video calls work right from the header.',
      reactions: { '🔥': ['demo_user_01'] },
      readBy: ['demo_user_01', 'peer_ananya'],
      deliveredTo: ['demo_user_01', 'peer_ananya'],
      createdAt: new Date(Date.now() - 1000 * 60 * 24).toISOString(),
    },
    {
      id: 'm2',
      senderId: 'demo_user_01',
      type: 'text',
      text: 'Awesome! Sharing the quick snippet:\n\n```ts\nconst channel = connectByCode("7391048261");\n```',
      readBy: ['demo_user_01', 'peer_ananya'],
      deliveredTo: ['demo_user_01', 'peer_ananya'],
      createdAt: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
    },
    {
      id: 'm3',
      senderId: 'peer_ananya',
      type: 'file',
      text: 'Here is our studio reference banner and project package.',
      fileId: 'demo-file-1',
      fileName: 'relay_architecture_brief.pdf',
      fileSize: 2457600,
      fileMime: 'application/pdf',
      fileUrl: '#demo-file-pdf',
      readBy: ['demo_user_01', 'peer_ananya'],
      deliveredTo: ['demo_user_01', 'peer_ananya'],
      createdAt: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
    },
    {
      id: 'm4',
      senderId: 'peer_ananya',
      type: 'file',
      text: 'Workspace visual preview',
      fileId: 'demo-file-2',
      fileName: 'studio_desk_preview.jpg',
      fileSize: 482300,
      fileMime: 'image/jpeg',
      fileUrl: signinBackdropImg,
      readBy: ['demo_user_01', 'peer_ananya'],
      deliveredTo: ['demo_user_01', 'peer_ananya'],
      createdAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
    },
  ],
  demo_group_design: [
    {
      id: 'gm1',
      senderId: 'peer_ananya',
      type: 'text',
      text: 'Sprint review starts at 4 PM IST. Drop any updated Figma screenshots or ZIPs here.',
      deliveredTo: ['demo_user_01', 'peer_ananya', 'peer_kabir'],
      readBy: ['peer_ananya'],
      createdAt: new Date(Date.now() - 1000 * 60 * 19).toISOString(),
    },
  ],
};

export const DEMO_STATUSES: StatusStory[] = [
  {
    id: 'st_ananya',
    uid: 'peer_ananya',
    authorName: 'Ananya Kapoor',
    authorAvatar: avatarPresetTwo,
    type: 'text',
    text: 'Shipping the v2 messaging architecture today ✨',
    bgColor: '#0f766e',
    privacy: 'everyone',
    viewerIds: ['peer_ananya'],
    reactions: { '👍': ['demo_user_01'] },
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 23).toISOString(),
  },
];

export const DEMO_STORAGE_FILES: StoredFileRecord[] = [
  {
    id: 'demo-file-2',
    ownerUid: 'demo_user_01',
    originalName: 'studio_desk_preview.jpg',
    mimeType: 'image/jpeg',
    size: 482300,
    category: 'image',
    url: signinBackdropImg,
    createdAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
  },
  {
    id: 'demo-file-1',
    ownerUid: 'demo_user_01',
    originalName: 'relay_architecture_brief.pdf',
    mimeType: 'application/pdf',
    size: 2457600,
    category: 'pdf',
    url: '#demo-file-pdf',
    createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
  {
    id: 'demo-file-3',
    ownerUid: 'demo_user_01',
    originalName: 'release_bundle_v2.zip',
    mimeType: 'application/zip',
    size: 14820400,
    category: 'archive',
    url: '#demo-file-zip',
    createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
  },
];
