import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowLeft,
  BadgeCheck,
  BellOff,
  Bold,
  Briefcase,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Clock,
  Code,
  Copy,
  Edit3,
  FileCode2,
  FileText,
  Forward,
  Globe,
  Image as ImageIcon,
  Info,
  Italic,
  List,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  Moon,
  Paperclip,
  Phone,
  Pin,
  Plus,
  QrCode,
  Quote,
  Reply,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Smile,
  Sparkles,
  Square,
  Star,
  Strikethrough,
  Sun,
  Tag,
  Trash2,
  Type,
  UserPlus,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import {
  DEMO_CONVERSATIONS,
  DEMO_DIRECTORY,
  DEMO_MESSAGES,
  DEMO_PEERS,
  DEMO_STATUSES,
} from '../data/demoSeed';
import { supabase } from '../lib/supabase';
import { fetchRtcConfiguration } from '../services/webrtcIce';
import { runAiAssist } from '../services/aiService';
import {
  getActiveBearerToken,
  getTabClientId,
  isUserAdmin,
} from '../services/authSession';
import {
  deleteSupabaseAccountCleanup,
  updateSupabaseProfileKeepingCode,
} from '../services/chatSupabase';
import {
  MAX_UPLOAD_BYTES,
  uploadMediaWithProgress,
} from '../services/mediaStorage';
import {
  playNotificationChime,
  registerWebPushSubscription,
  showBrowserNotification,
} from '../services/notifications';
import { PWAInstallButton } from './PWAInstallButton';
import { subscribeSupabaseRealtime } from '../services/realtimeSupabase';
import {
  answerRelayCall,
  blockUserApi,
  createGroupChat,
  createRelayCall,
  createStatusApi,
  createStatusBatchApi,
  deleteAccountEverywhere,
  deleteStatusApi,
  fetchConversationMessages,
  fetchPeerProfilesBatch,
  fetchPresenceBatch,
  fetchRelayBootstrap,
  joinGroupByInvite,
  lookupDirectoryExact,
  manageGroupChat,
  markRelayConversationRead,
  mutateRelayMessage,
  reactStatusApi,
  removeFriendApi,
  renegotiateRelayCall,
  respondFriendRequestApi,
  respondRelayConversation,
  searchDirectoryUsers,
  sendFriendRequestApi,
  sendOfflinePresenceBeacon,
  sendPresenceHeartbeat,
  sendRelayIceCandidate,
  sendRelayMessage,
  sendTypingIndicator,
  startRelayConversation,
  submitReportApi,
  unblockUserApi,
  updateConversationMeta,
  updateRelayCallStatus,
  updateRelayProfile,
  viewStatusApi,
} from '../services/relayApi';
import type { RelayBootstrapData } from '../services/relayApi';
import type { CallConnectionState } from './CallOverlay';
import type {
  AnnouncementBanner,
  BlockRecord,
  BusinessCatalogItem,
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
import {
  CHAT_LABEL_PRESETS,
  formatCatalogInquiryText,
  getChatLabelPreset,
  matchQuickReplies,
} from '../utils/businessLogic';
import {
  categorizeFile,
  ChatFolder,
  classifyDirectoryQuery,
  computeExpirationIso,
  formatBytes,
  formatCodeSpaced,
  formatDuration,
  formatMessageDateLabel,
  getConversationId,
  getDetailedMessageTickStatus,
  getDisplayName,
  getLastMessageTickStatus,
  getMessageTickStatus,
  getNextSearchMatchIndex,
  getSearchMatchMessageIds,
  groupStatusesByAuthor,
  InChatMessageFilter,
  mergePeerProfilesMap,
  messageMatchesInChatFilter,
  partitionPendingAttachments,
  PrivacyMode,
  strictSearchDirectoryEntries,
  validateBatchFiles,
} from '../utils/chatLogic';
import { applyMarkdownWrap, stripFormattingPreview } from '../utils/formatting';
import { AdminPanelModal } from './AdminPanelModal';
import { Avatar } from './Avatar';
import { CallOverlay } from './CallOverlay';
import { ChatInfoPanel } from './ChatInfoPanel';
import { FileAttachmentCard } from './FileAttachmentCard';
import { FindByCodeModal } from './FindByCodeModal';
import { FormattedText } from './FormattedText';
import { GlobalSearchModal } from './GlobalSearchModal';
import { GroupModal } from './GroupModal';
import { AlbumGalleryModal, ImageAlbumCard } from './ImageAlbumCard';
import { PeerProfileModal } from './PeerProfileModal';
import { QrCodeModal } from './QrCodeModal';
import { SettingsModal } from './SettingsModal';
import { StatusModal } from './StatusModal';
import { StoragePanel } from './StoragePanel';
import { WhatsAppCallsView } from './WhatsAppCallsView';
import { WhatsAppMediaViewer, type MediaViewerItem } from './WhatsAppMediaViewer';
import { WhatsAppUpdatesView } from './WhatsAppUpdatesView';

interface ChatWorkspaceProps {
  profile: UserProfile;
  email: string;
  settings: UserSettings;
  isDemoMode: boolean;
  initialInviteCode?: string;
  initialBootstrap?: RelayBootstrapData | null;
  initialOpenAdminPanel?: boolean;
  onAdminPanelConsumed?: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSettingsUpdated: (next: UserSettings) => void;
  onProfileUpdated: (next: UserProfile) => void;
  onSignOut: () => Promise<void>;
}

type SidebarTab = 'chats' | 'updates' | 'calls' | 'starred' | 'friends' | 'requests' | 'storage';

interface PendingAttachment {
  id: string;
  file: File;
  previewUrl?: string;
  category: string;
}

const QUICK_EMOJIS = ['😀', '😂', '❤️', '🔥', '👍', '🙏', '🎉', '✨', '🚀', '💡', '😮', '🤝'];
const REACTION_EMOJIS = ['❤️', '😂', '👍', '🔥', '😮', '🙏'];

function formatMessageTime(ts: unknown): string {
  if (!ts) return '';
  let date: Date | null = null;
  if (typeof ts === 'string') date = new Date(ts);
  else if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    date = (ts as { toDate: () => Date }).toDate();
  }
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatLastSeen(iso: string | null | undefined): string {
  if (!iso) return 'Offline';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Offline';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Last seen just now';
  if (diffMin < 60) return `Last seen ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Last seen ${diffHr}h ago`;
  return `Last seen ${new Date(ms).toLocaleDateString()}`;
}

export function ChatWorkspace({
  profile,
  email,
  settings,
  isDemoMode,
  initialInviteCode,
  initialBootstrap,
  initialOpenAdminPanel,
  onAdminPanelConsumed,
  darkMode,
  onToggleDarkMode,
  onSettingsUpdated,
  onProfileUpdated,
  onSignOut,
}: ChatWorkspaceProps) {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('chats');
  const [chatFolder, setChatFolder] = useState<ChatFolder>('all');
  const [labelFilter, setLabelFilter] = useState<string>('all');
  const [quickReplyActiveIdx, setQuickReplyActiveIdx] = useState<number>(0);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [sidebarSuggestions, setSidebarSuggestions] = useState<CodeDirectoryEntry[]>([]);
  const [sidebarSearching, setSidebarSearching] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>(
    isDemoMode ? DEMO_CONVERSATIONS : initialBootstrap?.conversations || [],
  );
  const [peerProfiles, setPeerProfiles] = useState<Record<string, UserProfile>>(
    isDemoMode ? DEMO_PEERS : initialBootstrap?.peers || {},
  );
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    isDemoMode
      ? DEMO_CONVERSATIONS[0].conversationId
      : initialBootstrap?.conversations?.[0]?.conversationId || null,
  );
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>(
    isDemoMode ? DEMO_MESSAGES : {},
  );
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [friendRequests, setFriendRequests] = useState<FriendRequestRecord[]>(
    initialBootstrap?.friendRequests || [],
  );
  const [friendships, setFriendships] = useState<FriendshipRecord[]>(
    initialBootstrap?.friendships || [],
  );
  const [blocks, setBlocks] = useState<BlockRecord[]>(initialBootstrap?.blocks || []);
  const [statuses, setStatuses] = useState<StatusStory[]>(
    isDemoMode ? DEMO_STATUSES : initialBootstrap?.statuses || [],
  );
  const [calls, setCalls] = useState<CallSession[]>(initialBootstrap?.calls || []);
  const [announcements, setAnnouncements] = useState<AnnouncementBanner[]>(
    initialBootstrap?.announcements || [],
  );
  const [activeSessions, setActiveSessions] = useState<
    { id: string; label: string; lastActiveAt: string }[]
  >(initialBootstrap?.activeSessions || []);
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceState>>({});
  const [typingUsersByConv, setTypingUsersByConv] = useState<Record<string, string[]>>({});

  // Composer & Message Actions State
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [aiBanner, setAiBanner] = useState<{ title: string; content: string; suggestions?: string[] } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [inChatFilter, setInChatFilter] = useState<InChatMessageFilter>('all');
  const [inChatMatchIndex, setInChatMatchIndex] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [openMsgMenuId, setOpenMsgMenuId] = useState<string | null>(null);
  const [showFormatting, setShowFormatting] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Upload, Staged Attachments & Voice Recording
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [batchStatusText, setBatchStatusText] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<{ file: File; url: string; sec: number } | null>(
    null,
  );
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Modals & Drawers
  const [copiedCode, setCopiedCode] = useState(false);
  const [inspectedPeerUid, setInspectedPeerUid] = useState<string | null>(null);
  const [findModalOpen, setFindModalOpen] = useState(false);
  const [findPrefill, setFindPrefill] = useState('');
  const [qrModal, setQrModal] = useState<{ open: boolean; tab: 'my' | 'scan' }>({
    open: false,
    tab: 'my',
  });
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(Boolean(initialOpenAdminPanel));
  const [infoPanelOpen, setInfoPanelOpen] = useState(false);
  const [mediaViewerMsgId, setMediaViewerMsgId] = useState<string | null>(null);
  const [albumGalleryMsgId, setAlbumGalleryMsgId] = useState<string | null>(null);
  const [statusModal, setStatusModal] = useState<{
    open: boolean;
    mode: 'create' | 'view';
    story: StatusStory | null;
  }>({ open: false, mode: 'create', story: null });
  const [actionError, setActionError] = useState<string | null>(null);

  // WebRTC Call State
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [demoCall, setDemoCall] = useState<{
    mode: CallMode;
    peer: UserProfile;
    status: 'ringing' | 'accepted';
  } | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [callConnectionState, setCallConnectionState] = useState<CallConnectionState>('idle');
  const [callStarting, setCallStarting] = useState<CallMode | null>(null);
  const [callAccepting, setCallAccepting] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingRemoteCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const iceRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iceRestartAttemptsRef = useRef(0);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<CallSession | null>(null);
  const selectedConvIdRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const messageRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  activeCallRef.current = activeCall;
  selectedConvIdRef.current = selectedConvId;

  const [serverIsAdmin, setServerIsAdmin] = useState<boolean>(
    Boolean(initialBootstrap?.isAdmin),
  );
  const isAdmin = !isDemoMode && !profile.isGuest && (serverIsAdmin || isUserAdmin(email));

  useEffect(() => {
    if (isAdmin && initialOpenAdminPanel) {
      setAdminModalOpen(true);
      onAdminPanelConsumed?.();
    }
  }, [isAdmin, initialOpenAdminPanel, onAdminPanelConsumed]);

  const messages = useMemo(
    () => (selectedConvId ? messagesByConv[selectedConvId] || [] : []),
    [selectedConvId, messagesByConv],
  );
  const convMediaItems = useMemo<MediaViewerItem[]>(() => {
    const items: MediaViewerItem[] = [];
    messages.forEach((m) => {
      if (m.deletedForEveryone || m.type !== 'file') return;
      const sender = m.senderId === profile.uid ? profile : peerProfiles[m.senderId];
      const senderName = m.senderId === profile.uid ? 'You' : sender?.nickname || 'Relay User';
      const ts = formatMessageTime(m.createdAt);

      if (m.attachments && m.attachments.length >= 2) {
        m.attachments.forEach((att, idx) => {
          if (!att.fileUrl || String(att.fileUrl).startsWith('#')) return;
          items.push({
            id: `${m.id}::${idx}`,
            messageId: m.id,
            fileName: att.fileName,
            fileSize: att.fileSize,
            fileMime: att.fileMime,
            fileUrl: att.fileUrl,
            caption: m.text || undefined,
            senderName,
            senderAvatar: sender?.avatarUrl,
            timestamp: ts,
          });
        });
        return;
      }

      if (!m.fileName || !m.fileUrl || String(m.fileUrl).startsWith('#')) return;
      items.push({
        id: m.id,
        messageId: m.id,
        fileName: m.fileName,
        fileSize: m.fileSize,
        fileMime: m.fileMime,
        fileUrl: m.fileUrl,
        caption: m.text || undefined,
        senderName,
        senderAvatar: sender?.avatarUrl,
        timestamp: ts,
      });
    });
    return items;
  }, [messages, profile, peerProfiles]);
  const activeMediaIndex = useMemo(() => {
    if (!mediaViewerMsgId) return null;
    const idx = convMediaItems.findIndex((item) => item.id === mediaViewerMsgId);
    return idx >= 0 ? idx : null;
  }, [mediaViewerMsgId, convMediaItems]);
  const activeAlbumMsg = useMemo(
    () =>
      albumGalleryMsgId
        ? messages.find((m) => m.id === albumGalleryMsgId && !m.deletedForEveryone) || null
        : null,
    [albumGalleryMsgId, messages],
  );

  useEffect(() => {
    setMediaViewerMsgId(null);
    setAlbumGalleryMsgId(null);
    setActionError(null);
  }, [selectedConvId]);

  const sidebarQueryClassified = useMemo(
    () => classifyDirectoryQuery(sidebarFilter),
    [sidebarFilter],
  );

  // Initial Bootstrap + FCM Registration + Invite Link Auto-Join
  useEffect(() => {
    if (isDemoMode) return;
    let cancelled = false;

    const init = async () => {
      try {
        const data = initialBootstrap || (await fetchRelayBootstrap());
        if (cancelled) return;
        if (!initialBootstrap) {
          setConversations(data.conversations);
          setPeerProfiles(data.peers);
          setFriendRequests(data.friendRequests);
          setFriendships(data.friendships);
          setBlocks(data.blocks);
          setStatuses(data.statuses);
          setCalls(data.calls);
          setAnnouncements(data.announcements);
          setActiveSessions(data.activeSessions);
          if (typeof data.isAdmin === 'boolean') {
            setServerIsAdmin(data.isAdmin);
          }
          onSettingsUpdated(data.settings);
        } else if (typeof data.isAdmin === 'boolean') {
          setServerIsAdmin(data.isAdmin);
        }

        const peerIds = Object.keys(data.peers);
        if (peerIds.length > 0) {
          fetchPresenceBatch(peerIds).then((p) => {
            if (!cancelled) setPresenceMap(p);
          });
        }

        if (initialInviteCode) {
          const joined = await joinGroupByInvite(initialInviteCode).catch(() => null);
          if (joined && !cancelled) {
            setConversations((prev) =>
              prev.some((c) => c.conversationId === joined.conversationId)
                ? prev
                : [joined, ...prev],
            );
            setSelectedConvId(joined.conversationId);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setActionError(err instanceof Error ? err.message : 'Unable to sync conversations.');
        }
      }
      registerWebPushSubscription().catch(() => {});
    };

    init();
    const unsubSupabaseRealtime = subscribeSupabaseRealtime(profile.uid, {
      onDatabaseSync: () => {
        fetchRelayBootstrap()
          .then((data) => {
            if (cancelled) return;
            setConversations(data.conversations);
            setPeerProfiles(data.peers);
            setFriendRequests(data.friendRequests);
            setFriendships(data.friendships);
            setBlocks(data.blocks);
            setStatuses(data.statuses);
            setCalls(data.calls);
            setAnnouncements(data.announcements);
          })
          .catch(() => {});
      },
    });
    return () => {
      cancelled = true;
      unsubSupabaseRealtime();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid, isDemoMode]);

  // Live Debounced Directory User Suggestions while typing in Sidebar Search
  // Strict rule: numeric code < 10 digits produces NO suggestions; 10 digits shows exact match directly;
  // @username or display name produces live database suggestions immediately.
  useEffect(() => {
    const trimmed = sidebarFilter.trim();
    if (!trimmed || sidebarQueryClassified.mode === 'partial_code') {
      setSidebarSuggestions([]);
      setSidebarSearching(false);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSidebarSearching(true);
      try {
        if (isDemoMode) {
          const list = strictSearchDirectoryEntries(
            Object.values(DEMO_DIRECTORY),
            trimmed,
            profile.uid,
            12,
          );
          if (active) setSidebarSuggestions(list);
        } else if (sidebarQueryClassified.mode === 'full_code') {
          const [exactEntry, list] = await Promise.all([
            lookupDirectoryExact({ code: sidebarQueryClassified.digits }).catch(() => null),
            searchDirectoryUsers(trimmed, profile.uid).catch(() => []),
          ]);
          const merged = new Map<string, CodeDirectoryEntry>();
          list.forEach((item) => {
            if (item.uid !== profile.uid) merged.set(item.uid, item);
          });
          if (exactEntry && exactEntry.uid !== profile.uid) {
            merged.set(exactEntry.uid, exactEntry);
          }
          if (active) setSidebarSuggestions(Array.from(merged.values()));
        } else {
          const list = await searchDirectoryUsers(trimmed, profile.uid);
          if (active) setSidebarSuggestions(list);
        }
      } catch {
        if (active) setSidebarSuggestions([]);
      } finally {
        if (active) setSidebarSearching(false);
      }
    }, 160);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [sidebarFilter, sidebarQueryClassified.mode, sidebarQueryClassified.digits, isDemoMode, profile.uid]);

  // SSE Real-Time Event Stream & Heartbeat
  useEffect(() => {
    if (isDemoMode) return;
    let es: EventSource | null = null;
    let closed = false;

    const connect = async () => {
      try {
        const token = await getActiveBearerToken(profile.uid);
        if (closed) return;
        const tabId = getTabClientId();
        es = new EventSource(
          `/api/realtime/events?token=${encodeURIComponent(token)}&tabId=${encodeURIComponent(tabId)}`,
        );
        sendPresenceHeartbeat(true);

        es.addEventListener('presence', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            uid: string;
            online: boolean;
            lastSeen: string;
          };
          setPresenceMap((prev) => ({
            ...prev,
            [payload.uid]: {
              ...prev[payload.uid],
              uid: payload.uid,
              online: payload.online,
              lastSeen: payload.lastSeen,
            },
          }));
        });

        es.addEventListener('typing', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            conversationId: string;
            uid: string;
            isTyping: boolean;
          };
          setTypingUsersByConv((prev) => {
            const cur = new Set(prev[payload.conversationId] || []);
            if (payload.isTyping) cur.add(payload.uid);
            else cur.delete(payload.uid);
            return { ...prev, [payload.conversationId]: Array.from(cur) };
          });
        });

        es.addEventListener('conversation_updated', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            conversation: Conversation;
            peers?: Record<string, UserProfile>;
          };
          if (payload.peers) {
            setPeerProfiles((prev) => mergePeerProfilesMap(prev, payload.peers));
          }
          setConversations((prev) => {
            const exists = prev.some((c) => c.conversationId === payload.conversation.conversationId);
            const next = exists
              ? prev.map((c) =>
                  c.conversationId === payload.conversation.conversationId
                    ? payload.conversation
                    : c,
                )
              : [payload.conversation, ...prev];
            return next
              .filter((c) => c.status !== 'declined')
              .sort((a, b) => (String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1));
          });
        });

        es.addEventListener('message_created', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            conversationId: string;
            message: ChatMessage;
            conversation: Conversation;
            senderProfile?: UserProfile;
            clientMsgId?: string;
          };
          if (payload.senderProfile?.uid) {
            setPeerProfiles((prev) =>
              mergePeerProfilesMap(prev, { [payload.senderProfile!.uid]: payload.senderProfile! }),
            );
          }
          const incomingMsg: ChatMessage = { ...payload.message, localStatus: undefined };
          const clientKey = payload.clientMsgId || payload.message.clientMsgId;
          setMessagesByConv((prev) => {
            const list = prev[payload.conversationId] || [];
            if (list.some((m) => m.id === incomingMsg.id)) {
              return {
                ...prev,
                [payload.conversationId]: list.map((m) =>
                  m.id === incomingMsg.id ? { ...incomingMsg, localStatus: undefined } : m,
                ),
              };
            }
            if (clientKey && list.some((m) => m.id === clientKey)) {
              return {
                ...prev,
                [payload.conversationId]: list.map((m) =>
                  m.id === clientKey ? incomingMsg : m,
                ),
              };
            }
            return { ...prev, [payload.conversationId]: [...list, incomingMsg] };
          });
          setConversations((prev) => {
            const exists = prev.some((c) => c.conversationId === payload.conversation.conversationId);
            const next = exists
              ? prev.map((c) =>
                  c.conversationId === payload.conversation.conversationId
                    ? payload.conversation
                    : c,
                )
              : [payload.conversation, ...prev];
            return next.sort((a, b) =>
              String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1,
            );
          });

          if (payload.message.senderId !== profile.uid) {
            const isMuted = payload.conversation.mutedBy?.includes(profile.uid);
            if (!isMuted && settings.notificationsEnabled) {
              if (settings.notificationSound) playNotificationChime();
              if (settings.desktopNotifications) {
                showBrowserNotification(
                  'New Message on Binary Messenger',
                  payload.message.text || 'Attachment',
                );
              }
            }
            if (
              selectedConvIdRef.current === payload.conversationId &&
              document.visibilityState === 'visible'
            ) {
              markRelayConversationRead(payload.conversationId).catch(() => {});
            }
          }
        });

        es.addEventListener('message_updated', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            conversationId: string;
            message: ChatMessage;
            conversation: Conversation;
          };
          setMessagesByConv((prev) => {
            const list = prev[payload.conversationId] || [];
            return {
              ...prev,
              [payload.conversationId]: list
                .map((m) => (m.id === payload.message.id ? payload.message : m))
                .filter((m) => !m.hiddenFor?.includes(profile.uid)),
            };
          });
        });

        es.addEventListener('conversation_read', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            conversationId: string;
            readerUid: string | null;
          };
          if (!payload.readerUid) return;
          const readerUid = payload.readerUid;
          setMessagesByConv((prev) => {
            const list = prev[payload.conversationId];
            if (!list) return prev;
            return {
              ...prev,
              [payload.conversationId]: list.map((m) => ({
                ...m,
                readBy: Array.from(new Set([...(m.readBy || []), readerUid])),
              })),
            };
          });
          setConversations((prev) =>
            prev.map((c) =>
              c.conversationId === payload.conversationId
                ? {
                    ...c,
                    lastMessageReadBy: Array.from(
                      new Set([...(c.lastMessageReadBy || [c.lastMessageSenderId]), readerUid]),
                    ),
                  }
                : c,
            ),
          );
        });

        es.addEventListener('friend_updated', () => {
          fetchRelayBootstrap().then((d) => {
            setFriendRequests(d.friendRequests);
            setFriendships(d.friendships);
            setPeerProfiles((prev) => ({ ...prev, ...d.peers }));
          }).catch(() => {});
        });

        es.addEventListener('block_updated', () => {
          fetchRelayBootstrap().then((d) => setBlocks(d.blocks)).catch(() => {});
        });

        es.addEventListener('status_updated', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as { status: StatusStory };
          setStatuses((prev) => {
            const exists = prev.some((s) => s.id === payload.status.id);
            return exists
              ? prev.map((s) => (s.id === payload.status.id ? payload.status : s))
              : [payload.status, ...prev];
          });
        });

        es.addEventListener('status_deleted', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as { id: string };
          setStatuses((prev) => prev.filter((s) => s.id !== payload.id));
        });

        es.addEventListener('announcement', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            announcement: AnnouncementBanner;
          };
          setAnnouncements((prev) => [payload.announcement, ...prev]);
        });

        es.addEventListener('announcement_removed', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as { id: string };
          setAnnouncements((prev) => prev.filter((a) => a.id !== payload.id));
        });

        es.addEventListener('peer_updated', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as { profile: UserProfile };
          const updated = payload.profile;
          if (!updated?.uid) return;
          setPeerProfiles((prev) => ({ ...prev, [updated.uid]: updated }));
          setStatuses((prev) =>
            prev.map((s) =>
              s.uid === updated.uid
                ? { ...s, authorName: updated.nickname, authorAvatar: updated.avatarUrl }
                : s,
            ),
          );
          if (updated.uid === profile.uid) {
            onProfileUpdated(updated);
          }
        });

        es.addEventListener('conversation_removed', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as { conversationId: string };
          setConversations((prev) =>
            prev.filter((c) => c.conversationId !== payload.conversationId),
          );
          if (selectedConvIdRef.current === payload.conversationId) {
            setSelectedConvId(null);
          }
        });

        es.addEventListener('account_deleted', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as { uid: string };
          if (payload.uid === profile.uid) {
            onSignOut();
          }
        });

        es.addEventListener('call_updated', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            call: CallSession;
            candidates?: { offer: RTCIceCandidateInit[]; answer: RTCIceCandidateInit[] };
          };
          const updated = payload.call;
          setCalls((prev) => {
            const exists = prev.some((c) => c.id === updated.id);
            return exists ? prev.map((c) => (c.id === updated.id ? updated : c)) : [updated, ...prev];
          });

          const curr = activeCallRef.current;
          if (curr && curr.id === updated.id) {
            if (['ended', 'declined', 'missed'].includes(updated.status)) {
              cleanupPeerConnection();
              setActiveCall(null);
            } else {
              setActiveCall(updated);
              if (
                updated.status === 'accepted' &&
                updated.answer &&
                pcRef.current &&
                !pcRef.current.currentRemoteDescription
              ) {
                pcRef.current
                  .setRemoteDescription(new RTCSessionDescription(updated.answer))
                  .then(() => {
                    const buffered = pendingRemoteCandidatesRef.current.splice(0);
                    [...buffered, ...(payload.candidates?.answer || [])].forEach((cand) => {
                      pcRef.current?.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                    });
                  })
                  .catch(() => {});
              }
            }
          } else if (!curr && updated.calleeId === profile.uid && updated.status === 'ringing') {
            setActiveCall(updated);
          }
        });

        es.addEventListener('call_candidate', (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            callId: string;
            candidate: RTCIceCandidateInit;
          };
          if (activeCallRef.current?.id === payload.callId && pcRef.current) {
            if (pcRef.current.remoteDescription) {
              pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
            } else {
              pendingRemoteCandidatesRef.current.push(payload.candidate);
            }
          }
        });

        es.addEventListener('call_renegotiate', async (ev) => {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            callId: string;
            sdp: { type: 'offer' | 'answer'; sdp: string };
          };
          const pc = pcRef.current;
          if (activeCallRef.current?.id !== payload.callId || !pc) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const buffered = pendingRemoteCandidatesRef.current.splice(0);
            for (const cand of buffered) {
              pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            if (payload.sdp.type === 'offer') {
              const answerDesc = await pc.createAnswer();
              await pc.setLocalDescription(answerDesc);
              await renegotiateRelayCall(payload.callId, {
                type: 'answer',
                sdp: answerDesc.sdp || '',
              });
            }
            setCallError(null);
          } catch {
            setCallError('Unable to renegotiate ICE connection.');
          }
        });
      } catch {
        // Ignore SSE connection error
      }
    };

    connect();
    const hb = setInterval(() => {
      sendPresenceHeartbeat(true);
    }, 15_000);
    const handleVisibilityPresence = () => {
      if (document.visibilityState === 'visible') {
        sendPresenceHeartbeat(true);
      }
    };
    const handlePageExit = () => {
      sendOfflinePresenceBeacon();
    };
    document.addEventListener('visibilitychange', handleVisibilityPresence);
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);
    return () => {
      closed = true;
      clearInterval(hb);
      document.removeEventListener('visibilitychange', handleVisibilityPresence);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
      es?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid, isDemoMode]);

  // Keep presenceMap hydrated for newly discovered peers and refreshed periodically while visible
  useEffect(() => {
    if (isDemoMode) return;
    const allPeerIds = Array.from(
      new Set(
        conversations.flatMap((c) => c.participantIds).filter((id) => id && id !== profile.uid),
      ),
    );
    if (allPeerIds.length === 0) return;

    const missingPeerIds = allPeerIds.filter((id) => !presenceMap[id]);
    if (missingPeerIds.length > 0) {
      fetchPresenceBatch(missingPeerIds)
        .then((p) => {
          if (p && Object.keys(p).length > 0) {
            setPresenceMap((prev) => ({ ...prev, ...p }));
          }
        })
        .catch(() => {});
    }
  }, [isDemoMode, conversations, profile.uid, presenceMap]);

  useEffect(() => {
    if (isDemoMode) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const peerIds = Array.from(
        new Set(
          conversations.flatMap((c) => c.participantIds).filter((id) => id && id !== profile.uid),
        ),
      ).slice(0, 100);
      if (peerIds.length === 0) return;
      fetchPresenceBatch(peerIds)
        .then((p) => {
          if (p && Object.keys(p).length > 0) {
            setPresenceMap((prev) => ({ ...prev, ...p }));
          }
        })
        .catch(() => {});
    }, 20_000);
    return () => clearInterval(timer);
  }, [isDemoMode, conversations, profile.uid]);

  // Fetch conversation messages when switching chats
  useEffect(() => {
    if (!selectedConvId || isDemoMode) return;
    let cancelled = false;
    setLoadingMessages(true);
    fetchConversationMessages(selectedConvId, { limit: 40 })
      .then((res) => {
        if (cancelled) return;
        if (res.peers) {
          setPeerProfiles((prev) => mergePeerProfilesMap(prev, res.peers));
        }
        setMessagesByConv((prev) => ({ ...prev, [selectedConvId]: res.messages }));
        setHasMoreByConv((prev) => ({ ...prev, [selectedConvId]: res.hasMore }));
        if (document.visibilityState === 'visible') {
          markRelayConversationRead(selectedConvId).catch(() => {});
          setConversations((prev) =>
            prev.map((c) =>
              c.conversationId === selectedConvId && c.unreadCounts
                ? { ...c, unreadCounts: { ...c.unreadCounts, [profile.uid]: 0 } }
                : c,
            ),
          );
        }
      })
      .catch(async (err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (/not found/i.test(msg)) {
          const curConv = conversations.find((c) => c.conversationId === selectedConvId);
          const peerUid = curConv && !curConv.isGroup
            ? curConv.participantIds.find((id) => id !== profile.uid)
            : '';
          if (peerUid) {
            try {
              const recovered = await startRelayConversation(peerUid);
              if (cancelled) return;
              const recConv = recovered.conversation;
              setPeerProfiles((prev) => mergePeerProfilesMap(prev, { [recovered.peer.uid]: recovered.peer }));
              setConversations((prev) => {
                const withoutStale = prev.filter(
                  (c) =>
                    c.conversationId !== selectedConvId &&
                    c.conversationId !== recConv.conversationId,
                );
                return [recConv, ...withoutStale].sort((a, b) =>
                  String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1,
                );
              });
              if (recConv.conversationId !== selectedConvId) {
                setSelectedConvId(recConv.conversationId);
              }
              return;
            } catch {
              // Fall through to show error if recovery also fails
            }
          }
          setActionError(msg || 'Conversation not found');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    const handleReturnVisible = () => {
      if (document.visibilityState === 'visible' && selectedConvIdRef.current) {
        markRelayConversationRead(selectedConvIdRef.current).catch(() => {});
      }
    };
    window.addEventListener('focus', handleReturnVisible);
    document.addEventListener('visibilitychange', handleReturnVisible);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleReturnVisible);
      document.removeEventListener('visibilitychange', handleReturnVisible);
    };
  }, [selectedConvId, isDemoMode, profile.uid]);

  // Auto-hydrate any sender or participant profile missing from peerProfiles (prevents fallback avatars on messages)
  const requestedMissingPeersRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (isDemoMode) return;
    const needed = new Set<string>();
    conversations.forEach((c) => {
      c.participantIds.forEach((u) => {
        if (u && u !== profile.uid && !peerProfiles[u] && !requestedMissingPeersRef.current.has(u)) {
          needed.add(u);
        }
      });
    });
    messages.forEach((m) => {
      if (
        m.senderId &&
        m.senderId !== profile.uid &&
        !peerProfiles[m.senderId] &&
        !requestedMissingPeersRef.current.has(m.senderId)
      ) {
        needed.add(m.senderId);
      }
    });
    if (
      inspectedPeerUid &&
      inspectedPeerUid !== profile.uid &&
      !peerProfiles[inspectedPeerUid] &&
      !requestedMissingPeersRef.current.has(inspectedPeerUid)
    ) {
      needed.add(inspectedPeerUid);
    }
    if (needed.size === 0) return;

    const uidsToFetch = Array.from(needed);
    uidsToFetch.forEach((u) => requestedMissingPeersRef.current.add(u));
    let cancelled = false;
    fetchPeerProfilesBatch(uidsToFetch)
      .then((fetched) => {
        if (!cancelled && fetched && Object.keys(fetched).length > 0) {
          setPeerProfiles((prev) => mergePeerProfilesMap(prev, fetched));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isDemoMode, conversations, messages, peerProfiles, profile.uid, inspectedPeerUid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [selectedConvId]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length]);

  function cleanupPeerConnection() {
    if (iceRestartTimerRef.current) {
      clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    iceRestartAttemptsRef.current = 0;
    pendingRemoteCandidatesRef.current = [];
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setMediaError(null);
    setCallError(null);
    setCallConnectionState('idle');
  }

  const friendUids = new Set<string>();
  friendships.forEach((f) => {
    f.participantIds.forEach((u) => {
      if (u !== profile.uid) friendUids.add(u);
    });
  });

  const selectedConv = conversations.find((c) => c.conversationId === selectedConvId) || null;
  const selectedPeerUid = selectedConv
    ? selectedConv.participantIds.find((id) => id !== profile.uid) || ''
    : '';
  const selectedPeer = selectedPeerUid ? peerProfiles[selectedPeerUid] || null : null;
  const isBlockedByMe = selectedPeerUid
    ? blocks.some((b) => b.blockerUid === profile.uid && b.blockedUid === selectedPeerUid)
    : false;

  const pendingChatRequests = conversations.filter((c) => c.status === 'pending');
  const activeConversations = conversations.filter((c) => c.status === 'active');

  const folderFilteredChats = activeConversations.filter((c) => {
    const isArchived = Boolean(c.archivedBy?.includes(profile.uid));
    if (chatFolder === 'archived') return isArchived;
    if (isArchived) return false;

    if (labelFilter !== 'all') {
      const convLabels = c.labelsByUser?.[profile.uid] || [];
      if (!convLabels.includes(labelFilter)) return false;
    }

    if (chatFolder === 'personal') return !c.isGroup;
    if (chatFolder === 'groups') return Boolean(c.isGroup);
    if (chatFolder === 'pinned') return Boolean(c.pinnedBy?.includes(profile.uid));
    if (chatFolder === 'favorites') return Boolean(c.favoritedBy?.includes(profile.uid));
    if (chatFolder === 'unread') return (c.unreadCounts?.[profile.uid] || 0) > 0;
    return true;
  }).filter((c) => {
    const q = sidebarFilter.trim().toLowerCase();
    if (!q) return true;
    if (c.isGroup) return (c.groupName || '').toLowerCase().includes(q);
    const otherUid = c.participantIds.find((p) => p !== profile.uid) || '';
    const p = peerProfiles[otherUid];
    return (
      (p?.nickname || '').toLowerCase().includes(q) ||
      (p?.businessProfile?.businessName || '').toLowerCase().includes(q) ||
      (p?.uniqueCode || '').includes(q) ||
      (p?.username || '').toLowerCase().includes(q) ||
      (c.lastMessageText || '').toLowerCase().includes(q)
    );
  });

  // Sort pinned chats first
  const sortedChats = [...folderFilteredChats].sort((a, b) => {
    const aPin = a.pinnedBy?.includes(profile.uid) ? 1 : 0;
    const bPin = b.pinnedBy?.includes(profile.uid) ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    return String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1;
  });

  const handleCopyOwnCode = () => {
    navigator.clipboard?.writeText(profile.uniqueCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleStartChatFromCode = async (target: CodeDirectoryEntry): Promise<Conversation | undefined> => {
    setActionError(null);
    if (isDemoMode) {
      const convId = getConversationId(profile.uid, target.uid);
      const exists = conversations.find((c) => c.conversationId === convId);
      setPeerProfiles((prev) => ({
        ...prev,
        [target.uid]: {
          uid: target.uid,
          nickname: target.nickname,
          username: target.username,
          avatarUrl: target.avatarUrl,
          uniqueCode: target.code,
          privacy: target.privacy,
          bio: target.bio || '',
        },
      }));
      if (exists) {
        setSelectedConvId(convId);
        return exists;
      }
      const status = target.privacy === 'public' ? 'active' : 'pending';
      const newConv: Conversation = {
        conversationId: convId,
        participantIds: [profile.uid, target.uid].sort(),
        requesterId: profile.uid,
        recipientId: target.uid,
        status,
        lastMessageText:
          status === 'pending' ? 'Sent a private chat request' : 'Started a conversation',
        lastMessageType: 'request',
        lastMessageSenderId: profile.uid,
        lastMessageAt: new Date().toISOString(),
      };
      setConversations((prev) => [newConv, ...prev]);
      setSidebarTab(status === 'active' ? 'chats' : 'requests');
      setSelectedConvId(convId);
      return newConv;
    }

    const res = await startRelayConversation(target.uid);
    setPeerProfiles((prev) => ({ ...prev, [res.peer.uid]: res.peer }));
    setConversations((prev) =>
      prev.some((c) => c.conversationId === res.conversation.conversationId)
        ? prev
        : [res.conversation, ...prev],
    );
    setSidebarTab(res.conversation.status === 'active' ? 'chats' : 'requests');
    setSelectedConvId(res.conversation.conversationId);
    return res.conversation;
  };

  const handleRequestDecision = async (
    conversationId: string,
    decision: 'active' | 'declined',
  ) => {
    setActionError(null);
    if (isDemoMode) {
      setConversations((prev) =>
        prev
          .map((c) =>
            c.conversationId === conversationId
              ? {
                  ...c,
                  status: decision,
                  lastMessageText:
                    decision === 'active' ? 'Accepted chat request' : 'Declined chat request',
                }
              : c,
          )
          .filter((c) => c.status !== 'declined'),
      );
      if (decision === 'active') {
        setSidebarTab('chats');
        setSelectedConvId(conversationId);
      } else if (selectedConvId === conversationId) {
        setSelectedConvId(null);
      }
      return;
    }
    try {
      const updated = await respondRelayConversation(conversationId, decision);
      setConversations((prev) =>
        prev
          .map((c) => (c.conversationId === conversationId ? updated : c))
          .filter((c) => c.status !== 'declined'),
      );
      if (decision === 'active') setSidebarTab('chats');
      else if (selectedConvId === conversationId) setSelectedConvId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update request.');
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    setQuickReplyActiveIdx(0);
    if (!selectedConv || selectedConv.status !== 'active' || isDemoMode) return;
    sendTypingIndicator(selectedConv.conversationId, val.trim().length > 0);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (selectedConvIdRef.current) {
        sendTypingIndicator(selectedConvIdRef.current, false);
      }
    }, 3000);
  };

  const stageSelectedFiles = (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const { acceptedIndices, rejectedNames } = validateBatchFiles(files, MAX_UPLOAD_BYTES);
    if (rejectedNames.length > 0) {
      setActionError(
        `Skipped ${rejectedNames.join(', ')} (exceeds ${formatBytes(MAX_UPLOAD_BYTES)} limit).`,
      );
    } else {
      setActionError(null);
    }
    if (acceptedIndices.length === 0) return;

    const staged: PendingAttachment[] = acceptedIndices.map((idx) => {
      const file = files[idx];
      const cat = categorizeFile(file.type || '', file.name);
      const previewUrl =
        cat === 'image' || cat === 'video' ? URL.createObjectURL(file) : undefined;
      return {
        id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        category: cat,
      };
    });
    setPendingAttachments((prev) => [...prev, ...staged]);
    setAttachMenuOpen(false);
  };

  const removePendingAttachment = (id: string) => {
    setPendingAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearPendingAttachments = () => {
    setPendingAttachments((prev) => {
      prev.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      return [];
    });
  };

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedConv || selectedConv.status !== 'active') return;
    const text = draft.trim();
    const hasBatch = !editingMsg && pendingAttachments.length > 0;
    if (!text && !hasBatch) return;
    if ((editingMsg || hasBatch) && sending) return;

    const convId = selectedConv.conversationId;
    const activeReply = replyTo;
    setActionError(null);

    if (editingMsg) {
      setSending(true);
      try {
        if (isDemoMode) {
          setMessagesByConv((prev) => ({
            ...prev,
            [convId]: (prev[convId] || []).map((m) =>
              m.id === editingMsg.id ? { ...m, text, edited: true } : m,
            ),
          }));
        } else {
          await mutateRelayMessage(convId, editingMsg.id, {
            action: 'edit',
            text,
          });
        }
        setEditingMsg(null);
        setDraft('');
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to edit message.');
      } finally {
        setSending(false);
      }
      return;
    }

    if (hasBatch) {
      const itemsToSend = [...pendingAttachments];
      const { imageAlbum, singleItems } = partitionPendingAttachments(itemsToSend);
      const disappearingHours = selectedConv.disappearingHours || 0;
      const replyMeta = activeReply
        ? {
            replyToId: activeReply.id,
            replyToText: (activeReply.text || activeReply.fileName || 'Attachment').slice(0, 280),
            replyToSenderName:
              activeReply.senderId === profile.uid
                ? profile.nickname
                : getDisplayName(peerProfiles[activeReply.senderId], 'User'),
          }
        : {};

      const optimisticMessages: ChatMessage[] = [];
      let albumJob:
        | {
            tempId: string;
            items: PendingAttachment[];
            blobUrls: string[];
            caption: string;
          }
        | null = null;
      const singleJobs: {
        tempId: string;
        item: PendingAttachment;
        blobUrl: string;
        caption: string;
        reply: {
          replyToId?: string;
          replyToText?: string;
          replyToSenderName?: string;
        };
      }[] = [];

      let usedReply = false;

      if (imageAlbum && imageAlbum.length >= 2) {
        const albumTempId = `temp_album_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const blobUrls = imageAlbum.map((img) => URL.createObjectURL(img.file));
        const optimisticAttachments: MessageAttachmentItem[] = imageAlbum.map((img, idx) => ({
          fileName: img.file.name,
          fileSize: img.file.size,
          fileMime: img.file.type || 'image/jpeg',
          fileUrl: blobUrls[idx],
        }));
        const primary = optimisticAttachments[0];
        optimisticMessages.push({
          id: albumTempId,
          clientMsgId: albumTempId,
          senderId: profile.uid,
          type: 'file',
          text,
          fileName: primary.fileName,
          fileSize: primary.fileSize,
          fileMime: primary.fileMime,
          fileUrl: primary.fileUrl,
          attachments: optimisticAttachments,
          ...replyMeta,
          expiresAt: computeExpirationIso(disappearingHours),
          readBy: [profile.uid],
          deliveredTo: [],
          localStatus: 'sending',
          createdAt: new Date().toISOString(),
        });
        albumJob = { tempId: albumTempId, items: imageAlbum, blobUrls, caption: text };
        usedReply = true;
      }

      for (let i = 0; i < singleItems.length; i += 1) {
        const item = singleItems[i];
        const useCaptionAndReply = !usedReply && i === 0;
        const captionForItem = useCaptionAndReply ? text : '';
        const itemReplyMeta = useCaptionAndReply ? replyMeta : {};
        const itemTempId = `temp_file_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;
        const blobUrl = URL.createObjectURL(item.file);
        optimisticMessages.push({
          id: itemTempId,
          clientMsgId: itemTempId,
          senderId: profile.uid,
          type: 'file',
          text: captionForItem,
          fileName: item.file.name,
          fileSize: item.file.size,
          fileMime: item.file.type || 'application/octet-stream',
          fileUrl: blobUrl,
          ...itemReplyMeta,
          expiresAt: computeExpirationIso(disappearingHours),
          readBy: [profile.uid],
          deliveredTo: [],
          localStatus: 'sending',
          createdAt: new Date().toISOString(),
        });
        singleJobs.push({
          tempId: itemTempId,
          item,
          blobUrl,
          caption: captionForItem,
          reply: itemReplyMeta,
        });
      }

      const lastOpt = optimisticMessages[optimisticMessages.length - 1];
      const previewLabel =
        lastOpt?.attachments && lastOpt.attachments.length >= 2
          ? lastOpt.text || `📷 ${lastOpt.attachments.length} Photos`
          : lastOpt?.text || `File: ${lastOpt?.fileName || 'Attachment'}`;

      // Show every image/album/file on screen immediately and unlock composer right away
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: [...(prev[convId] || []), ...optimisticMessages],
      }));
      setConversations((prev) =>
        prev
          .map((c) =>
            c.conversationId === convId
              ? {
                  ...c,
                  lastMessageText: previewLabel.slice(0, 400),
                  lastMessageType: 'file' as const,
                  lastMessageSenderId: profile.uid,
                  lastMessageReadBy: [],
                  lastMessageAt: lastOpt?.createdAt || new Date().toISOString(),
                }
              : c,
          )
          .sort((a, b) => (String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1)),
      );
      clearPendingAttachments();
      setReplyTo(null);
      setDraft('');
      if (!isDemoMode) sendTypingIndicator(convId, false);

      // Run uploads & server confirmation asynchronously in the background
      void (async () => {
        try {
          if (albumJob) {
            try {
              const uploadedAlbum: MessageAttachmentItem[] = [];
              for (let i = 0; i < albumJob.items.length; i += 1) {
                const imgItem = albumJob.items[i];
                setBatchStatusText(
                  `Uploading photo ${i + 1} of ${albumJob.items.length}: ${imgItem.file.name}`,
                );
                setUploadProgress(Math.round((i / albumJob.items.length) * 85) + 5);
                const stored = await uploadMediaWithProgress(imgItem.file, {
                  folder: 'chats',
                  conversationId: convId,
                  isDemoMode,
                  onProgress: (p) =>
                    setUploadProgress(
                      Math.min(
                        98,
                        Math.round(((i + p / 100) / albumJob!.items.length) * 100),
                      ),
                    ),
                });
                uploadedAlbum.push({
                  fileId: stored.id,
                  fileName: stored.originalName,
                  fileSize: stored.size,
                  fileMime: stored.mimeType,
                  fileUrl: stored.url,
                });
              }

              const primary = uploadedAlbum[0];
              if (isDemoMode) {
                setMessagesByConv((prev) => ({
                  ...prev,
                  [convId]: (prev[convId] || []).map((m) =>
                    m.id === albumJob!.tempId
                      ? {
                          ...m,
                          id: `demo_album_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          fileId: primary.fileId,
                          fileName: primary.fileName,
                          fileSize: primary.fileSize,
                          fileMime: primary.fileMime,
                          fileUrl: primary.fileUrl,
                          attachments: uploadedAlbum,
                          deliveredTo: [profile.uid],
                          localStatus: undefined,
                        }
                      : m,
                  ),
                }));
                setConversations((prev) =>
                  prev.map((c) =>
                    c.conversationId === convId
                      ? {
                          ...c,
                          lastMessageReadBy: [profile.uid],
                        }
                      : c,
                  ),
                );
              } else {
                const res = await sendRelayMessage(convId, {
                  type: 'file',
                  text: albumJob.caption,
                  clientMsgId: albumJob.tempId,
                  fileId: primary.fileId,
                  fileName: primary.fileName,
                  fileSize: primary.fileSize,
                  fileMime: primary.fileMime,
                  fileUrl: primary.fileUrl,
                  attachments: uploadedAlbum,
                  ...replyMeta,
                });
                const confirmed: ChatMessage = { ...res.message, localStatus: undefined };
                setMessagesByConv((prev) => {
                  const list = prev[convId] || [];
                  if (list.some((m) => m.id === confirmed.id)) {
                    return {
                      ...prev,
                      [convId]: list
                        .filter((m) => m.id !== albumJob!.tempId)
                        .map((m) => (m.id === confirmed.id ? confirmed : m)),
                    };
                  }
                  return {
                    ...prev,
                    [convId]: list.map((m) => (m.id === albumJob!.tempId ? confirmed : m)),
                  };
                });
                setConversations((prev) =>
                  prev
                    .map((c) => (c.conversationId === convId ? res.conversation : c))
                    .sort((a, b) =>
                      String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1,
                    ),
                );
              }

              const urlsToRevoke = [...albumJob.blobUrls];
              setTimeout(() => {
                urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
              }, 1800);
            } catch (err) {
              setMessagesByConv((prev) => ({
                ...prev,
                [convId]: (prev[convId] || []).map((m) =>
                  m.id === albumJob!.tempId ? { ...m, localStatus: 'failed' } : m,
                ),
              }));
              setActionError(err instanceof Error ? err.message : 'Failed to send photo album.');
            }
          }

          for (let i = 0; i < singleJobs.length; i += 1) {
            const job = singleJobs[i];
            try {
              setBatchStatusText(
                singleJobs.length > 1
                  ? `Sending file ${i + 1} of ${singleJobs.length}: ${job.item.file.name}`
                  : `Sending ${job.item.file.name}...`,
              );
              setUploadProgress(5);
              const stored = await uploadMediaWithProgress(job.item.file, {
                folder: 'chats',
                conversationId: convId,
                isDemoMode,
                onProgress: setUploadProgress,
              });

              if (isDemoMode) {
                setMessagesByConv((prev) => ({
                  ...prev,
                  [convId]: (prev[convId] || []).map((m) =>
                    m.id === job.tempId
                      ? {
                          ...m,
                          id: `demo_file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          fileId: stored.id,
                          fileName: stored.originalName,
                          fileSize: stored.size,
                          fileMime: stored.mimeType,
                          fileUrl: stored.url,
                          deliveredTo: [profile.uid],
                          localStatus: undefined,
                        }
                      : m,
                  ),
                }));
                setConversations((prev) =>
                  prev.map((c) =>
                    c.conversationId === convId
                      ? {
                          ...c,
                          lastMessageReadBy: [profile.uid],
                        }
                      : c,
                  ),
                );
              } else {
                const res = await sendRelayMessage(convId, {
                  type: 'file',
                  text: job.caption,
                  clientMsgId: job.tempId,
                  fileId: stored.id,
                  fileName: stored.originalName,
                  fileSize: stored.size,
                  fileMime: stored.mimeType,
                  fileUrl: stored.url,
                  ...job.reply,
                });
                const confirmed: ChatMessage = { ...res.message, localStatus: undefined };
                setMessagesByConv((prev) => {
                  const list = prev[convId] || [];
                  if (list.some((m) => m.id === confirmed.id)) {
                    return {
                      ...prev,
                      [convId]: list
                        .filter((m) => m.id !== job.tempId)
                        .map((m) => (m.id === confirmed.id ? confirmed : m)),
                    };
                  }
                  return {
                    ...prev,
                    [convId]: list.map((m) => (m.id === job.tempId ? confirmed : m)),
                  };
                });
                setConversations((prev) =>
                  prev
                    .map((c) => (c.conversationId === convId ? res.conversation : c))
                    .sort((a, b) =>
                      String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1,
                    ),
                );
              }

              const urlToRevoke = job.blobUrl;
              setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1800);
            } catch (err) {
              setMessagesByConv((prev) => ({
                ...prev,
                [convId]: (prev[convId] || []).map((m) =>
                  m.id === job.tempId ? { ...m, localStatus: 'failed' } : m,
                ),
              }));
              setActionError(err instanceof Error ? err.message : 'Failed to send file.');
            }
          }
        } finally {
          setBatchStatusText(null);
          setUploadProgress(null);
        }
      })();
      return;
    }

    const nowIso = new Date().toISOString();
    const replyMeta = activeReply
      ? {
          replyToId: activeReply.id,
          replyToText: (activeReply.text || activeReply.fileName || 'Attachment').slice(0, 280),
          replyToSenderName:
            activeReply.senderId === profile.uid
              ? profile.nickname
              : getDisplayName(peerProfiles[activeReply.senderId], 'User'),
        }
      : {};

    if (isDemoMode) {
      const msg: ChatMessage = {
        id: `demo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: profile.uid,
        type: 'text',
        text,
        ...replyMeta,
        expiresAt: computeExpirationIso(selectedConv.disappearingHours || 0),
        readBy: [profile.uid],
        deliveredTo: [profile.uid],
        createdAt: nowIso,
      };
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: [...(prev[convId] || []), msg],
      }));
      setConversations((prev) =>
        prev.map((c) =>
          c.conversationId === convId
            ? {
                ...c,
                lastMessageText: text,
                lastMessageSenderId: profile.uid,
                lastMessageReadBy: [profile.uid],
                lastMessageAt: nowIso,
              }
            : c,
        ),
      );
      setReplyTo(null);
      setDraft('');
      return;
    }

    // Instant optimistic message insertion (Clock -> 1 Grey Tick -> Blue Double Tick)
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      clientMsgId: tempId,
      senderId: profile.uid,
      type: 'text',
      text,
      ...replyMeta,
      expiresAt: computeExpirationIso(selectedConv.disappearingHours || 0),
      readBy: [profile.uid],
      deliveredTo: [],
      localStatus: 'sending',
      createdAt: nowIso,
    };

    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: [...(prev[convId] || []), optimisticMsg],
    }));
    setConversations((prev) =>
      prev
        .map((c) =>
          c.conversationId === convId
            ? {
                ...c,
                lastMessageText: text.slice(0, 400),
                lastMessageType: 'text' as const,
                lastMessageSenderId: profile.uid,
                lastMessageReadBy: [],
                lastMessageAt: nowIso,
              }
            : c,
        )
        .sort((a, b) => (String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1)),
    );
    setReplyTo(null);
    setDraft('');
    sendTypingIndicator(convId, false);

    try {
      const res = await sendRelayMessage(convId, {
        type: 'text',
        text,
        clientMsgId: tempId,
        ...replyMeta,
      });
      const confirmed: ChatMessage = { ...res.message, localStatus: undefined };
      setMessagesByConv((prev) => {
        const list = prev[convId] || [];
        if (list.some((m) => m.id === confirmed.id)) {
          return {
            ...prev,
            [convId]: list
              .filter((m) => m.id !== tempId)
              .map((m) => (m.id === confirmed.id ? confirmed : m)),
          };
        }
        return {
          ...prev,
          [convId]: list.map((m) => (m.id === tempId ? confirmed : m)),
        };
      });
      setConversations((prev) =>
        prev
          .map((c) => (c.conversationId === convId ? res.conversation : c))
          .sort((a, b) => (String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1)),
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to send message.';
      if (/not found/i.test(errMsg) && !selectedConv.isGroup && selectedPeerUid) {
        try {
          const recovered = await startRelayConversation(selectedPeerUid);
          const targetConvId = recovered.conversation.conversationId;
          const retryRes = await sendRelayMessage(targetConvId, {
            type: 'text',
            text,
            clientMsgId: tempId,
            ...replyMeta,
          });
          const confirmed: ChatMessage = { ...retryRes.message, localStatus: undefined };
          setPeerProfiles((prev) =>
            mergePeerProfilesMap(prev, { [recovered.peer.uid]: recovered.peer }),
          );
          setMessagesByConv((prev) => {
            const cleanedOld = (prev[convId] || []).filter((m) => m.id !== tempId);
            const targetList = prev[targetConvId] || [];
            const nextTargetList = targetList.some((m) => m.id === confirmed.id)
              ? targetList.map((m) => (m.id === confirmed.id ? confirmed : m))
              : [...targetList.filter((m) => m.id !== tempId), confirmed];
            return {
              ...prev,
              ...(convId !== targetConvId ? { [convId]: cleanedOld } : {}),
              [targetConvId]: nextTargetList,
            };
          });
          setConversations((prev) => {
            const others = prev.filter(
              (c) => c.conversationId !== convId && c.conversationId !== targetConvId,
            );
            return [retryRes.conversation, ...others].sort((a, b) =>
              String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1,
            );
          });
          if (targetConvId !== convId) {
            setSelectedConvId(targetConvId);
          }
          setActionError(null);
          return;
        } catch {
          // Fall back to marking failed below
        }
      }
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.id === tempId ? { ...m, localStatus: 'failed' } : m,
        ),
      }));
      setActionError(errMsg);
    }
  };

  const sendStoredFileMessage = async (
    stored: StoredFileRecord,
    caption = '',
    replyContext: ChatMessage | null = null,
  ) => {
    if (!selectedConv || selectedConv.status !== 'active') return;
    const convId = selectedConv.conversationId;
    const nowIso = new Date().toISOString();
    const replyMeta = replyContext
      ? {
          replyToId: replyContext.id,
          replyToText: (replyContext.text || replyContext.fileName || 'Attachment').slice(0, 280),
          replyToSenderName:
            replyContext.senderId === profile.uid
              ? profile.nickname
              : getDisplayName(peerProfiles[replyContext.senderId], 'User'),
        }
      : {};

    if (isDemoMode) {
      const msg: ChatMessage = {
        id: `demo_file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: profile.uid,
        type: 'file',
        text: caption,
        fileId: stored.id,
        fileName: stored.originalName,
        fileSize: stored.size,
        fileMime: stored.mimeType,
        fileUrl: stored.url,
        ...replyMeta,
        readBy: [profile.uid],
        deliveredTo: [profile.uid],
        createdAt: nowIso,
      };
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: [...(prev[convId] || []), msg],
      }));
      setConversations((prev) =>
        prev.map((c) =>
          c.conversationId === convId
            ? {
                ...c,
                lastMessageText: caption || `File: ${stored.originalName}`,
                lastMessageSenderId: profile.uid,
                lastMessageReadBy: [profile.uid],
                lastMessageAt: nowIso,
              }
            : c,
        ),
      );
      return;
    }

    const tempId = `temp_file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const optimisticFileMsg: ChatMessage = {
      id: tempId,
      clientMsgId: tempId,
      senderId: profile.uid,
      type: 'file',
      text: caption,
      fileId: stored.id,
      fileName: stored.originalName,
      fileSize: stored.size,
      fileMime: stored.mimeType,
      fileUrl: stored.url,
      ...replyMeta,
      readBy: [profile.uid],
      deliveredTo: [],
      localStatus: 'sending',
      createdAt: nowIso,
    };

    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: [...(prev[convId] || []), optimisticFileMsg],
    }));

    try {
      const res = await sendRelayMessage(convId, {
        type: 'file',
        text: caption,
        clientMsgId: tempId,
        fileId: stored.id,
        fileName: stored.originalName,
        fileSize: stored.size,
        fileMime: stored.mimeType,
        fileUrl: stored.url,
        ...replyMeta,
      });
      const confirmed: ChatMessage = { ...res.message, localStatus: undefined };
      setMessagesByConv((prev) => {
        const list = prev[convId] || [];
        if (list.some((m) => m.id === confirmed.id)) {
          return {
            ...prev,
            [convId]: list
              .filter((m) => m.id !== tempId)
              .map((m) => (m.id === confirmed.id ? confirmed : m)),
          };
        }
        return {
          ...prev,
          [convId]: list.map((m) => (m.id === tempId ? confirmed : m)),
        };
      });
      setConversations((prev) =>
        prev.map((c) => (c.conversationId === convId ? res.conversation : c)),
      );
    } catch (err) {
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.id === tempId ? { ...m, localStatus: 'failed' } : m,
        ),
      }));
      throw err;
    }
  };

  // Voice Note Recording
  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setActionError('Microphone recording is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      recordChunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) recordChunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice_note_${Date.now()}.webm`, {
          type: 'audio/webm',
        });
        const url = URL.createObjectURL(blob);
        setRecordedAudio((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { file, url, sec: recordSec || 1 };
        });
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = setInterval(() => setRecordSec((s) => s + 1), 1000);
    } catch {
      setActionError('Microphone permission denied.');
    }
  };

  const stopVoiceRecording = () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    recorderRef.current?.stop();
    setRecording(false);
  };

  const sendVoiceNote = async () => {
    if (!recordedAudio || !selectedConv) return;
    const voiceSnapshot = recordedAudio;
    const convId = selectedConv.conversationId;
    const durationSec = recordSec || voiceSnapshot.sec || 1;
    const createdAt = new Date().toISOString();
    const tempId = `temp_voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const optimisticVoiceUrl = URL.createObjectURL(voiceSnapshot.file);

    const optimisticVoiceMsg: ChatMessage = {
      id: tempId,
      clientMsgId: tempId,
      senderId: profile.uid,
      type: 'voice',
      text: '',
      fileName: voiceSnapshot.file.name,
      fileSize: voiceSnapshot.file.size,
      fileMime: voiceSnapshot.file.type || 'audio/webm',
      fileUrl: optimisticVoiceUrl,
      voiceDurationSec: durationSec,
      readBy: [profile.uid],
      deliveredTo: [],
      localStatus: 'sending',
      createdAt,
    };

    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: [...(prev[convId] || []), optimisticVoiceMsg],
    }));
    setConversations((prev) =>
      prev
        .map((c) =>
          c.conversationId === convId
            ? {
                ...c,
                lastMessageText: `Voice message (${formatDuration(durationSec)})`,
                lastMessageType: 'voice' as const,
                lastMessageSenderId: profile.uid,
                lastMessageReadBy: [],
                lastMessageAt: createdAt,
              }
            : c,
        )
        .sort((a, b) => (String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1)),
    );

    URL.revokeObjectURL(voiceSnapshot.url);
    setRecordedAudio(null);
    setUploadProgress(10);

    try {
      const stored = await uploadMediaWithProgress(voiceSnapshot.file, {
        folder: 'chats',
        conversationId: convId,
        isDemoMode,
        onProgress: setUploadProgress,
      });
      if (isDemoMode) {
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: (prev[convId] || []).map((m) =>
            m.id === tempId
              ? {
                  ...m,
                  id: `demo_voice_${Date.now()}`,
                  fileId: stored.id,
                  fileName: stored.originalName,
                  fileMime: stored.mimeType,
                  fileUrl: stored.url,
                  deliveredTo: [profile.uid],
                  localStatus: undefined,
                }
              : m,
          ),
        }));
      } else {
        const res = await sendRelayMessage(convId, {
          type: 'voice',
          text: '',
          clientMsgId: tempId,
          fileId: stored.id,
          fileName: stored.originalName,
          fileSize: stored.size,
          fileMime: stored.mimeType,
          fileUrl: stored.url,
          voiceDurationSec: durationSec,
        });
        const confirmed: ChatMessage = { ...res.message, localStatus: undefined };
        setMessagesByConv((prev) => {
          const list = prev[convId] || [];
          if (list.some((m) => m.id === confirmed.id)) {
            return {
              ...prev,
              [convId]: list
                .filter((m) => m.id !== tempId)
                .map((m) => (m.id === confirmed.id ? confirmed : m)),
            };
          }
          return {
            ...prev,
            [convId]: list.map((m) => (m.id === tempId ? confirmed : m)),
          };
        });
        setConversations((prev) =>
          prev
            .map((c) => (c.conversationId === convId ? res.conversation : c))
            .sort((a, b) =>
              String(a.lastMessageAt || '') < String(b.lastMessageAt || '') ? 1 : -1,
            ),
        );
      }
      setTimeout(() => URL.revokeObjectURL(optimisticVoiceUrl), 1800);
    } catch (err) {
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.id === tempId ? { ...m, localStatus: 'failed' } : m,
        ),
      }));
      setActionError(err instanceof Error ? err.message : 'Failed to send voice note.');
    } finally {
      setUploadProgress(null);
    }
  };

  // AI Actions (Explicit User Trigger Only)
  const handleAiAction = async (
    action: 'translate' | 'summarize' | 'suggestReplies' | 'improveGrammar' | 'rewriteTone' | 'explain',
    text?: string,
    tone?: string,
  ) => {
    setAiBusy(true);
    setAiMenuOpen(false);
    setActionError(null);
    try {
      if (isDemoMode) {
        if (action === 'improveGrammar') setDraft(draft.trim() || 'Looking forward to syncing with you shortly!');
        else if (action === 'suggestReplies') {
          setAiBanner({
            title: 'Suggested Replies',
            content: 'Pick a quick reply to insert into your composer:',
            suggestions: ['Sounds great, let us review now.', 'I just uploaded the latest build.', 'Can we hop on a quick call?'],
          });
        } else {
          setAiBanner({
            title: `AI ${action}`,
            content: 'Sign in with Google or Guest Mode with GEMINI_API_KEY configured to run live Gemini transformations.',
          });
        }
        return;
      }

      const recentMsgs = messages.slice(-20).map((m) => ({
        sender: m.senderId === profile.uid ? 'Me' : peerProfiles[m.senderId]?.nickname || 'Peer',
        text: m.text || m.fileName || '',
      }));

      const result = await runAiAssist({
        action,
        text: text ?? draft,
        tone,
        messages: recentMsgs,
      });

      if (action === 'improveGrammar' || action === 'rewriteTone') {
        setDraft(result);
      } else if (action === 'suggestReplies') {
        const lines = result
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 3);
        setAiBanner({
          title: 'Suggested Replies',
          content: 'Click a suggestion to populate your composer:',
          suggestions: lines,
        });
      } else {
        setAiBanner({
          title:
            action === 'summarize'
              ? 'Conversation Summary'
              : action === 'translate'
                ? 'Translation'
                : 'Explanation',
          content: result,
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'AI helper unavailable.');
    } finally {
      setAiBusy(false);
    }
  };

  // WebRTC Calls
  const acquireUserMedia = async (
    mode: CallMode,
    camFacing: 'user' | 'environment' = facingMode,
  ): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Browser media devices are unavailable here.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video' ? { facingMode: camFacing } : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMediaError(null);
      return stream;
    } catch {
      setMediaError(
        mode === 'video'
          ? 'Camera or microphone permission unavailable; continuing signaling.'
          : 'Microphone permission unavailable; continuing signaling.',
      );
      return null;
    }
  };

  const handleSwitchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: nextFacing },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (oldTrack) {
        localStreamRef.current?.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current?.addTrack(newTrack);
      setLocalStream(localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null);
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
    } catch {
      setActionError('Only one camera device available on this device.');
    }
  };

  const triggerIceRestart = async (forceRefresh = false) => {
    const pc = pcRef.current;
    const callId = activeCallRef.current?.id;
    if (!pc || !callId) return;
    if (!forceRefresh && iceRestartAttemptsRef.current >= 2) {
      setCallConnectionState('failed');
      setCallError('Call connection lost. Tap Retry to reconnect via TURN relay.');
      return;
    }
    iceRestartAttemptsRef.current += 1;
    setCallConnectionState('reconnecting');
    setCallError(null);
    try {
      const nextRtcConfig = await fetchRtcConfiguration({ forceRefresh: true });
      if (typeof pc.setConfiguration === 'function') {
        pc.setConfiguration(nextRtcConfig);
      }
      const offerDesc = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offerDesc);
      await renegotiateRelayCall(callId, {
        type: 'offer',
        sdp: offerDesc.sdp || '',
      });
    } catch {
      setCallConnectionState('failed');
      setCallError('Unable to reconnect call. Check your network and retry.');
    }
  };

  const attachPeerLifecycle = (pc: RTCPeerConnection) => {
    const handleStateUpdate = () => {
      const iceState = pc.iceConnectionState;
      const connState = pc.connectionState;
      if (iceState === 'connected' || iceState === 'completed' || connState === 'connected') {
        if (iceRestartTimerRef.current) {
          clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }
        iceRestartAttemptsRef.current = 0;
        setCallConnectionState('connected');
        setCallError(null);
        return;
      }
      if (iceState === 'disconnected') {
        setCallConnectionState('reconnecting');
        if (!iceRestartTimerRef.current) {
          iceRestartTimerRef.current = setTimeout(() => {
            iceRestartTimerRef.current = null;
            if (pcRef.current === pc && pc.iceConnectionState === 'disconnected') {
              triggerIceRestart(false).catch(() => {});
            }
          }, 2500);
        }
        return;
      }
      if (iceState === 'failed' || connState === 'failed') {
        if (iceRestartTimerRef.current) {
          clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }
        triggerIceRestart(false).catch(() => {});
      }
    };

    pc.oniceconnectionstatechange = handleStateUpdate;
    pc.onconnectionstatechange = handleStateUpdate;
    pc.onicecandidateerror = (event) => {
      if (event.errorCode === 401 || event.errorCode === 403) {
        setCallError('TURN credentials rejected; refreshing relay configuration...');
      }
    };
  };

  const handleStartCall = async (
    mode: CallMode,
    override?: { conversation: Conversation; peer: UserProfile },
  ) => {
    const targetConv = override?.conversation || selectedConv;
    const targetPeer = override?.peer || selectedPeer;
    if (!targetConv || !targetPeer || targetConv.status !== 'active' || callStarting) return;
    if (isDemoMode) {
      await acquireUserMedia(mode);
      setDemoCall({ mode, peer: targetPeer, status: 'ringing' });
      return;
    }

    setCallStarting(mode);
    setCallConnectionState('loading-ice');
    setCallError(null);
    try {
      const [stream, rtcConfig] = await Promise.all([
        acquireUserMedia(mode),
        fetchRtcConfiguration(),
      ]);
      setCallConnectionState('connecting');
      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;
      pendingRemoteCandidatesRef.current = [];
      attachPeerLifecycle(pc);
      if (stream) stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const remote = new MediaStream();
      setRemoteStream(remote);
      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => remote.addTrack(track));
      };

      let createdCallId: string | null = null;
      const earlyLocalCandidates: RTCIceCandidateInit[] = [];
      pc.onicecandidate = (event) => {
        if (!event.candidate?.candidate) return;
        const candJson = event.candidate.toJSON();
        if (createdCallId) {
          sendRelayIceCandidate(createdCallId, candJson);
        } else {
          earlyLocalCandidates.push(candJson);
        }
      };

      const offerDesc = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: mode === 'video',
      });
      await pc.setLocalDescription(offerDesc);

      const created = await createRelayCall({
        conversationId: targetConv.conversationId,
        calleeId: targetPeer.uid,
        mode,
        offer: { type: 'offer', sdp: offerDesc.sdp || '' },
      });
      createdCallId = created.id;
      setActiveCall(created);

      while (earlyLocalCandidates.length > 0) {
        const nextCand = earlyLocalCandidates.shift();
        if (nextCand) {
          sendRelayIceCandidate(created.id, nextCand);
        }
      }
    } catch (err) {
      cleanupPeerConnection();
      setActionError(err instanceof Error ? err.message : 'Unable to initiate call.');
    } finally {
      setCallStarting(null);
    }
  };

  const handleAcceptCall = async () => {
    if (!activeCall || callAccepting) return;
    setCallAccepting(true);
    setCallConnectionState('loading-ice');
    setCallError(null);
    try {
      const [stream, rtcConfig] = await Promise.all([
        acquireUserMedia(activeCall.mode),
        fetchRtcConfiguration(),
      ]);
      setCallConnectionState('connecting');
      const pc = new RTCPeerConnection(rtcConfig);
      pcRef.current = pc;
      pendingRemoteCandidatesRef.current = [];
      attachPeerLifecycle(pc);
      if (stream) stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const remote = new MediaStream();
      setRemoteStream(remote);
      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => remote.addTrack(track));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate?.candidate) {
          sendRelayIceCandidate(activeCall.id, event.candidate.toJSON());
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(activeCall.offer));
      const buffered = pendingRemoteCandidatesRef.current.splice(0);
      for (const cand of buffered) {
        pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }

      const answerDesc = await pc.createAnswer();
      await pc.setLocalDescription(answerDesc);

      const res = await answerRelayCall(activeCall.id, {
        type: 'answer',
        sdp: answerDesc.sdp || '',
      });
      res.candidates.offer.forEach((cand) => {
        pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      });
      setActiveCall(res.call);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to accept call.';
      setCallConnectionState('failed');
      setCallError(msg);
      setActionError(msg);
    } finally {
      setCallAccepting(false);
    }
  };

  const handleDeclineCall = async () => {
    if (!activeCall) return;
    try {
      await updateRelayCallStatus(activeCall.id, 'declined');
    } finally {
      cleanupPeerConnection();
      setActiveCall(null);
    }
  };

  const handleHangupCall = async (durationSec: number) => {
    if (demoCall) {
      cleanupPeerConnection();
      setDemoCall(null);
      return;
    }
    if (!activeCall) return;
    const nextStatus =
      activeCall.status === 'ringing' && activeCall.callerId === profile.uid
        ? 'missed'
        : 'ended';
    try {
      await updateRelayCallStatus(activeCall.id, nextStatus, durationSec);
      if (selectedConv && selectedConv.conversationId === activeCall.conversationId) {
        await sendRelayMessage(activeCall.conversationId, {
          type: 'call_log',
          text:
            nextStatus === 'missed'
              ? `Missed ${activeCall.mode} call`
              : `${activeCall.mode === 'video' ? 'Video' : 'Audio'} call · ${formatDuration(durationSec)}`,
          callMode: activeCall.mode,
          callDurationSec: durationSec,
        }).catch(() => {});
      }
    } finally {
      cleanupPeerConnection();
      setActiveCall(null);
    }
  };

  const applyFormat = (prefix: string, suffix = prefix, placeholder = 'text') => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draft.length;
    const end = el ? el.selectionEnd : draft.length;
    const { nextValue, nextCursorStart, nextCursorEnd } = applyMarkdownWrap(
      draft,
      start,
      end,
      prefix,
      suffix,
      placeholder,
    );
    setDraft(nextValue);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursorStart, nextCursorEnd);
      }
    });
  };

  const insertLinePrefix = (linePrefix: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : draft.length;
    const before = draft.slice(0, start);
    const needsNewline = before.length > 0 && !before.endsWith('\n');
    const insertion = `${needsNewline ? '\n' : ''}${linePrefix}`;
    setDraft(`${before}${insertion}${draft.slice(start)}`);
  };

  const wallpaperClass =
    settings.chatWallpaper === 'grid'
      ? 'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)]'
      : settings.chatWallpaper === 'warm'
        ? 'bg-amber-50/40 dark:bg-[#0b141a]'
        : settings.chatWallpaper === 'slate'
          ? 'bg-slate-100 dark:bg-[#0b141a]'
          : 'wa-chat-wallpaper';

  const msgFontClass =
    settings.fontSize === 'sm'
      ? 'text-xs'
      : settings.fontSize === 'lg'
        ? 'text-base'
        : 'text-sm';

  const activeAccent = useMemo(() => {
    switch (settings.accentColor) {
      case 'indigo':
        return { main: '#4338ca', softBg: '#e0e7ff', softText: '#3730a3' };
      case 'rose':
        return { main: '#be123c', softBg: '#ffe4e6', softText: '#9f1239' };
      case 'amber':
        return { main: '#b45309', softBg: '#fef3c7', softText: '#92400e' };
      case 'emerald':
        return { main: '#047857', softBg: '#d1fae5', softText: '#065f46' };
      default:
        return { main: '#008069', softBg: '#d9fdd3', softText: '#008069' };
    }
  }, [settings.accentColor]);

  const quickReplyMatches = useMemo(
    () => matchQuickReplies(draft, settings.businessTools?.quickReplies || []),
    [draft, settings.businessTools?.quickReplies],
  );

  const hasAnyLabeledChats = useMemo(
    () => activeConversations.some((c) => (c.labelsByUser?.[profile.uid]?.length || 0) > 0),
    [activeConversations, profile.uid],
  );

  const selectedPresence = selectedPeerUid ? presenceMap[selectedPeerUid] : undefined;
  const typingPeers = selectedConvId
    ? (typingUsersByConv[selectedConvId] || []).filter((u) => u !== profile.uid)
    : [];

  const inChatMatchIds = useMemo(
    () => getSearchMatchMessageIds(messages, inChatQuery),
    [messages, inChatQuery],
  );

  const activeSearchMatchId =
    inChatMatchIds.length > 0 && inChatMatchIndex >= 0 && inChatMatchIndex < inChatMatchIds.length
      ? inChatMatchIds[inChatMatchIndex]
      : null;

  const filteredMessages = useMemo(
    () =>
      messages.filter((m) => {
        if (!messageMatchesInChatFilter(m, profile.uid, inChatFilter)) return false;
        if (inChatFilter !== 'all' && inChatQuery.trim()) {
          return (
            (m.text || '').toLowerCase().includes(inChatQuery.toLowerCase()) ||
            (m.fileName || '').toLowerCase().includes(inChatQuery.toLowerCase())
          );
        }
        return true;
      }),
    [messages, profile.uid, inChatFilter, inChatQuery],
  );

  const scrollToMessage = (msgId: string) => {
    setHighlightedMsgId(msgId);
    requestAnimationFrame(() => {
      messageRowRefs.current[msgId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
    setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === msgId ? null : cur));
    }, 1800);
  };

  const handleJumpInChatMatch = (direction: 'next' | 'prev') => {
    if (inChatMatchIds.length === 0) return;
    const nextIdx = getNextSearchMatchIndex(inChatMatchIndex, inChatMatchIds.length, direction);
    setInChatMatchIndex(nextIdx);
    const targetId = inChatMatchIds[nextIdx];
    if (targetId) scrollToMessage(targetId);
  };

  const totalUnreadChats = activeConversations.reduce(
    (sum, c) => sum + ((c.unreadCounts?.[profile.uid] || 0) > 0 ? 1 : 0),
    0,
  );

  const groupedStories = useMemo(
    () => groupStatusesByAuthor(statuses, profile.uid),
    [statuses, profile.uid],
  );

  const unviewedStoryCount = groupedStories.recentGroups.length;

  const starredEntries = useMemo(() => {
    const items: { convId: string; title: string; senderLabel: string; msg: ChatMessage }[] = [];
    conversations.forEach((c) => {
      const otherUid = c.participantIds.find((p) => p !== profile.uid) || '';
      const otherPeer = peerProfiles[otherUid];
      const title = c.isGroup
        ? c.groupName || 'Group'
        : getDisplayName(otherPeer, 'Chat');
      (messagesByConv[c.conversationId] || []).forEach((m) => {
        if (!m.deletedForEveryone && m.starredBy?.includes(profile.uid)) {
          const sp = peerProfiles[m.senderId];
          items.push({
            convId: c.conversationId,
            title,
            senderLabel:
              m.senderId === profile.uid
                ? 'You'
                : getDisplayName(sp, 'Contact'),
            msg: m,
          });
        }
      });
    });
    return items;
  }, [conversations, messagesByConv, peerProfiles, profile.uid]);

  const handleStartCallWithPeer = async (peer: UserProfile, mode: CallMode) => {
    const conv = await handleStartChatFromCode({
      code: peer.uniqueCode,
      uid: peer.uid,
      nickname: peer.nickname,
      username: peer.username,
      avatarUrl: peer.avatarUrl,
      privacy: peer.privacy,
      bio: peer.bio,
    });
    if (!conv || conv.status !== 'active') {
      setActionError('Private chat request must be accepted before calling.');
      return;
    }
    await handleStartCall(mode, { conversation: conv, peer });
  };

  const handleReplyToStory = async (story: StatusStory, text: string) => {
    const targetPeer = peerProfiles[story.uid];
    const convId = getConversationId(profile.uid, story.uid);
    if (!conversations.some((c) => c.conversationId === convId)) {
      if (targetPeer) {
        await handleStartChatFromCode({
          code: targetPeer.uniqueCode,
          uid: targetPeer.uid,
          nickname: targetPeer.nickname,
          username: targetPeer.username,
          avatarUrl: targetPeer.avatarUrl,
          privacy: targetPeer.privacy,
          bio: targetPeer.bio,
        });
      } else if (!isDemoMode) {
        const res = await startRelayConversation(story.uid);
        setPeerProfiles((prev) => ({ ...prev, [res.peer.uid]: res.peer }));
        setConversations((prev) =>
          prev.some((c) => c.conversationId === res.conversation.conversationId)
            ? prev
            : [res.conversation, ...prev],
        );
      }
    }

    const formattedReply = `> Status reply: ${story.text ? story.text.slice(0, 60) : story.type}\n\n${text}`;
    if (isDemoMode) {
      const msg: ChatMessage = {
        id: `demo_st_${Date.now()}`,
        senderId: profile.uid,
        type: 'text',
        text: formattedReply,
        readBy: [profile.uid],
        deliveredTo: [profile.uid],
        createdAt: new Date().toISOString(),
      };
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: [...(prev[convId] || []), msg],
      }));
      setConversations((prev) =>
        prev.map((c) =>
          c.conversationId === convId
            ? {
                ...c,
                lastMessageText: text,
                lastMessageSenderId: profile.uid,
                lastMessageReadBy: [profile.uid],
                lastMessageAt: new Date().toISOString(),
              }
            : c,
        ),
      );
      return;
    }

    await sendRelayMessage(convId, {
      type: 'text',
      text: formattedReply,
    });
  };

  const getSenderProfileBadge = (uid: string) => {
    const p = uid === profile.uid ? profile : peerProfiles[uid];
    return getDisplayName(p, uid);
  };

  const inspectedPeer = inspectedPeerUid
    ? inspectedPeerUid === profile.uid
      ? profile
      : peerProfiles[inspectedPeerUid] || null
    : null;

  const callPeerProfile =
    activeCall && activeCall.callerId !== profile.uid
      ? peerProfiles[activeCall.callerId] || selectedPeer
      : activeCall && activeCall.calleeId !== profile.uid
        ? peerProfiles[activeCall.calleeId] || selectedPeer
        : selectedPeer;

  const handleInquireCatalogItem = async (peer: UserProfile, item: BusinessCatalogItem) => {
    const inquiry = formatCatalogInquiryText(
      item,
      peer.businessProfile?.businessName || peer.nickname,
    );
    const conv = await handleStartChatFromCode({
      code: peer.uniqueCode,
      uid: peer.uid,
      nickname: peer.nickname,
      username: peer.username,
      avatarUrl: peer.avatarUrl,
      privacy: peer.privacy,
      bio: peer.bio,
      businessProfile: peer.businessProfile,
    });
    if (!conv || conv.status !== 'active') {
      setDraft(inquiry);
      return;
    }
    if (isDemoMode) {
      const msg: ChatMessage = {
        id: `demo_inq_${Date.now()}`,
        senderId: profile.uid,
        type: 'text',
        text: inquiry,
        readBy: [profile.uid],
        deliveredTo: [profile.uid],
        createdAt: new Date().toISOString(),
      };
      setMessagesByConv((prev) => ({
        ...prev,
        [conv.conversationId]: [...(prev[conv.conversationId] || []), msg],
      }));
      setConversations((prev) =>
        prev.map((c) =>
          c.conversationId === conv.conversationId
            ? {
                ...c,
                lastMessageText: inquiry.slice(0, 400),
                lastMessageSenderId: profile.uid,
                lastMessageAt: new Date().toISOString(),
              }
            : c,
        ),
      );
      return;
    }
    try {
      const res = await sendRelayMessage(conv.conversationId, {
        type: 'text',
        text: inquiry,
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [conv.conversationId]: (prev[conv.conversationId] || []).some((m) => m.id === res.message.id)
          ? prev[conv.conversationId] || []
          : [...(prev[conv.conversationId] || []), res.message],
      }));
      setConversations((prev) =>
        prev.map((c) => (c.conversationId === conv.conversationId ? res.conversation : c)),
      );
    } catch {
      setDraft(inquiry);
      setTimeout(() => textareaRef.current?.focus(), 60);
    }
  };

  return (
    <div
      data-accent={settings.accentColor}
      style={{ '--relay-accent': activeAccent.main } as React.CSSProperties}
      className="flex h-screen w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Platform Announcement Banner */}
      {announcements.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-b border-teal-200 bg-teal-50 px-4 py-2 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/60 dark:text-teal-200">
          <div className="flex items-center gap-2 truncate">
            <Megaphone className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">{announcements[0].title}:</span>
            <span className="truncate">{announcements[0].message}</span>
          </div>
          <button
            type="button"
            onClick={() => setAnnouncements((prev) => prev.slice(1))}
            aria-label="Dismiss announcement"
            className="shrink-0 text-teal-700 hover:text-teal-950 dark:text-teal-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop WhatsApp Icon Rail */}
        <nav
          aria-label="Primary workspace navigation"
          className="hidden md:flex w-16 shrink-0 flex-col items-center justify-between border-r border-slate-200 bg-[#f0f2f5] py-3 dark:border-slate-800 dark:bg-[#202c33]"
        >
          <div className="flex flex-col items-center gap-2">
            <div
              title="Binary Messenger"
              className="mb-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15"
            >
              <img
                src="/pwa-192x192.png"
                alt="Binary Messenger icon"
                className="h-full w-full scale-[1.06] rounded-full object-cover"
              />
            </div>
            <button
              type="button"
              onClick={() => setSidebarTab('chats')}
              aria-label="Chats tab"
              title="Chats"
              style={sidebarTab === 'chats' ? { backgroundColor: activeAccent.main } : undefined}
              className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'chats'
                  ? 'text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <MessageSquare className="h-5 w-5" />
              {totalUnreadChats > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#25d366] px-1 text-[10px] font-bold text-[#0b141a] tabular-nums">
                  {totalUnreadChats}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarTab('updates')}
              aria-label="Updates and status tab"
              title="Updates & Status"
              className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'updates'
                  ? 'bg-[#008069] text-white shadow-sm dark:bg-[#00a884] dark:text-[#0b141a]'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <CircleDot className="h-5 w-5" />
              {unviewedStoryCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#25d366] ring-2 ring-[#f0f2f5] dark:ring-[#202c33]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarTab('calls')}
              aria-label="Calls tab"
              title="Calls"
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'calls'
                  ? 'bg-[#008069] text-white shadow-sm dark:bg-[#00a884] dark:text-[#0b141a]'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <Phone className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setSidebarTab('starred')}
              aria-label="Starred messages tab"
              title="Starred Messages"
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'starred'
                  ? 'bg-[#008069] text-white shadow-sm dark:bg-[#00a884] dark:text-[#0b141a]'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <Star className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setSidebarTab('requests')}
              aria-label="Chat requests tab"
              title="Private Requests"
              className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'requests'
                  ? 'bg-[#008069] text-white shadow-sm dark:bg-[#00a884] dark:text-[#0b141a]'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <Lock className="h-5 w-5" />
              {pendingChatRequests.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white tabular-nums">
                  {pendingChatRequests.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarTab('friends')}
              aria-label="Contacts and friends tab"
              title="Contacts & Friends"
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'friends'
                  ? 'bg-[#008069] text-white shadow-sm dark:bg-[#00a884] dark:text-[#0b141a]'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <Users className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setSidebarTab('storage')}
              aria-label="File storage tab"
              title="Storage Vault"
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                sidebarTab === 'storage'
                  ? 'bg-[#008069] text-white shadow-sm dark:bg-[#00a884] dark:text-[#0b141a]'
                  : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]'
              }`}
            >
              <FileText className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFindPrefill('');
                setFindModalOpen(true);
              }}
              aria-label="Find user by 10-digit code"
              title="Find by 10-digit code"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]"
            >
              <UserPlus className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]"
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                aria-label="Open admin control center"
                title="Admin Control Center"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-[#2a3942]"
              >
                <ShieldAlert className="h-5 w-5" />
              </button>
            )}
            <PWAInstallButton variant="icon" />
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              aria-label="Profile settings"
              title="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-[#2a3942]"
            >
              <Settings className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setInspectedPeerUid(profile.uid)}
              aria-label="View my profile card"
              title="My Profile"
              className="rounded-full p-0.5 hover:ring-2 hover:ring-[#008069]"
            >
              <Avatar src={profile.avatarUrl} name={profile.nickname} size="sm" />
            </button>
          </div>
        </nav>

        {/* Left Sidebar */}
        <aside
          className={`flex h-full w-full flex-col border-r border-slate-200 bg-white md:w-80 lg:w-96 dark:border-slate-800 dark:bg-[#111b21] ${
            selectedConvId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* WhatsApp-Styled Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#008069] px-4 py-3 text-white md:bg-[#f0f2f5] md:text-slate-900 dark:border-slate-800 dark:bg-[#202c33] dark:text-slate-100">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setInspectedPeerUid(profile.uid)}
                aria-label="Inspect your own profile"
                className="shrink-0 rounded-full"
              >
                <Avatar src={profile.avatarUrl} name={profile.nickname} size="md" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate font-display text-base font-bold">
                    {sidebarTab === 'chats'
                      ? 'You'
                      : sidebarTab === 'updates'
                        ? 'Updates'
                        : sidebarTab === 'calls'
                          ? 'Calls'
                          : sidebarTab === 'starred'
                            ? 'Starred'
                            : sidebarTab === 'requests'
                              ? 'Requests'
                              : sidebarTab === 'friends'
                                ? 'Contacts'
                                : 'Storage'}
                  </p>
                  {profile.privacy === 'private' ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCopyOwnCode}
                  aria-label="Copy my 10-digit code"
                  className="mt-0.5 inline-flex max-w-full items-center gap-1 font-mono text-[11px] opacity-85 tabular-nums hover:opacity-100"
                >
                  <span className="truncate font-sans font-medium">{profile.nickname}</span>
                  <span>·</span>
                  <span className="shrink-0">{formatCodeSpaced(profile.uniqueCode)}</span>
                  {copiedCode ? (
                    <Check className="h-3 w-3 shrink-0" />
                  ) : (
                    <Copy className="h-3 w-3 shrink-0" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setQrModal({ open: true, tab: 'my' })}
                aria-label="My QR code and scanner"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10"
              >
                <QrCode className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setFindPrefill('');
                  setFindModalOpen(true);
                }}
                aria-label="Find by 10-digit code"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10"
              >
                <UserPlus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setGroupModalOpen(true)}
                aria-label="New group chat"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10"
              >
                <Users className="h-4 w-4" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(true)}
                  aria-label="Open admin panel"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-amber-300 md:text-amber-600 hover:bg-black/10 dark:text-amber-400"
                >
                  <ShieldAlert className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 md:hidden dark:hover:bg-white/10"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                aria-label="Profile settings"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/10 md:hidden dark:hover:bg-white/10"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Search Bar & Compact Controls */}
          <div className="space-y-2.5 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={sidebarFilter}
                  onChange={(e) => setSidebarFilter(e.target.value)}
                  placeholder="Search chats, 10-digit ID, or @username..."
                  aria-label="Filter conversations"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-[#f0f2f5] pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-[#008069] focus:bg-white dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(true)}
                aria-label="Global search"
                className="flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#008069] hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-[#00a884]"
              >
                Global
              </button>
            </div>

            {/* Quick Status Strip in Chats View */}
            {sidebarTab === 'chats' && (
              <>
                <div className="flex items-center gap-3 overflow-x-auto pt-0.5 pb-0.5">
                  <button
                    type="button"
                    onClick={() => setStatusModal({ open: true, mode: 'create', story: null })}
                    className="flex shrink-0 flex-col items-center gap-1"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-[#008069] text-[#008069] dark:border-[#00a884] dark:text-[#00a884]">
                      <Plus className="h-4 w-4" />
                    </span>
                    <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                      My Status
                    </span>
                  </button>
                  {[
                    ...(groupedStories.ownGroup ? [{ group: groupedStories.ownGroup, viewed: false }] : []),
                    ...groupedStories.recentGroups.map((g) => ({ group: g, viewed: false })),
                    ...groupedStories.viewedGroups.map((g) => ({ group: g, viewed: true })),
                  ].map(({ group, viewed }) => {
                    const firstStory = group.stories[0];
                    if (!firstStory) return null;
                    const authorPeer = peerProfiles[group.uid];
                    const isSelf = group.uid === profile.uid;
                    return (
                      <button
                        key={group.uid}
                        type="button"
                        onClick={() => setStatusModal({ open: true, mode: 'view', story: firstStory })}
                        className="flex shrink-0 flex-col items-center gap-1"
                      >
                        <span
                          className={`relative rounded-full border-2 p-0.5 ${
                            viewed
                              ? 'border-slate-300 dark:border-slate-600'
                              : 'border-[#25d366]'
                          }`}
                        >
                          <Avatar
                            src={group.authorAvatar || authorPeer?.avatarUrl}
                            name={group.authorName}
                            size="sm"
                          />
                          {group.stories.length > 1 && (
                            <span className="absolute -right-1 -bottom-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#008069] px-1 text-[9px] font-bold text-white ring-1 ring-white dark:ring-[#111b21]">
                              {group.stories.length}
                            </span>
                          )}
                        </span>
                        <span className="max-w-[58px] truncate text-[10px] text-slate-600 dark:text-slate-400">
                          {isSelf
                            ? 'You'
                            : getDisplayName(authorPeer, group.authorName).split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* WhatsApp Chat Folder Filters */}
                <div className="flex flex-wrap items-center gap-1 pb-0.5">
                  {(
                    [
                      ['all', 'All'],
                      ['unread', 'Unread'],
                      ['favorites', 'Favorites'],
                      ['groups', 'Groups'],
                      ['pinned', 'Pinned'],
                      ['archived', 'Archived'],
                    ] as [ChatFolder, string][]
                  ).map(([fId, fLabel]) => (
                    <button
                      key={fId}
                      type="button"
                      onClick={() => setChatFolder(fId)}
                      style={
                        chatFolder === fId && !darkMode
                          ? { backgroundColor: activeAccent.softBg, color: activeAccent.softText }
                          : undefined
                      }
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        chatFolder === fId
                          ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#005c4b] dark:text-[#d9fdd3]'
                          : 'bg-[#f0f2f5] text-slate-600 hover:bg-slate-200 dark:bg-[#202c33] dark:text-slate-300'
                      }`}
                    >
                      {fLabel}
                    </button>
                  ))}
                </div>

                {/* Compact Label Filter Strip (visible when any chat has labels or a label filter is active) */}
                {(hasAnyLabeledChats || labelFilter !== 'all') && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5 pb-0.5">
                    <Tag className="h-3 w-3 shrink-0 text-slate-400" />
                    <button
                      type="button"
                      onClick={() => setLabelFilter('all')}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                        labelFilter === 'all'
                          ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                          : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#202c33]'
                      }`}
                    >
                      All Labels
                    </button>
                    {CHAT_LABEL_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setLabelFilter((prev) => (prev === preset.id ? 'all' : preset.id))
                        }
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                          labelFilter === preset.id
                            ? preset.badgeClass
                            : 'border-transparent text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#202c33]'
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${preset.dotClass}`} />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sidebar Body */}
          <div className="flex-1 overflow-y-auto">
            {sidebarTab === 'updates' ? (
              <WhatsAppUpdatesView
                currentProfile={profile}
                statuses={statuses}
                peers={peerProfiles}
                onCreateStatus={() => setStatusModal({ open: true, mode: 'create', story: null })}
                onViewStory={(st) => setStatusModal({ open: true, mode: 'view', story: st })}
                onOpenProfile={(uid) => setInspectedPeerUid(uid)}
              />
            ) : sidebarTab === 'calls' ? (
              <WhatsAppCallsView
                currentUid={profile.uid}
                calls={calls}
                peers={peerProfiles}
                onOpenProfile={(uid) => setInspectedPeerUid(uid)}
                onStartCallWithPeer={(peer, mode) => handleStartCallWithPeer(peer, mode)}
              />
            ) : sidebarTab === 'starred' ? (
              starredEntries.length === 0 ? (
                <div className="p-8 text-center">
                  <Star className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                    No starred messages
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Star important messages in any chat to bookmark them here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {starredEntries.map(({ convId, title, senderLabel, msg }) => (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => {
                        setSelectedConvId(convId);
                        setTimeout(() => scrollToMessage(msg.id), 150);
                      }}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#202c33]"
                    >
                      <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {title} · {senderLabel}
                          </p>
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {formatMessageTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                          {msg.fileName || stripFormattingPreview(msg.text)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )
            ) : sidebarTab === 'storage' ? (
              <StoragePanel
                isDemoMode={isDemoMode}
                hasActiveChat={Boolean(selectedConv && selectedConv.status === 'active')}
                onAttachFromStorage={sendStoredFileMessage}
              />
            ) : sidebarTab === 'friends' ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {friendRequests
                  .filter((r) => r.status === 'pending')
                  .map((r) => {
                    const otherUid = r.participantIds.find((p) => p !== profile.uid) || '';
                    const peer = peerProfiles[otherUid];
                    const incoming = r.toUid === profile.uid;
                    return (
                      <div key={r.id} className="p-4">
                        <button
                          type="button"
                          onClick={() => setInspectedPeerUid(otherUid)}
                          className="flex w-full items-center gap-3 text-left"
                        >
                          <Avatar src={peer?.avatarUrl} name={peer?.nickname || 'User'} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold">
                              {getDisplayName(peer, otherUid)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {incoming ? 'Incoming friend request' : 'Friend request sent'} · Tap for profile
                            </p>
                          </div>
                        </button>
                        <div className="mt-2.5 flex items-center gap-2">
                          {incoming ? (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await respondFriendRequestApi(r.id, 'accepted');
                                  const d = await fetchRelayBootstrap();
                                  setFriendRequests(d.friendRequests);
                                  setFriendships(d.friendships);
                                }}
                                className="h-8 flex-1 rounded-lg bg-[#008069] text-xs font-medium text-white"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await respondFriendRequestApi(r.id, 'rejected');
                                  setFriendRequests((prev) => prev.filter((x) => x.id !== r.id));
                                }}
                                className="h-8 flex-1 rounded-lg border border-slate-200 text-xs font-medium"
                              >
                                Reject
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                await respondFriendRequestApi(r.id, 'cancelled');
                                setFriendRequests((prev) => prev.filter((x) => x.id !== r.id));
                              }}
                              className="h-8 w-full rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
                            >
                              Cancel Request
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                {Array.from(friendUids).length === 0 ? (
                  <div className="p-8 text-center">
                    <Users className="mx-auto h-7 w-7 text-slate-400" />
                    <p className="mt-3 text-sm font-medium">No friends added yet</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Search by 10-digit code or scan a QR code to add contacts.
                    </p>
                  </div>
                ) : (
                  Array.from(friendUids).map((fUid) => {
                    const friend = peerProfiles[fUid];
                    if (!friend) return null;
                    return (
                      <div key={fUid} className="flex items-center justify-between gap-2 px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setInspectedPeerUid(friend.uid)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <Avatar src={friend.avatarUrl} name={friend.nickname} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">
                              {getDisplayName(friend, 'Contact')}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-500 tabular-nums">
                              {friend.username ? `@${friend.username} · ` : ''}
                              {formatCodeSpaced(friend.uniqueCode)}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleStartChatFromCode({
                              code: friend.uniqueCode,
                              uid: friend.uid,
                              nickname: friend.nickname,
                              username: friend.username,
                              avatarUrl: friend.avatarUrl,
                              privacy: friend.privacy,
                            })
                          }
                          className="rounded-lg bg-[#008069] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#006d59]"
                        >
                          Message
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {sidebarTab === 'chats' && sidebarFilter.trim().length > 0 && (
                  <div className="bg-slate-50/70 dark:bg-[#0b141a]/60">
                    <div className="flex items-center justify-between px-4 py-2 text-[11px] font-semibold tracking-wide text-[#008069] uppercase dark:text-[#25d366]">
                      <span>
                        {sidebarQueryClassified.mode === 'partial_code'
                          ? `10-Digit ID (${sidebarQueryClassified.digits.length}/10)`
                          : sidebarQueryClassified.mode === 'full_code'
                            ? '10-Digit ID Match'
                            : 'People Suggestions'}
                      </span>
                      {sidebarSearching && <span className="text-[10px] font-normal text-slate-400">Searching...</span>}
                    </div>
                    {sidebarQueryClassified.mode === 'partial_code' ? (
                      <p className="px-4 pb-3 text-xs text-slate-500 dark:text-slate-400">
                        Enter all 10 digits ({sidebarQueryClassified.digits.length}/10) to view profile directly — or type @username / name for live suggestions.
                      </p>
                    ) : !sidebarSearching && sidebarSuggestions.length === 0 ? (
                      <p className="px-4 pb-3 text-xs text-slate-500 dark:text-slate-400">
                        No matching users in directory for &ldquo;{sidebarFilter.trim()}&rdquo;.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {sidebarSuggestions.map((entry) => (
                          <div
                            key={entry.uid}
                            className="flex items-center justify-between gap-2.5 px-4 py-2.5 hover:bg-white dark:hover:bg-[#202c33]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setPeerProfiles((prev) => ({
                                  ...prev,
                                  [entry.uid]: {
                                    uid: entry.uid,
                                    nickname: entry.nickname,
                                    username: entry.username,
                                    avatarUrl: entry.avatarUrl,
                                    uniqueCode: entry.code,
                                    privacy: entry.privacy,
                                    bio: entry.bio || '',
                                    ...(entry.businessProfile
                                      ? { businessProfile: entry.businessProfile }
                                      : {}),
                                  },
                                }));
                                setInspectedPeerUid(entry.uid);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <Avatar src={entry.avatarUrl} name={entry.nickname} size="sm" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {entry.nickname}
                                  </p>
                                  {entry.businessProfile?.enabled && (
                                    <span
                                      title="Business Account"
                                      className="inline-flex items-center gap-0.5 rounded bg-teal-50 px-1 py-0.5 text-[9px] font-semibold text-[#008069] dark:bg-[#005c4b] dark:text-[#d9fdd3]"
                                    >
                                      {entry.businessProfile.verified && (
                                        <BadgeCheck className="h-2.5 w-2.5" />
                                      )}
                                      Biz
                                    </span>
                                  )}
                                  {entry.privacy === 'public' ? (
                                    <Globe className="h-3 w-3 shrink-0 text-[#008069] dark:text-[#25d366]" />
                                  ) : (
                                    <Lock className="h-3 w-3 shrink-0 text-amber-500" />
                                  )}
                                </div>
                                <p className="truncate font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                  {entry.username ? `@${entry.username} · ` : ''}
                                  {formatCodeSpaced(entry.code)}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await handleStartChatFromCode(entry);
                                setSidebarFilter('');
                              }}
                              className="shrink-0 rounded-lg bg-[#008069] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#006d59]"
                            >
                              {entry.privacy === 'public' ? 'Message' : 'Request'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(sidebarTab === 'chats' ? sortedChats : pendingChatRequests).length === 0 ? (
                  sidebarTab === 'chats' && sidebarFilter.trim().length > 0 ? null : (
                    <div className="p-8 text-center">
                      <MessageSquare className="mx-auto h-7 w-7 text-slate-400" />
                      <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                        {sidebarTab === 'chats' ? 'No chats in this folder' : 'No pending requests'}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {sidebarTab === 'chats'
                          ? 'Search a 10-digit code or create a group to start messaging.'
                          : 'Private chat requests sent or received appear here.'}
                      </p>
                    </div>
                  )
                ) : (
                  (sidebarTab === 'chats' ? sortedChats : pendingChatRequests).map((conv) => {
                    const otherUid = conv.participantIds.find((id) => id !== profile.uid) || '';
                    const peer = peerProfiles[otherUid];
                    const isSelected = conv.conversationId === selectedConvId;
                    const isIncoming =
                      conv.status === 'pending' && conv.recipientId === profile.uid;
                    const unread = conv.unreadCounts?.[profile.uid] || 0;
                    const isPinned = conv.pinnedBy?.includes(profile.uid);
                    const isMuted = conv.mutedBy?.includes(profile.uid);
                    const isArch = conv.archivedBy?.includes(profile.uid);
                    const isOnline = !conv.isGroup && Boolean(presenceMap[otherUid]?.online);
                    const typingCount = (typingUsersByConv[conv.conversationId] || []).filter(
                      (u) => u !== profile.uid,
                    ).length;

                    // Real Display Name first in DM rows (never hidden behind username/code)
                    const title = conv.isGroup
                      ? conv.groupName || 'Group Chat'
                      : getDisplayName(peer, 'Binary Messenger User');

                    const profileSubtitle = conv.isGroup
                      ? `${conv.participantIds.length} members`
                      : peer?.username
                        ? `@${peer.username} · ${formatCodeSpaced(peer.uniqueCode)}`
                        : peer?.uniqueCode
                          ? `${formatCodeSpaced(peer.uniqueCode)} · ${peer.privacy}`
                          : '';

                    return (
                      <div
                        key={conv.conversationId}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-[#f0f2f5] dark:bg-[#2a3942]'
                            : 'hover:bg-slate-50 dark:hover:bg-[#202c33]'
                        }`}
                      >
                        <div className="flex items-center gap-3 px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (!conv.isGroup && otherUid) {
                                setInspectedPeerUid(otherUid);
                              } else {
                                setSelectedConvId(conv.conversationId);
                              }
                            }}
                            aria-label={`Inspect profile for ${title}`}
                            className="relative shrink-0 rounded-full hover:ring-2 hover:ring-[#008069]"
                          >
                            <Avatar
                              src={conv.isGroup ? conv.groupAvatar : peer?.avatarUrl}
                              name={peer?.nickname || title}
                              size="md"
                            />
                            {isOnline && (
                              <span
                                aria-label="Online"
                                className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white bg-[#25d366] dark:border-[#111b21]"
                              />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedConvId(conv.conversationId)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {title}
                                </p>
                                {!conv.isGroup && peer?.businessProfile?.enabled && (
                                  <span
                                    title={
                                      peer.businessProfile.verified
                                        ? 'Verified Business'
                                        : 'Business Account'
                                    }
                                    className="inline-flex shrink-0 items-center text-[#008069] dark:text-[#25d366]"
                                  >
                                    {peer.businessProfile.verified ? (
                                      <BadgeCheck className="h-3.5 w-3.5" />
                                    ) : (
                                      <Briefcase className="h-3 w-3" />
                                    )}
                                  </span>
                                )}
                                {isPinned && <Pin className="h-3 w-3 shrink-0 text-[#008069] dark:text-[#00a884]" />}
                                {isMuted && <BellOff className="h-3 w-3 shrink-0 text-slate-400" />}
                                {isArch && <Archive className="h-3 w-3 shrink-0 text-slate-400" />}
                              </div>
                              <span
                                className={`shrink-0 font-mono text-[11px] tabular-nums ${
                                  unread > 0
                                    ? 'font-semibold text-[#008069] dark:text-[#25d366]'
                                    : 'text-slate-400'
                                }`}
                              >
                                {formatMessageTime(conv.lastMessageAt)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {typingCount > 0 ? (
                                  <span className="font-medium text-[#008069] dark:text-[#25d366]">
                                    Typing...
                                  </span>
                                ) : conv.lastMessageSenderId === profile.uid && conv.lastMessageText ? (
                                  <span className="inline-flex items-center gap-1">
                                    {conv.lastMessageReadBy && conv.lastMessageReadBy.length === 0 ? (
                                      <Clock
                                        aria-label="Sending"
                                        className="inline h-3 w-3 shrink-0 text-slate-400"
                                      />
                                    ) : getLastMessageTickStatus(
                                        conv.lastMessageReadBy,
                                        conv.lastMessageSenderId,
                                        profile.uid,
                                      ) === 'read' ? (
                                      <CheckCheck
                                        aria-label="Seen"
                                        className="inline h-3.5 w-3.5 shrink-0 text-[#53bdeb]"
                                      />
                                    ) : (
                                      <Check
                                        aria-label="Sent"
                                        className="inline h-3.5 w-3.5 shrink-0 text-slate-400"
                                      />
                                    )}
                                    {stripFormattingPreview(conv.lastMessageText)}
                                  </span>
                                ) : (
                                  stripFormattingPreview(conv.lastMessageText) || profileSubtitle
                                )}
                              </p>
                              {unread > 0 && (
                                <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#25d366] px-1.5 text-[10px] font-bold text-[#0b141a] tabular-nums">
                                  {unread}
                                </span>
                              )}
                            </div>
                            {(conv.labelsByUser?.[profile.uid]?.length || 0) > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {(conv.labelsByUser?.[profile.uid] || []).slice(0, 3).map((lId) => {
                                  const preset = getChatLabelPreset(lId);
                                  return (
                                    <span
                                      key={lId}
                                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.2 text-[9px] font-semibold ${preset.badgeClass}`}
                                    >
                                      <span className={`h-1.5 w-1.5 rounded-full ${preset.dotClass}`} />
                                      {preset.label}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </button>
                        </div>

                        {isIncoming && (
                          <div className="flex items-center gap-2 px-4 pb-3">
                            <button
                              type="button"
                              onClick={() => handleRequestDecision(conv.conversationId, 'active')}
                              className="h-8 flex-1 rounded-lg bg-[#008069] text-xs font-medium text-white hover:bg-[#006d59]"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDecision(conv.conversationId, 'declined')}
                              className="h-8 flex-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-300"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Mobile Bottom Navigation (Hidden inside active chat) */}
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-5 border-t border-slate-200 bg-[#f0f2f5] md:hidden dark:border-slate-800 dark:bg-[#202c33]"
          >
            {(
              [
                ['chats', 'Chats', MessageSquare, totalUnreadChats],
                ['updates', 'Updates', CircleDot, unviewedStoryCount],
                ['calls', 'Calls', Phone, 0],
                ['requests', 'Req', Lock, pendingChatRequests.length],
                ['friends', 'Contacts', Users, 0],
              ] as const
            ).map(([tId, label, Icon, badge]) => (
              <button
                key={tId}
                type="button"
                onClick={() => setSidebarTab(tId)}
                className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  sidebarTab === tId
                    ? 'text-[#008069] dark:text-[#00a884]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <div className="relative">
                  <Icon className="h-4 w-4" />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#25d366] px-1 text-[9px] font-bold text-[#0b141a] tabular-nums">
                      {badge}
                    </span>
                  )}
                </div>
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Conversation Stage */}
        <main
          className={`relative flex min-w-0 flex-1 flex-col ${wallpaperClass} ${
            selectedConvId ? 'flex' : 'hidden md:flex'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            if (selectedConv?.status === 'active') setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files?.length && selectedConv?.status === 'active') {
              stageSelectedFiles(e.dataTransfer.files);
            }
          }}
        >
          {!selectedConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full shadow-md ring-4 ring-[#008069]/15 dark:ring-[#00a884]/20">
                <img
                  src="/pwa-192x192.png"
                  alt="Binary Messenger app icon"
                  className="h-full w-full scale-[1.06] rounded-full object-cover"
                />
              </div>
              <h2 className="mt-4 font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
                Binary Messenger
              </h2>
              <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
                Your 10-digit code is{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {formatCodeSpaced(profile.uniqueCode)}
                </span>{' '}
                ({profile.privacy}). Click any contact avatar to view their full profile, share media, or post 24h status updates.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setFindModalOpen(true)}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#008069] px-5 text-sm font-medium text-white hover:bg-[#006d59]"
                >
                  <Search className="h-4 w-4" />
                  Search 10-Digit Code
                </button>
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(true)}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-200"
                >
                  <Users className="h-4 w-4" />
                  Create Group
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Conversation Top Bar (Profile-First Clickable Header) */}
              <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#f0f2f5] px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3 dark:border-slate-800 dark:bg-[#202c33]">
                <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedConvId(null)}
                    aria-label="Back to conversations"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-black/5 md:hidden dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedConv.isGroup && selectedPeerUid) {
                        setInspectedPeerUid(selectedPeerUid);
                      } else {
                        setInfoPanelOpen(true);
                      }
                    }}
                    aria-label="View contact or group profile"
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:opacity-90"
                  >
                    <div className="relative shrink-0">
                      <Avatar
                        src={selectedConv.isGroup ? selectedConv.groupAvatar : selectedPeer?.avatarUrl}
                        name={
                          selectedConv.isGroup
                            ? selectedConv.groupName || 'Group'
                            : selectedPeer?.nickname || 'Binary Messenger User'
                        }
                        size="md"
                      />
                      {!selectedConv.isGroup && selectedPresence?.online && (
                        <span className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-[#f0f2f5] bg-[#25d366] dark:border-[#202c33]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {selectedConv.isGroup
                            ? selectedConv.groupName
                            : getDisplayName(selectedPeer, 'Binary Messenger User')}
                        </h2>
                        {!selectedConv.isGroup && selectedPeer?.businessProfile?.enabled && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#d9fdd3] px-1.5 py-0.5 text-[10px] font-semibold text-[#008069] dark:bg-[#005c4b] dark:text-[#d9fdd3]">
                            {selectedPeer.businessProfile.verified && (
                              <BadgeCheck className="h-3 w-3" />
                            )}
                            {selectedPeer.businessProfile.verified ? 'Verified Business' : 'Business'}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {typingPeers.length > 0 ? (
                          <span className="font-medium text-[#008069] dark:text-[#25d366]">
                            {selectedConv.isGroup
                              ? `${getSenderProfileBadge(typingPeers[0])} is typing...`
                              : 'Typing...'}
                          </span>
                        ) : selectedConv.isGroup ? (
                          `${selectedConv.participantIds.length} members · Tap for info`
                        ) : selectedPresence?.online ? (
                          <span className="text-[#008069] dark:text-[#25d366]">
                            Online
                            {selectedPeer?.username ? ` · @${selectedPeer.username}` : ''}
                            {selectedPeer?.uniqueCode ? ` · ${formatCodeSpaced(selectedPeer.uniqueCode)}` : ''}
                          </span>
                        ) : (
                          `${formatLastSeen(selectedPresence?.lastSeen)}${selectedPeer?.username ? ` · @${selectedPeer.username}` : ''}${selectedPeer?.uniqueCode ? ` · ${formatCodeSpaced(selectedPeer.uniqueCode)}` : ''}`
                        )}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
                  {selectedConv.status === 'active' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setInChatSearchOpen((prev) => !prev)}
                        aria-label="Search messages in chat"
                        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors sm:h-9 sm:w-9 ${
                          inChatSearchOpen
                            ? 'bg-[#008069] text-white'
                            : 'text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10'
                        }`}
                      >
                        <Search className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAiAction('summarize')}
                        disabled={aiBusy || messages.length === 0}
                        title="Summarize chat with AI"
                        aria-label="Summarize chat with AI"
                        className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full text-[#008069] hover:bg-black/5 disabled:opacity-40 dark:text-[#00a884] dark:hover:bg-white/10"
                      >
                        <Sparkles className="h-4 w-4" />
                      </button>
                      {!selectedConv.isGroup && (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(callStarting)}
                            onClick={() => handleStartCall('audio')}
                            aria-label="Start audio call"
                            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full text-[#008069] hover:bg-black/5 disabled:opacity-50 sm:h-9 sm:w-auto sm:px-3 dark:text-[#00a884] dark:hover:bg-white/10"
                          >
                            <Phone className="h-4 w-4" />
                            <span className="hidden lg:inline text-xs font-semibold">
                              {callStarting === 'audio' ? 'Calling...' : 'Audio'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(callStarting)}
                            onClick={() => handleStartCall('video')}
                            aria-label="Start video call"
                            className="inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full bg-[#008069] text-xs font-semibold text-white hover:bg-[#006d59] disabled:opacity-50 sm:h-9 sm:w-auto sm:px-3"
                          >
                            <Video className="h-4 w-4" />
                            <span className="hidden lg:inline">
                              {callStarting === 'video' ? 'Calling...' : 'Video'}
                            </span>
                          </button>
                        </>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setInfoPanelOpen((prev) => !prev)}
                    aria-label="Toggle chat info panel"
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors sm:h-9 sm:w-9 ${
                      infoPanelOpen
                        ? 'bg-[#008069]/15 text-[#008069] dark:text-[#00a884]'
                        : 'text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10'
                    }`}
                  >
                    <Info className="h-4 w-4" />
                  </button>
                </div>
              </header>

              {/* Enhanced In-Chat Search & Message Filter Bar */}
              {inChatSearchOpen && (
                <div className="space-y-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6 dark:border-slate-800 dark:bg-[#111b21]">
                  <div className="flex items-center gap-2">
                    <Search className="h-3.5 w-3.5 text-[#008069] dark:text-[#00a884]" />
                    <input
                      type="text"
                      autoFocus
                      value={inChatQuery}
                      onChange={(e) => {
                        setInChatQuery(e.target.value);
                        setInChatMatchIndex(0);
                      }}
                      placeholder="Search text or file names in this chat..."
                      aria-label="Search inside conversation"
                      className="h-8 flex-1 bg-transparent text-xs outline-none"
                    />
                    {inChatQuery.trim() && (
                      <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500 tabular-nums">
                        <span>
                          {inChatMatchIds.length > 0
                            ? `${inChatMatchIndex + 1} / ${inChatMatchIds.length}`
                            : '0 / 0'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJumpInChatMatch('prev')}
                          disabled={inChatMatchIds.length === 0}
                          aria-label="Previous search match"
                          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleJumpInChatMatch('next')}
                          disabled={inChatMatchIds.length === 0}
                          aria-label="Next search match"
                          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setInChatQuery('');
                        setInChatFilter('all');
                        setInChatSearchOpen(false);
                      }}
                      aria-label="Close in-chat search"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['all', 'All'],
                        ['media', 'Media & Files'],
                        ['links', 'Links'],
                        ['starred', 'Starred'],
                      ] as const
                    ).map(([fKey, fLabel]) => (
                      <button
                        key={fKey}
                        type="button"
                        onClick={() => setInChatFilter(fKey)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          inChatFilter === fKey
                            ? 'bg-[#008069] text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-[#202c33] dark:text-slate-300'
                        }`}
                      >
                        {fLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Pinned Message Banner (Click to Scroll to Pinned Msg) */}
              {selectedConv.pinnedMessageId && selectedConv.pinnedMessageText && (
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-amber-50/90 px-4 py-2 text-xs text-slate-800 sm:px-6 dark:border-slate-800 dark:bg-[#182229] dark:text-amber-200">
                  <button
                    type="button"
                    onClick={() => scrollToMessage(selectedConv.pinnedMessageId!)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-80"
                  >
                    <Pin className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span className="truncate font-medium">{selectedConv.pinnedMessageText}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      isDemoMode
                        ? setConversations((prev) =>
                            prev.map((c) =>
                              c.conversationId === selectedConv.conversationId
                                ? { ...c, pinnedMessageId: undefined, pinnedMessageText: undefined }
                                : c,
                            ),
                          )
                        : updateConversationMeta(selectedConv.conversationId, {
                            pinnedMessageId: null,
                          })
                    }
                    className="text-[11px] font-semibold hover:underline"
                  >
                    Unpin
                  </button>
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-6 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <span>{actionError}</span>
                  <button type="button" onClick={() => setActionError(null)}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* AI Result Banner */}
              {aiBanner && (
                <div className="border-b border-emerald-200 bg-emerald-50/95 px-6 py-3 text-xs text-slate-800 dark:border-emerald-900/50 dark:bg-[#182229] dark:text-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#008069] dark:text-[#00a884]">
                      <Sparkles className="h-3.5 w-3.5" />
                      {aiBanner.title}
                    </span>
                    <button type="button" onClick={() => setAiBanner(null)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed">{aiBanner.content}</p>
                  {aiBanner.suggestions && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {aiBanner.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setDraft(s);
                            setAiBanner(null);
                          }}
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-[#008069] hover:bg-emerald-100 dark:border-emerald-800 dark:bg-[#202c33] dark:text-[#00a884]"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Pending Private Request Gate with Full Sender Profile Card */}
              {selectedConv.status === 'pending' ? (
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                  <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-md dark:border-slate-800 dark:bg-[#111b21]">
                    <button
                      type="button"
                      onClick={() => selectedPeerUid && setInspectedPeerUid(selectedPeerUid)}
                      className="mx-auto block rounded-full hover:ring-4 hover:ring-[#008069]/30"
                    >
                      <Avatar
                        src={selectedPeer?.avatarUrl}
                        name={selectedPeer?.nickname || 'Binary Messenger User'}
                        size="xl"
                      />
                    </button>
                    <h3 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      {getDisplayName(selectedPeer, 'Binary Messenger User')}
                    </h3>
                    {selectedPeer?.uniqueCode && (
                      <p className="mt-0.5 font-mono text-xs text-[#008069] tabular-nums dark:text-[#00a884]">
                        ID: {formatCodeSpaced(selectedPeer.uniqueCode)} · {selectedPeer.privacy}
                      </p>
                    )}
                    {selectedPeer?.bio && (
                      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#202c33] dark:text-slate-300">
                        {selectedPeer.bio}
                      </p>
                    )}
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      {selectedConv.recipientId === profile.uid
                        ? 'Private chat request received. Inspect their profile before accepting.'
                        : 'Waiting for recipient to accept your private chat request.'}
                    </p>
                    {selectedPeerUid && (
                      <button
                        type="button"
                        onClick={() => setInspectedPeerUid(selectedPeerUid)}
                        className="mt-3 text-xs font-semibold text-[#008069] underline dark:text-[#00a884]"
                      >
                        View Full Profile Card
                      </button>
                    )}
                    {selectedConv.recipientId === profile.uid && (
                      <div className="mt-5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleRequestDecision(selectedConv.conversationId, 'declined')}
                          className="h-10 flex-1 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-200"
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRequestDecision(selectedConv.conversationId, 'active')}
                          className="h-10 flex-1 rounded-xl bg-[#008069] text-sm font-semibold text-white hover:bg-[#006d59]"
                        >
                          Accept
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Message Timeline */}
                  <div
                    ref={timelineRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                      setShowScrollBottom(distFromBottom > 180);
                    }}
                    className="relative flex-1 overflow-y-auto px-3 py-4 sm:px-6"
                  >
                    {hasMoreByConv[selectedConv.conversationId] && (
                      <div className="mb-4 text-center">
                        <button
                          type="button"
                          onClick={async () => {
                            const oldest = messages[0];
                            if (!oldest) return;
                            const res = await fetchConversationMessages(
                              selectedConv.conversationId,
                              { limit: 30, beforeId: oldest.id },
                            );
                            setMessagesByConv((prev) => ({
                              ...prev,
                              [selectedConv.conversationId]: [
                                ...res.messages,
                                ...(prev[selectedConv.conversationId] || []),
                              ],
                            }));
                            setHasMoreByConv((prev) => ({
                              ...prev,
                              [selectedConv.conversationId]: res.hasMore,
                            }));
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-300"
                        >
                          Load earlier messages
                        </button>
                      </div>
                    )}

                    {loadingMessages && messages.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-xs text-slate-500">
                        Loading messages...
                      </div>
                    ) : filteredMessages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center text-center">
                        <p className="rounded-xl bg-white/90 px-4 py-2 text-sm font-medium text-slate-700 shadow-sm dark:bg-[#202c33] dark:text-slate-200">
                          {inChatQuery || inChatFilter !== 'all'
                            ? 'No matching messages in this filter'
                            : 'Conversation ready — say hello'}
                        </p>
                      </div>
                    ) : (
                      <div className="mx-auto max-w-3xl space-y-3">
                        {filteredMessages.map((msg, idx) => {
                          const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
                          const currDateIso = msg.createdAt || new Date().toISOString();
                          const prevDateIso = prevMsg?.createdAt || null;
                          const currDateKey = new Date(currDateIso).toDateString();
                          const prevDateKey = prevDateIso
                            ? new Date(prevDateIso).toDateString()
                            : null;
                          const showDateSeparator = currDateKey !== prevDateKey;
                          const dateSeparatorEl = showDateSeparator ? (
                            <div className="my-2 flex justify-center">
                              <span className="rounded-lg bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-xs dark:bg-[#182229] dark:text-slate-300">
                                {formatMessageDateLabel(currDateIso)}
                              </span>
                            </div>
                          ) : null;

                          if (msg.type === 'system') {
                            return (
                              <React.Fragment key={msg.id}>
                                {dateSeparatorEl}
                                <div className="text-center">
                                  <span className="inline-block rounded-lg bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm dark:bg-[#182229] dark:text-slate-300">
                                    {msg.text}
                                  </span>
                                </div>
                              </React.Fragment>
                            );
                          }

                          const isOwn = msg.senderId === profile.uid;
                          const senderPeer = peerProfiles[msg.senderId];
                          const isStarred = Boolean(msg.starredBy?.includes(profile.uid));
                          const tickStatus = getDetailedMessageTickStatus(msg, profile.uid);
                          const isRead = tickStatus === 'read';
                          const isSearchHighlight =
                            highlightedMsgId === msg.id || activeSearchMatchId === msg.id;
                          const menuOpen = openMsgMenuId === msg.id;

                          return (
                            <React.Fragment key={msg.id}>
                              {dateSeparatorEl}
                              <div
                                ref={(el) => {
                                  messageRowRefs.current[msg.id] = el;
                                }}
                                className={`group flex items-end gap-2 ${
                                  isOwn ? 'justify-end' : 'justify-start'
                                }`}
                              >
                              {/* Clickable Sender Avatar on Incoming Messages */}
                              {!isOwn && (
                                <button
                                  type="button"
                                  onClick={() => setInspectedPeerUid(msg.senderId)}
                                  aria-label={`Inspect profile of ${getDisplayName(senderPeer, 'Sender')}`}
                                  title="Tap to view sender profile"
                                  className="mb-1 shrink-0 rounded-full hover:ring-2 hover:ring-[#008069]"
                                >
                                  <Avatar
                                    src={senderPeer?.avatarUrl}
                                    name={getDisplayName(senderPeer, 'Profile')}
                                    size="sm"
                                  />
                                </button>
                              )}

                              <div
                                className={`relative min-w-[88px] max-w-[84%] rounded-2xl px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.08)] sm:max-w-[74%] ${msgFontClass} ${
                                  isOwn
                                    ? 'rounded-br-sm bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]'
                                    : 'rounded-bl-sm bg-white text-[#111b21] dark:bg-[#202c33] dark:text-[#e9edef]'
                                } ${isSearchHighlight ? 'wa-message-highlight ring-2 ring-[#00a884]' : ''}`}
                              >
                                {/* Group Chat Sender Name (1:1 DMs stay clean without repeated @username/code) */}
                                {selectedConv.isGroup && !isOwn && (
                                  <div className="mb-1 pr-6">
                                    <button
                                      type="button"
                                      onClick={() => setInspectedPeerUid(msg.senderId)}
                                      className="truncate text-[11px] font-semibold text-[#008069] hover:underline dark:text-[#25d366]"
                                    >
                                      {getDisplayName(senderPeer, 'Member')}
                                    </button>
                                  </div>
                                )}

                                {!msg.deletedForEveryone && msg.localStatus !== 'sending' && (
                                  <button
                                    type="button"
                                    onClick={() => setOpenMsgMenuId(menuOpen ? null : msg.id)}
                                    aria-label="Message actions"
                                    className={`absolute top-1.5 right-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full transition-opacity ${
                                      msg.type === 'file'
                                        ? 'bg-black/45 text-white opacity-85 hover:bg-black/65 md:opacity-0 md:group-hover:opacity-100'
                                        : 'text-slate-500 opacity-75 hover:bg-black/10 group-hover:opacity-100 dark:text-slate-300 dark:hover:bg-white/10'
                                    }`}
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {msg.forwardedFrom && (
                                  <p className="mb-1 flex items-center gap-1 text-[11px] italic opacity-75">
                                    <Forward className="h-3 w-3" />
                                    Forwarded
                                  </p>
                                )}

                                {msg.replyToText && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      msg.replyToId && scrollToMessage(msg.replyToId)
                                    }
                                    className={`mb-1.5 block w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                      isOwn
                                        ? 'bg-black/5 hover:bg-black/10 dark:bg-black/25 dark:hover:bg-black/35'
                                        : 'bg-slate-100 hover:bg-slate-200/70 dark:bg-[#182229] dark:hover:bg-[#111b21]'
                                    }`}
                                  >
                                    <p className="font-semibold text-[#008069] dark:text-[#00a884]">
                                      {msg.replyToSenderName || 'Reply'}
                                    </p>
                                    <p className="truncate opacity-80">{msg.replyToText}</p>
                                  </button>
                                )}

                                {msg.deletedForEveryone ? (
                                  <p className="italic opacity-70">This message was deleted</p>
                                ) : (
                                  <>
                                    {msg.type === 'voice' && msg.fileUrl && (
                                      <div className="space-y-1">
                                        <audio src={msg.fileUrl} controls className="h-9 w-56 max-w-full" />
                                        {msg.voiceDurationSec && (
                                          <p className="font-mono text-[11px] opacity-75">
                                            Voice note · {formatDuration(msg.voiceDurationSec)}
                                          </p>
                                        )}
                                      </div>
                                    )}

                                    {msg.type === 'file' &&
                                    msg.attachments &&
                                    msg.attachments.length >= 2 ? (
                                      <ImageAlbumCard
                                        attachments={msg.attachments}
                                        isOwn={isOwn}
                                        onOpenAlbum={() => setAlbumGalleryMsgId(msg.id)}
                                      />
                                    ) : msg.type === 'file' && msg.fileName && msg.fileUrl ? (
                                      <FileAttachmentCard
                                        fileName={msg.fileName}
                                        fileSize={msg.fileSize}
                                        fileMime={msg.fileMime}
                                        fileUrl={msg.fileUrl}
                                        isOwn={isOwn}
                                        caption={msg.text || undefined}
                                        senderName={isOwn ? 'You' : senderPeer?.nickname || 'Binary Messenger User'}
                                        senderAvatar={isOwn ? profile.avatarUrl : senderPeer?.avatarUrl}
                                        timestamp={formatMessageTime(msg.createdAt)}
                                        onOpenViewer={() => setMediaViewerMsgId(msg.id)}
                                      />
                                    ) : null}

                                    {msg.type === 'call_log' && (
                                      <div className="flex items-center gap-2 text-xs font-medium">
                                        <Phone className="h-3.5 w-3.5 text-[#008069] dark:text-[#25d366]" />
                                        <span>{msg.text}</span>
                                      </div>
                                    )}

                                    {msg.text && msg.type !== 'call_log' && (
                                      <div className={`${msg.type === 'file' ? 'mt-2' : ''} ${!msg.deletedForEveryone && msg.type !== 'file' ? 'pr-6' : ''}`}>
                                        <FormattedText text={msg.text} isOwn={isOwn} />
                                      </div>
                                    )}
                                  </>
                                )}

                                {/* Footer Metadata & WhatsApp Checkmarks */}
                                <div
                                  className={`mt-1 flex items-center justify-end gap-1.5 font-mono text-[10px] tabular-nums ${
                                    isOwn
                                      ? 'text-slate-600 dark:text-emerald-100/75'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {isStarred && <Star className="h-3 w-3 fill-amber-400 text-amber-400" />}
                                  {msg.edited && <span>edited</span>}
                                  <span>{formatMessageTime(msg.createdAt)}</span>
                                  {isOwn && (
                                    <span
                                      title={
                                        tickStatus === 'sending'
                                          ? 'Sending...'
                                          : tickStatus === 'failed'
                                            ? 'Failed to send'
                                            : isRead
                                              ? 'Seen'
                                              : 'Sent'
                                      }
                                      aria-label={
                                        tickStatus === 'sending'
                                          ? 'Sending'
                                          : tickStatus === 'failed'
                                            ? 'Failed to send'
                                            : isRead
                                              ? 'Seen'
                                              : 'Sent'
                                      }
                                    >
                                      {tickStatus === 'sending' ? (
                                        <Clock className="h-3 w-3 opacity-60" />
                                      ) : tickStatus === 'failed' ? (
                                        <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                                      ) : isRead ? (
                                        <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
                                      ) : (
                                        <Check className="h-3.5 w-3.5 opacity-75" />
                                      )}
                                    </span>
                                  )}
                                </div>

                                {/* Reactions Row */}
                                {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                                  <div className="mt-1.5 flex flex-wrap gap-1">
                                    {Object.entries(msg.reactions).map(([emoji, uids]) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() =>
                                          isDemoMode
                                            ? setMessagesByConv((prev) => ({
                                                ...prev,
                                                [selectedConv.conversationId]: (
                                                  prev[selectedConv.conversationId] || []
                                                ).map((m) => {
                                                  if (m.id !== msg.id) return m;
                                                  const cur = new Set(m.reactions?.[emoji] || []);
                                                  if (cur.has(profile.uid)) cur.delete(profile.uid);
                                                  else cur.add(profile.uid);
                                                  const nextR = { ...(m.reactions || {}) };
                                                  if (cur.size === 0) delete nextR[emoji];
                                                  else nextR[emoji] = Array.from(cur);
                                                  return { ...m, reactions: nextR };
                                                }),
                                              }))
                                            : mutateRelayMessage(selectedConv.conversationId, msg.id, {
                                                action: 'react',
                                                emoji,
                                              })
                                        }
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                                          uids.includes(profile.uid)
                                            ? 'border-[#008069] bg-emerald-50 dark:bg-[#004a3d]'
                                            : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-[#111b21]'
                                        }`}
                                      >
                                        <span>{emoji}</span>
                                        <span className="text-[10px] tabular-nums">{uids.length}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* WhatsApp Dropdown Action Menu */}
                                {menuOpen && !msg.deletedForEveryone && (
                                  <div className="mt-2 rounded-xl border border-slate-200 bg-white p-2 text-xs text-slate-800 shadow-lg dark:border-slate-700 dark:bg-[#111b21] dark:text-slate-100">
                                    <div className="flex items-center justify-between gap-1 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                                      {REACTION_EMOJIS.map((emoji) => (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => {
                                            if (isDemoMode) {
                                              setMessagesByConv((prev) => ({
                                                ...prev,
                                                [selectedConv.conversationId]: (
                                                  prev[selectedConv.conversationId] || []
                                                ).map((m) => {
                                                  if (m.id !== msg.id) return m;
                                                  const cur = new Set(m.reactions?.[emoji] || []);
                                                  if (cur.has(profile.uid)) cur.delete(profile.uid);
                                                  else cur.add(profile.uid);
                                                  const nextR = { ...(m.reactions || {}) };
                                                  if (cur.size === 0) delete nextR[emoji];
                                                  else nextR[emoji] = Array.from(cur);
                                                  return { ...m, reactions: nextR };
                                                }),
                                              }));
                                            } else {
                                              mutateRelayMessage(selectedConv.conversationId, msg.id, {
                                                action: 'react',
                                                emoji,
                                              });
                                            }
                                            setOpenMsgMenuId(null);
                                          }}
                                          className="rounded-lg p-1 text-base hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                        >
                                          {emoji}
                                        </button>
                                      ))}
                                    </div>
                                    <div className="mt-1.5 flex flex-wrap gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReplyTo(msg);
                                          setEditingMsg(null);
                                          setOpenMsgMenuId(null);
                                          textareaRef.current?.focus();
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                      >
                                        <Reply className="h-3.5 w-3.5" /> Reply
                                      </button>
                                      {msg.text && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard?.writeText(msg.text).catch(() => {});
                                            setOpenMsgMenuId(null);
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                        >
                                          <Copy className="h-3.5 w-3.5" /> Copy
                                        </button>
                                      )}
                                      {isOwn && msg.type === 'text' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingMsg(msg);
                                            setDraft(msg.text);
                                            setReplyTo(null);
                                            setOpenMsgMenuId(null);
                                            textareaRef.current?.focus();
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                        >
                                          <Edit3 className="h-3.5 w-3.5" /> Edit
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isDemoMode) {
                                            setMessagesByConv((prev) => ({
                                              ...prev,
                                              [selectedConv.conversationId]: (
                                                prev[selectedConv.conversationId] || []
                                              ).map((m) =>
                                                m.id === msg.id
                                                  ? {
                                                      ...m,
                                                      starredBy: isStarred
                                                        ? (m.starredBy || []).filter((u) => u !== profile.uid)
                                                        : [...(m.starredBy || []), profile.uid],
                                                    }
                                                  : m,
                                              ),
                                            }));
                                          } else {
                                            mutateRelayMessage(selectedConv.conversationId, msg.id, {
                                              action: 'star',
                                            });
                                          }
                                          setOpenMsgMenuId(null);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                      >
                                        <Star className="h-3.5 w-3.5" /> {isStarred ? 'Unstar' : 'Star'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setForwardingMsg(msg);
                                          setOpenMsgMenuId(null);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                      >
                                        <Forward className="h-3.5 w-3.5" /> Forward
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isDemoMode) {
                                            setConversations((prev) =>
                                              prev.map((c) =>
                                                c.conversationId === selectedConv.conversationId
                                                  ? {
                                                      ...c,
                                                      pinnedMessageId: msg.id,
                                                      pinnedMessageText:
                                                        msg.text || msg.fileName || 'Pinned message',
                                                    }
                                                  : c,
                                              ),
                                            );
                                          } else {
                                            updateConversationMeta(selectedConv.conversationId, {
                                              pinnedMessageId: msg.id,
                                              pinnedMessageText: (
                                                msg.text ||
                                                msg.fileName ||
                                                'Pinned message'
                                              ).slice(0, 300),
                                            });
                                          }
                                          setOpenMsgMenuId(null);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                                      >
                                        <Pin className="h-3.5 w-3.5" /> Pin
                                      </button>
                                      {msg.text && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleAiAction('translate', msg.text);
                                            setOpenMsgMenuId(null);
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[#008069] hover:bg-slate-100 dark:text-[#00a884] dark:hover:bg-[#202c33]"
                                        >
                                          <Sparkles className="h-3.5 w-3.5" /> Translate
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isDemoMode) {
                                            setMessagesByConv((prev) => ({
                                              ...prev,
                                              [selectedConv.conversationId]: (
                                                prev[selectedConv.conversationId] || []
                                              ).map((m) =>
                                                m.id === msg.id
                                                  ? { ...m, deletedForEveryone: isOwn, text: 'Deleted' }
                                                  : m,
                                              ),
                                            }));
                                          } else {
                                            mutateRelayMessage(selectedConv.conversationId, msg.id, {
                                              action: isOwn ? 'deleteForEveryone' : 'deleteForMe',
                                            });
                                          }
                                          setOpenMsgMenuId(null);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-[#202c33]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" /> Delete
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                            </React.Fragment>
                          );
                        })}
                        <div ref={messagesEndRef} />
                      </div>
                    )}

                    {/* Floating Scroll to Bottom Button */}
                    {showScrollBottom && (
                      <button
                        type="button"
                        onClick={() =>
                          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
                        }
                        aria-label="Scroll to latest messages"
                        className="fixed right-6 bottom-24 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-lg hover:bg-slate-50 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-200"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* WhatsApp Composer */}
                  <div className="border-t border-slate-200 bg-[#f0f2f5] px-3 py-2.5 sm:px-5 dark:border-slate-800 dark:bg-[#202c33]">
                    {(replyTo || editingMsg) && (
                      <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#111b21]">
                        <span className="truncate">
                          <strong className="text-[#008069] dark:text-[#00a884]">
                            {editingMsg ? 'Editing message: ' : 'Replying to: '}
                          </strong>
                          {editingMsg
                            ? editingMsg.text
                            : replyTo?.text || replyTo?.fileName || 'Attachment'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(null);
                            setEditingMsg(null);
                            if (editingMsg) setDraft('');
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {uploadProgress !== null && (
                      <div className="mx-auto mb-2 max-w-3xl">
                        <div className="flex justify-between text-[11px] text-[#008069] dark:text-[#00a884]">
                          <span>{batchStatusText || 'Uploading media...'}</span>
                          <span>{uploadProgress}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full bg-[#008069] transition-all"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Staged Multi-File Attachments Tray (Review before clicking Send) */}
                    {pendingAttachments.length > 0 && (
                      <div
                        aria-label="Staged attachments ready to send"
                        className="mx-auto mb-2.5 max-w-3xl rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-700 dark:bg-[#111b21]"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2 px-1">
                          <span className="text-[11px] font-semibold text-[#008069] dark:text-[#25d366]">
                            {pendingAttachments.length}{' '}
                            {pendingAttachments.length === 1 ? 'file' : 'files'} ready to send
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => mediaInputRef.current?.click()}
                              disabled={sending}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-[#008069] hover:bg-emerald-100 disabled:opacity-50 dark:bg-[#005c4b] dark:text-emerald-100"
                            >
                              <Plus className="h-3 w-3" /> Add more
                            </button>
                            <button
                              type="button"
                              onClick={clearPendingAttachments}
                              disabled={sending}
                              className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-[#202c33]"
                            >
                              Clear all
                            </button>
                          </div>
                        </div>
                        <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                          {pendingAttachments.map((att) => (
                            <div
                              key={att.id}
                              className="relative flex w-28 shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-[#202c33]"
                            >
                              <button
                                type="button"
                                onClick={() => removePendingAttachment(att.id)}
                                disabled={sending}
                                aria-label={`Remove ${att.file.name}`}
                                className="absolute top-1 right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/85 disabled:opacity-40"
                              >
                                <X className="h-3 w-3" />
                              </button>
                              {att.category === 'image' && att.previewUrl ? (
                                <img
                                  src={att.previewUrl}
                                  alt={att.file.name}
                                  className="h-20 w-full object-cover"
                                />
                              ) : att.category === 'video' && att.previewUrl ? (
                                <video
                                  src={att.previewUrl}
                                  muted
                                  className="h-20 w-full bg-black object-cover"
                                />
                              ) : (
                                <div className="flex h-20 w-full items-center justify-center bg-slate-100 text-[#008069] dark:bg-[#182229] dark:text-[#25d366]">
                                  <FileText className="h-7 w-7" />
                                </div>
                              )}
                              <div className="px-1.5 py-1">
                                <p className="truncate text-[10px] font-semibold text-slate-800 dark:text-slate-100">
                                  {att.file.name}
                                </p>
                                <p className="font-mono text-[9px] text-slate-500 tabular-nums dark:text-slate-400">
                                  {formatBytes(att.file.size)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {recordedAudio && (
                      <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-[#111b21]">
                        <audio src={recordedAudio.url} controls className="h-8 flex-1" />
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(recordedAudio.url);
                            setRecordedAudio(null);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-200"
                        >
                          Discard
                        </button>
                        <button
                          type="button"
                          onClick={sendVoiceNote}
                          className="rounded-lg bg-[#008069] px-3 py-1 text-xs font-semibold text-white"
                        >
                          Send Voice
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSendText} className="relative mx-auto max-w-3xl">
                      {/* Emoji Popover */}
                      {emojiOpen && (
                        <div className="mb-2 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-700 dark:bg-[#111b21]">
                          {QUICK_EMOJIS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                setDraft((d) => `${d}${em}`);
                                setEmojiOpen(false);
                                textareaRef.current?.focus();
                              }}
                              className="rounded-lg p-1.5 text-lg hover:bg-slate-100 dark:hover:bg-[#202c33]"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Attachment Menu Popover */}
                      {attachMenuOpen && (
                        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-md dark:border-slate-700 dark:bg-[#111b21]">
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              mediaInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 font-semibold text-[#008069] hover:bg-emerald-100 dark:bg-[#005c4b] dark:text-emerald-100"
                          >
                            <ImageIcon className="h-4 w-4" /> Photos &amp; Videos
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              fileInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-[#202c33] dark:text-slate-200"
                          >
                            <FileText className="h-4 w-4" /> Any Document / ZIP / File
                          </button>
                        </div>
                      )}

                      {/* AI Draft Helper Popover */}
                      {aiMenuOpen && (
                        <div className="mb-2 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2 text-xs shadow-sm dark:border-slate-700 dark:bg-[#111b21]">
                          <button
                            type="button"
                            onClick={() => handleAiAction('suggestReplies')}
                            className="rounded-lg bg-emerald-50 px-2.5 py-1 font-medium text-[#008069] hover:bg-emerald-100 dark:bg-[#005c4b] dark:text-emerald-100"
                          >
                            Suggest Replies
                          </button>
                          <button
                            type="button"
                            disabled={!draft.trim()}
                            onClick={() => handleAiAction('improveGrammar')}
                            className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium disabled:opacity-40 dark:bg-[#202c33]"
                          >
                            Fix Grammar
                          </button>
                          <button
                            type="button"
                            disabled={!draft.trim()}
                            onClick={() => handleAiAction('rewriteTone', draft, 'professional')}
                            className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium disabled:opacity-40 dark:bg-[#202c33]"
                          >
                            Professional Tone
                          </button>
                          <button
                            type="button"
                            disabled={!draft.trim()}
                            onClick={() => handleAiAction('rewriteTone', draft, 'friendly')}
                            className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium disabled:opacity-40 dark:bg-[#202c33]"
                          >
                            Friendly Tone
                          </button>
                        </div>
                      )}

                      {/* Collapsible Rich Markdown Formatting Toolbar */}
                      {showFormatting && (
                        <div className="mb-2 flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-[#111b21]">
                          <button
                            type="button"
                            onClick={() => applyFormat('**', '**', 'bold')}
                            aria-label="Bold"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <Bold className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyFormat('*', '*', 'italic')}
                            aria-label="Italic"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <Italic className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyFormat('~~', '~~', 'strike')}
                            aria-label="Strikethrough"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <Strikethrough className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyFormat('`', '`', 'code')}
                            aria-label="Inline code"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <Code className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => applyFormat('```\n', '\n```', 'code block')}
                            aria-label="Code block"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <FileCode2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => insertLinePrefix('> ')}
                            aria-label="Quote"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <Quote className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => insertLinePrefix('- ')}
                            aria-label="Bullet list"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#202c33]"
                          >
                            <List className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Slash Quick Replies Autocomplete Menu */}
                      {quickReplyMatches.length > 0 && (
                        <div
                          role="listbox"
                          aria-label="Quick replies"
                          className="mb-2 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-md dark:border-slate-700 dark:bg-[#111b21]"
                        >
                          <div className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                            <Zap className="h-3 w-3 text-[#008069] dark:text-[#25d366]" />
                            <span>Quick Replies — Click or press Enter to insert</span>
                          </div>
                          {quickReplyMatches.map((qr, idx) => (
                            <button
                              key={qr.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setDraft(qr.message);
                                setQuickReplyActiveIdx(0);
                                textareaRef.current?.focus();
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                idx === quickReplyActiveIdx
                                  ? 'bg-[#d9fdd3]/70 text-slate-900 dark:bg-[#005c4b] dark:text-white'
                                  : 'hover:bg-slate-100 dark:hover:bg-[#202c33]'
                              }`}
                            >
                              <span className="font-mono font-semibold text-[#008069] dark:text-[#25d366]">
                                /{qr.shortcut}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">
                                {qr.message}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-end gap-1.5 sm:gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.length) stageSelectedFiles(e.target.files);
                            e.target.value = '';
                          }}
                        />
                        <input
                          ref={mediaInputRef}
                          type="file"
                          multiple
                          accept="image/*,video/*"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.length) stageSelectedFiles(e.target.files);
                            e.target.value = '';
                          }}
                        />

                        <button
                          type="button"
                          onClick={() => setEmojiOpen((prev) => !prev)}
                          aria-label="Emoji picker"
                          className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          <Smile className="h-5 w-5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setAttachMenuOpen((prev) => !prev)}
                          aria-label="Attach any file"
                          className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          <Paperclip className="h-5 w-5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowFormatting((prev) => !prev)}
                          aria-label="Toggle text formatting"
                          className={`hidden sm:flex h-11 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                            showFormatting
                              ? 'bg-[#008069]/15 text-[#008069] dark:text-[#00a884]'
                              : 'text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10'
                          }`}
                        >
                          <Type className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setAiMenuOpen((prev) => !prev)}
                          aria-label="AI writing assistant"
                          className="hidden sm:flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-[#008069] hover:bg-black/5 dark:text-[#00a884] dark:hover:bg-white/10"
                        >
                          <Sparkles className="h-4 w-4" />
                        </button>

                        <textarea
                          ref={textareaRef}
                          value={draft}
                          onChange={(e) => handleDraftChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (quickReplyMatches.length > 0) {
                              if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                setQuickReplyActiveIdx((i) => (i + 1) % quickReplyMatches.length);
                                return;
                              }
                              if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                setQuickReplyActiveIdx(
                                  (i) => (i - 1 + quickReplyMatches.length) % quickReplyMatches.length,
                                );
                                return;
                              }
                              if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                                e.preventDefault();
                                const chosen =
                                  quickReplyMatches[quickReplyActiveIdx] || quickReplyMatches[0];
                                if (chosen) {
                                  setDraft(chosen.message);
                                  setQuickReplyActiveIdx(0);
                                }
                                return;
                              }
                            }
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSendText();
                            }
                          }}
                          rows={1}
                          placeholder="Type a message..."
                          className="max-h-36 min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm leading-5 text-slate-900 outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#2a3942] dark:text-slate-100"
                        />

                        {draft.trim() || pendingAttachments.length > 0 ? (
                          <button
                            type="submit"
                            disabled={sending}
                            aria-label="Send message"
                            style={{ backgroundColor: activeAccent.main }}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-sm hover:opacity-90 disabled:opacity-50"
                          >
                            <Send className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={recording ? stopVoiceRecording : startVoiceRecording}
                            aria-label={recording ? 'Stop voice recording' : 'Record voice message'}
                            className={`flex h-11 shrink-0 items-center justify-center gap-1 rounded-full transition-colors ${
                              recording
                                ? 'bg-rose-600 px-3 text-white'
                                : 'w-11 bg-[#008069] text-white hover:bg-[#006d59] dark:bg-[#00a884] dark:text-[#0b141a]'
                            }`}
                          >
                            {recording ? (
                              <>
                                <Square className="h-3.5 w-3.5 fill-white" />
                                <span className="font-mono text-xs">{formatDuration(recordSec)}</span>
                              </>
                            ) : (
                              <Mic className="h-5 w-5" />
                            )}
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </>
              )}
            </>
          )}

          {dragActive && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-teal-900/20 backdrop-blur-[1px]">
              <div className="rounded-2xl border-2 border-dashed border-teal-600 bg-white px-8 py-6 text-center shadow-lg dark:bg-slate-900">
                <p className="text-sm font-semibold">Drop file to send in this chat</p>
              </div>
            </div>
          )}
        </main>

        {/* Right Info Drawer */}
        {selectedConv && infoPanelOpen && (
          <ChatInfoPanel
            open={infoPanelOpen}
            conversation={selectedConv}
            peer={selectedPeer}
            peers={peerProfiles}
            currentUid={profile.uid}
            messages={messages}
            calls={calls}
            isFriend={Boolean(selectedPeer && friendUids.has(selectedPeer.uid))}
            isBlockedByMe={isBlockedByMe}
            onClose={() => setInfoPanelOpen(false)}
            onToggleMeta={async (patch) => {
              if (isDemoMode) {
                setConversations((prev) =>
                  prev.map((c) => {
                    if (c.conversationId !== selectedConv.conversationId) return c;
                    const next = { ...c };
                    const toggleArr = (key: 'pinnedBy' | 'archivedBy' | 'mutedBy' | 'favoritedBy', val?: boolean) => {
                      if (typeof val !== 'boolean') return;
                      const s = new Set(next[key] || []);
                      if (val) s.add(profile.uid);
                      else s.delete(profile.uid);
                      next[key] = Array.from(s);
                    };
                    toggleArr('pinnedBy', patch.pinned);
                    toggleArr('archivedBy', patch.archived);
                    toggleArr('mutedBy', patch.muted);
                    toggleArr('favoritedBy', patch.favorited);
                    if (typeof patch.disappearingHours === 'number') {
                      next.disappearingHours = patch.disappearingHours;
                    }
                    if (Array.isArray(patch.labels)) {
                      next.labelsByUser = {
                        ...(next.labelsByUser || {}),
                        [profile.uid]: patch.labels,
                      };
                    }
                    return next;
                  }),
                );
                return;
              }
              const updated = await updateConversationMeta(selectedConv.conversationId, patch);
              setConversations((prev) =>
                prev.map((c) => (c.conversationId === updated.conversationId ? updated : c)),
              );
            }}
            onAddFriend={async (uid) => {
              if (!isDemoMode) {
                const req = await sendFriendRequestApi(uid);
                setFriendRequests((prev) => [...prev, req]);
              }
            }}
            onRemoveFriend={async (uid) => {
              if (!isDemoMode) {
                await removeFriendApi(uid);
                setFriendships((prev) =>
                  prev.filter((f) => !f.participantIds.includes(uid)),
                );
              }
            }}
            onToggleBlock={async (uid, shouldBlock) => {
              if (isDemoMode) return;
              if (shouldBlock) {
                const b = await blockUserApi(uid);
                setBlocks((prev) => [...prev, b]);
              } else {
                await unblockUserApi(uid);
                setBlocks((prev) =>
                  prev.filter((b) => !(b.blockerUid === profile.uid && b.blockedUid === uid)),
                );
              }
            }}
            onReportUser={async (targetUid, reason, details) => {
              if (!isDemoMode) {
                await submitReportApi({
                  targetUid,
                  targetConversationId: selectedConv.conversationId,
                  reason,
                  details,
                });
              }
            }}
            onManageGroup={async (payload) => {
              if (isDemoMode) return;
              const updated = await manageGroupChat(selectedConv.conversationId, payload);
              if (payload.action === 'leave') {
                setConversations((prev) =>
                  prev.filter((c) => c.conversationId !== selectedConv.conversationId),
                );
                setSelectedConvId(null);
                setInfoPanelOpen(false);
              } else {
                setConversations((prev) =>
                  prev.map((c) => (c.conversationId === updated.conversationId ? updated : c)),
                );
              }
            }}
            onOpenMediaItem={(msgId) => setMediaViewerMsgId(msgId)}
            onInquireCatalogItem={(peer, item) => {
              setInfoPanelOpen(false);
              handleInquireCatalogItem(peer, item);
            }}
          />
        )}
      </div>

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Forward message"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Forward Message To</h3>
              <button type="button" onClick={() => setForwardingMsg(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-60 space-y-1 overflow-y-auto">
              {activeConversations.map((c) => {
                const otherUid = c.participantIds.find((p) => p !== profile.uid) || '';
                const label = c.isGroup
                  ? c.groupName || 'Group'
                  : peerProfiles[otherUid]?.nickname || 'Chat';
                return (
                  <button
                    key={c.conversationId}
                    type="button"
                    onClick={async () => {
                      const fwdSender =
                        forwardingMsg.senderId === profile.uid
                          ? profile.nickname
                          : peerProfiles[forwardingMsg.senderId]?.nickname || 'User';
                      if (isDemoMode) {
                        const copied: ChatMessage = {
                          ...forwardingMsg,
                          id: `fwd_${Date.now()}`,
                          senderId: profile.uid,
                          forwardedFrom: fwdSender,
                          createdAt: new Date().toISOString(),
                        };
                        setMessagesByConv((prev) => ({
                          ...prev,
                          [c.conversationId]: [...(prev[c.conversationId] || []), copied],
                        }));
                      } else {
                        await sendRelayMessage(c.conversationId, {
                          type: forwardingMsg.type,
                          text: forwardingMsg.text,
                          fileId: forwardingMsg.fileId,
                          fileName: forwardingMsg.fileName,
                          fileSize: forwardingMsg.fileSize,
                          fileMime: forwardingMsg.fileMime,
                          fileUrl: forwardingMsg.fileUrl,
                          attachments: forwardingMsg.attachments,
                          voiceDurationSec: forwardingMsg.voiceDurationSec,
                          forwardedFrom: fwdSender,
                        });
                      }
                      setForwardingMsg(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span>{label}</span>
                    <Send className="h-3.5 w-3.5 text-teal-700" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <FindByCodeModal
        open={findModalOpen}
        currentUid={profile.uid}
        isDemoMode={isDemoMode}
        initialSearchCode={findPrefill}
        friendUids={friendUids}
        onClose={() => setFindModalOpen(false)}
        onOpenQrScanner={() => setQrModal({ open: true, tab: 'scan' })}
        onStartChat={async (entry) => {
          await handleStartChatFromCode(entry);
        }}
        onInspectProfile={(entry) => {
          setPeerProfiles((prev) => ({
            ...prev,
            [entry.uid]: {
              uid: entry.uid,
              nickname: entry.nickname,
              username: entry.username,
              avatarUrl: entry.avatarUrl,
              uniqueCode: entry.code,
              privacy: entry.privacy,
              bio: entry.bio || '',
            },
          }));
          setFindModalOpen(false);
          setInspectedPeerUid(entry.uid);
        }}
        onAddFriend={async (entry) => {
          if (!isDemoMode) {
            const req = await sendFriendRequestApi(entry.uid);
            setFriendRequests((prev) => [...prev, req]);
            setPeerProfiles((prev) => ({
              ...prev,
              [entry.uid]: {
                uid: entry.uid,
                nickname: entry.nickname,
                username: entry.username,
                avatarUrl: entry.avatarUrl,
                uniqueCode: entry.code,
                privacy: entry.privacy,
                bio: entry.bio || '',
              },
            }));
          }
        }}
      />

      <QrCodeModal
        open={qrModal.open}
        code={profile.uniqueCode}
        nickname={profile.nickname}
        initialTab={qrModal.tab}
        onClose={() => setQrModal((prev) => ({ ...prev, open: false }))}
        onScannedCode={(code) => {
          setFindPrefill(code);
          setFindModalOpen(true);
        }}
      />

      <GroupModal
        open={groupModalOpen}
        peers={Object.values(peerProfiles)}
        onClose={() => setGroupModalOpen(false)}
        onCreateGroup={async (params) => {
          if (isDemoMode) {
            const convId = `demo_grp_${Date.now()}`;
            const newGroup: Conversation = {
              conversationId: convId,
              isGroup: true,
              groupName: params.groupName,
              groupDescription: params.groupDescription,
              groupAdminIds: [profile.uid],
              groupModeratorIds: [],
              inviteCode: 'demo1234',
              participantIds: [profile.uid, ...params.memberUids],
              requesterId: profile.uid,
              recipientId: profile.uid,
              status: 'active',
              lastMessageText: `Group "${params.groupName}" created`,
              lastMessageType: 'system',
              lastMessageSenderId: profile.uid,
              lastMessageAt: new Date().toISOString(),
            };
            setConversations((prev) => [newGroup, ...prev]);
            setSelectedConvId(convId);
            return;
          }
          const created = await createGroupChat(params);
          setConversations((prev) => [created, ...prev]);
          setSelectedConvId(created.conversationId);
        }}
        onJoinByInvite={async (inviteCode) => {
          if (isDemoMode) return;
          const joined = await joinGroupByInvite(inviteCode);
          setConversations((prev) =>
            prev.some((c) => c.conversationId === joined.conversationId)
              ? prev
              : [joined, ...prev],
          );
          setSelectedConvId(joined.conversationId);
        }}
      />

      <StatusModal
        open={statusModal.open}
        mode={statusModal.mode}
        currentUid={profile.uid}
        isDemoMode={isDemoMode}
        story={statusModal.story}
        allStories={statuses}
        peers={peerProfiles}
        onClose={() => setStatusModal({ open: false, mode: 'create', story: null })}
        onCreate={async (params) => {
          if (isDemoMode) {
            const created: StatusStory = {
              id: `st_${Date.now()}`,
              uid: profile.uid,
              authorName: profile.nickname,
              authorAvatar: profile.avatarUrl,
              type: params.type,
              text: params.text,
              bgColor: params.bgColor,
              mediaUrl: params.mediaUrl,
              music: params.music,
              privacy: params.privacy,
              viewerIds: [profile.uid],
              reactions: {},
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
            };
            setStatuses((prev) => [created, ...prev]);
            return;
          }
          const created = await createStatusApi(params);
          setStatuses((prev) =>
            prev.some((s) => s.id === created.id)
              ? prev.map((s) => (s.id === created.id ? created : s))
              : [created, ...prev],
          );
        }}
        onCreateBatch={async (params: {
          slides: Array<{
            type: 'text' | 'image' | 'video';
            text: string;
            bgColor?: string;
            mediaUrl?: string;
          }>;
          music?: StatusMusicTrack;
          privacy: 'everyone' | 'friends';
        }) => {
          if (isDemoMode) {
            const batchId = `batch_${Date.now()}`;
            const nowMs = Date.now();
            const createdList: StatusStory[] = params.slides.map((slide, idx) => ({
              id: `st_${nowMs}_${idx}`,
              uid: profile.uid,
              authorName: profile.nickname,
              authorAvatar: profile.avatarUrl,
              type: slide.type,
              text: slide.text,
              bgColor: slide.bgColor,
              mediaUrl: slide.mediaUrl,
              music: params.music,
              batchId,
              privacy: params.privacy,
              viewerIds: [profile.uid],
              reactions: {},
              createdAt: new Date(nowMs + idx * 1000).toISOString(),
              expiresAt: new Date(nowMs + 24 * 3600 * 1000).toISOString(),
            }));
            setStatuses((prev) => [...createdList, ...prev]);
            return;
          }
          const createdList = await createStatusBatchApi(params);
          setStatuses((prev) => {
            const existingIds = new Set(createdList.map((c) => c.id));
            return [...createdList, ...prev.filter((s) => !existingIds.has(s.id))];
          });
        }}
        onMarkViewed={(statusId) => {
          setStatuses((prev) =>
            prev.map((s) =>
              s.id === statusId && !s.viewerIds.includes(profile.uid)
                ? { ...s, viewerIds: [...s.viewerIds, profile.uid] }
                : s,
            ),
          );
          if (!isDemoMode) viewStatusApi(statusId).catch(() => {});
        }}
        onReact={async (statusId, emoji) => {
          if (isDemoMode) {
            setStatuses((prev) =>
              prev.map((s) => {
                if (s.id !== statusId) return s;
                const cur = new Set(s.reactions?.[emoji] || []);
                if (cur.has(profile.uid)) cur.delete(profile.uid);
                else cur.add(profile.uid);
                const nextR = { ...(s.reactions || {}) };
                if (cur.size === 0) delete nextR[emoji];
                else nextR[emoji] = Array.from(cur);
                return { ...s, reactions: nextR };
              }),
            );
            return;
          }
          const updated = await reactStatusApi(statusId, emoji);
          setStatuses((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          setStatusModal((prev) => ({ ...prev, story: updated }));
        }}
        onDelete={async (statusId) => {
          if (!isDemoMode) await deleteStatusApi(statusId);
          setStatuses((prev) => prev.filter((s) => s.id !== statusId));
        }}
        onReplyToStory={handleReplyToStory}
        onOpenProfile={(uid) => setInspectedPeerUid(uid)}
      />

      <SettingsModal
        open={settingsModalOpen}
        profile={profile}
        email={email}
        settings={settings}
        blocks={blocks}
        peers={peerProfiles}
        activeSessions={activeSessions}
        isDemoMode={isDemoMode}
        onClose={() => setSettingsModalOpen(false)}
        onOpenQr={() => setQrModal({ open: true, tab: 'my' })}
        onSaveAll={async (params) => {
          onSettingsUpdated(params.settings);
          if (isDemoMode) {
            onProfileUpdated({
              ...profile,
              nickname: params.nickname,
              ...(params.username ? { username: params.username } : {}),
              ...(params.uniqueCode ? { uniqueCode: params.uniqueCode } : {}),
              avatarUrl: params.avatarUrl,
              privacy: params.privacy as PrivacyMode,
              bio: params.bio,
              ...(params.businessProfile ? { businessProfile: params.businessProfile } : {}),
            });
            return;
          }
          const res = await updateRelayProfile(params);
          if (supabase) {
            const { data: sess } = await supabase.auth.getSession();
            if (sess.session?.user) {
              await updateSupabaseProfileKeepingCode({
                uid: profile.uid,
                permanentCode: profile.uniqueCode,
                newUniqueCode: res.profile.uniqueCode,
                oldUsername: profile.username,
                newUsername: params.username,
                nickname: params.nickname,
                avatarUrl: params.avatarUrl,
                privacy: params.privacy as PrivacyMode,
                bio: params.bio,
              }).catch(() => {});
            }
          }
          setStatuses((prev) =>
            prev.map((s) =>
              s.uid === res.profile.uid
                ? { ...s, authorName: res.profile.nickname, authorAvatar: res.profile.avatarUrl }
                : s,
            ),
          );
          setPeerProfiles((prev) => mergePeerProfilesMap(prev, { [res.profile.uid]: res.profile }));
          onProfileUpdated(res.profile);
          onSettingsUpdated(res.settings);
        }}
        onUnblock={async (targetUid) => {
          if (!isDemoMode) {
            await unblockUserApi(targetUid);
            setBlocks((prev) =>
              prev.filter((b) => !(b.blockerUid === profile.uid && b.blockedUid === targetUid)),
            );
          }
        }}
        onSignOut={onSignOut}
        onDeleteAccount={async () => {
          if (isDemoMode) {
            await onSignOut();
            return;
          }
          await deleteAccountEverywhere();
          if (supabase) {
            const { data: sess } = await supabase.auth.getSession();
            if (sess.session?.user) {
              await deleteSupabaseAccountCleanup(profile.uid, profile).catch(() => {});
            }
          }
          await onSignOut();
        }}
      />

      <GlobalSearchModal
        open={globalSearchOpen}
        isDemoMode={isDemoMode}
        conversations={conversations}
        messagesByConv={messagesByConv}
        peers={peerProfiles}
        currentUid={profile.uid}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectConversation={(convId, highlightMsgId) => {
          setSelectedConvId(convId);
          if (highlightMsgId) {
            setTimeout(() => scrollToMessage(highlightMsgId), 160);
          }
        }}
        onOpenFindByCode={(prefill) => {
          setFindPrefill(prefill);
          setFindModalOpen(true);
        }}
        onOpenProfile={(uid) => setInspectedPeerUid(uid)}
        onStartChatWithEntry={async (entry) => {
          await handleStartChatFromCode(entry);
        }}
      />

      <PeerProfileModal
        open={Boolean(inspectedPeer)}
        peer={inspectedPeer}
        currentUid={profile.uid}
        presence={inspectedPeer ? presenceMap[inspectedPeer.uid] : undefined}
        isFriend={Boolean(inspectedPeer && friendUids.has(inspectedPeer.uid))}
        isBlocked={Boolean(
          inspectedPeer &&
            blocks.some((b) => b.blockerUid === profile.uid && b.blockedUid === inspectedPeer.uid),
        )}
        onClose={() => setInspectedPeerUid(null)}
        onMessagePeer={(peer) =>
          handleStartChatFromCode({
            code: peer.uniqueCode,
            uid: peer.uid,
            nickname: peer.nickname,
            username: peer.username,
            avatarUrl: peer.avatarUrl,
            privacy: peer.privacy,
            bio: peer.bio,
          })
        }
        onAudioCall={(peer) => handleStartCallWithPeer(peer, 'audio')}
        onVideoCall={(peer) => handleStartCallWithPeer(peer, 'video')}
        onToggleFriend={async (peer, makeFriend) => {
          if (isDemoMode) return;
          if (makeFriend) {
            const req = await sendFriendRequestApi(peer.uid);
            setFriendRequests((prev) => [...prev, req]);
          } else {
            await removeFriendApi(peer.uid);
            setFriendships((prev) => prev.filter((f) => !f.participantIds.includes(peer.uid)));
          }
        }}
        onToggleBlock={async (peer, shouldBlock) => {
          if (isDemoMode) return;
          if (shouldBlock) {
            const b = await blockUserApi(peer.uid);
            setBlocks((prev) => [...prev, b]);
          } else {
            await unblockUserApi(peer.uid);
            setBlocks((prev) =>
              prev.filter((b) => !(b.blockerUid === profile.uid && b.blockedUid === peer.uid)),
            );
          }
        }}
        onInquireCatalogItem={handleInquireCatalogItem}
        onOpenChatInfo={
          selectedConv && selectedPeer?.uid === inspectedPeer?.uid
            ? () => setInfoPanelOpen(true)
            : undefined
        }
      />

      <AdminPanelModal
        open={adminModalOpen}
        currentUid={profile.uid}
        onRefreshWorkspace={() => {
          if (isDemoMode) return;
          fetchRelayBootstrap()
            .then((d) => {
              setConversations(d.conversations);
              setPeerProfiles((prev) => ({ ...prev, ...d.peers }));
            })
            .catch(() => {});
        }}
        onClose={() => setAdminModalOpen(false)}
      />

      <CallOverlay
        callSession={activeCall}
        demoCall={demoCall}
        currentUid={profile.uid}
        peerProfile={callPeerProfile}
        localStream={localStream}
        remoteStream={remoteStream}
        mediaError={mediaError}
        callError={callError}
        connectionState={callConnectionState}
        isAccepting={callAccepting}
        ringtone={settings.ringtone}
        callRingbackEnabled={settings.callRingbackEnabled}
        onAccept={handleAcceptCall}
        onDecline={handleDeclineCall}
        onHangup={handleHangupCall}
        onRetryConnection={() => triggerIceRestart(true)}
        onSwitchCamera={handleSwitchCamera}
        onToggleDemoAccept={() =>
          setDemoCall((prev) => (prev ? { ...prev, status: 'accepted' } : null))
        }
      />

      <AlbumGalleryModal
        open={Boolean(activeAlbumMsg && activeAlbumMsg.attachments?.length)}
        attachments={activeAlbumMsg?.attachments || []}
        senderName={
          activeAlbumMsg
            ? activeAlbumMsg.senderId === profile.uid
              ? 'You'
              : peerProfiles[activeAlbumMsg.senderId]?.nickname || 'Binary Messenger User'
            : ''
        }
        timestamp={activeAlbumMsg ? formatMessageTime(activeAlbumMsg.createdAt) : ''}
        caption={activeAlbumMsg?.text || undefined}
        onClose={() => setAlbumGalleryMsgId(null)}
        onExpandImage={(idx) => {
          if (!activeAlbumMsg) return;
          const targetId = `${activeAlbumMsg.id}::${idx}`;
          setAlbumGalleryMsgId(null);
          setMediaViewerMsgId(targetId);
        }}
      />

      <WhatsAppMediaViewer
        items={convMediaItems}
        activeIndex={activeMediaIndex}
        onChangeIndex={(idx) => {
          const item = convMediaItems[idx];
          if (item) setMediaViewerMsgId(item.id);
        }}
        onClose={() => setMediaViewerMsgId(null)}
        onReply={(item) => {
          const targetMsg = messages.find((m) => m.id === (item.messageId || item.id));
          if (targetMsg) {
            setReplyTo(targetMsg);
            setEditingMsg(null);
            setTimeout(() => textareaRef.current?.focus(), 60);
          }
        }}
        onForward={(item) => {
          const targetMsg = messages.find((m) => m.id === (item.messageId || item.id));
          if (targetMsg) setForwardingMsg(targetMsg);
        }}
        onToggleStar={(item) => {
          const targetMsg = messages.find((m) => m.id === (item.messageId || item.id));
          if (!targetMsg || !selectedConv) return;
          const currentlyStarred = Boolean(targetMsg.starredBy?.includes(profile.uid));
          if (isDemoMode) {
            setMessagesByConv((prev) => ({
              ...prev,
              [selectedConv.conversationId]: (prev[selectedConv.conversationId] || []).map((m) =>
                m.id === targetMsg.id
                  ? {
                      ...m,
                      starredBy: currentlyStarred
                        ? (m.starredBy || []).filter((u) => u !== profile.uid)
                        : [...(m.starredBy || []), profile.uid],
                    }
                  : m,
              ),
            }));
          } else {
            mutateRelayMessage(selectedConv.conversationId, targetMsg.id, {
              action: 'star',
            }).catch(() => {});
          }
        }}
        isStarred={(item) => {
          const targetMsg = messages.find((m) => m.id === (item.messageId || item.id));
          return Boolean(targetMsg?.starredBy?.includes(profile.uid));
        }}
      />
    </div>
  );
}
