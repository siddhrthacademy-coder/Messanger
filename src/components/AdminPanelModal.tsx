import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  Ban,
  Briefcase,
  Check,
  CheckCheck,
  CheckCircle,
  CircleDot,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Forward,
  Image as ImageIcon,
  Maximize2,
  Megaphone,
  MessageSquare,
  Minimize2,
  Phone,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminCreateAnnouncement,
  adminDeleteAnnouncement,
  adminDeleteFile,
  adminDeleteGroup,
  adminDeleteMessage,
  adminDeleteUser,
  adminSendMessageAs,
  adminToggleSuspendUser,
  adminUpdateReportStatus,
  adminUpdateUser,
  deleteStatusApi,
  fetchAdminConversationMessages,
  fetchAdminConversations,
  fetchAdminOverview,
  type AdminConversationSummary,
  type AdminOverviewData,
} from '../services/relayApi';
import type { ChatMessage, UserProfile } from '../types/chat';
import {
  computeAdminUserStats,
  filterAdminUsers,
  filterConversationsForPerspective,
  resolveActivePerspectiveUid,
  resolveAdminBubblePerspective,
  resolveAdminConversationHeader,
  resolveDefaultComposerSenderUid,
  type AdminUserFilter,
} from '../utils/adminChatView';
import {
  formatBytes,
  formatCodeSpaced,
  formatDuration,
  formatMessageDateLabel,
  getDisplayName,
  getLastMessageTickStatus,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';
import { FileAttachmentCard } from './FileAttachmentCard';
import { FormattedText } from './FormattedText';
import { AlbumGalleryModal, ImageAlbumCard } from './ImageAlbumCard';
import { WhatsAppMediaViewer, type MediaViewerItem } from './WhatsAppMediaViewer';

interface AdminPanelModalProps {
  open: boolean;
  currentUid: string;
  onRefreshWorkspace?: () => void;
  onClose: () => void;
}

type AdminTab =
  | 'users'
  | 'chats'
  | 'statuses'
  | 'files'
  | 'send'
  | 'reports'
  | 'groups'
  | 'announcements';
type AdminConvFilter = 'all' | 'direct' | 'groups' | 'business';

function formatAdminTime(ts: unknown): string {
  if (!ts) return '';
  const d = new Date(String(ts));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function AdminPanelModal({
  open,
  currentUid,
  onRefreshWorkspace,
  onClose,
}: AdminPanelModalProps) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchCode, setSearchCode] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [tab, setTab] = useState<AdminTab>('users');

  // User directory filters & inline edit drawer
  const [userFilter, setUserFilter] = useState<AdminUserFilter>('all');
  const [editingUser, setEditingUser] = useState<(UserProfile & { email: string }) | null>(null);
  const [editNickname, setEditNickname] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editUniqueCode, setEditUniqueCode] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<'public' | 'private'>('public');
  const [editBusinessEnabled, setEditBusinessEnabled] = useState(false);
  const [editBusinessVerified, setEditBusinessVerified] = useState(false);
  const [editBusinessName, setEditBusinessName] = useState('');
  const [savingEditUser, setSavingEditUser] = useState(false);

  // User delete inline confirmation
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  // Status & Media Vault moderation busy flags
  const [deletingStatusId, setDeletingStatusId] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);

  // Stealth Chat Mirror state
  const [adminConversations, setAdminConversations] = useState<AdminConversationSummary[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [convSearch, setConvSearch] = useState('');
  const [convFilter, setConvFilter] = useState<AdminConvFilter>('all');
  const [perspectiveUid, setPerspectiveUid] = useState<string>('');
  const [overrideConvPerspectiveUid, setOverrideConvPerspectiveUid] = useState<string>('');
  const [immersiveChatView, setImmersiveChatView] = useState(false);
  const [selectedConv, setSelectedConv] = useState<AdminConversationSummary | null>(null);
  const [convMessages, setConvMessages] = useState<ChatMessage[]>([]);
  const [convPeers, setConvPeers] = useState<Record<string, UserProfile>>({});
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [replyTargetMsg, setReplyTargetMsg] = useState<ChatMessage | null>(null);

  // Media / Album modals inside Stealth Chat View
  const [albumGalleryMsgId, setAlbumGalleryMsgId] = useState<string | null>(null);
  const [mediaViewerState, setMediaViewerState] = useState<{
    items: MediaViewerItem[];
    index: number;
  } | null>(null);

  // Send message as any ID state (Send tab)
  const [sendAsUid, setSendAsUid] = useState<string>(currentUid);
  const [recipientUid, setRecipientUid] = useState<string>('');
  const [sendText, setSendText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Inline stealth composer
  const [monitorSenderUid, setMonitorSenderUid] = useState<string>(currentUid);
  const [monitorReplyText, setMonitorReplyText] = useState('');
  const [sendingMonitorReply, setSendingMonitorReply] = useState(false);

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const loadOverview = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await fetchAdminOverview();
        setData(res);
        setRecipientUid((prev) => {
          if (prev && res.users.some((u) => u.uid === prev)) return prev;
          const firstOther = res.users.find((u) => u.uid !== currentUid);
          return firstOther?.uid || res.users[0]?.uid || '';
        });
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof Error ? err.message : 'Unable to load admin console.');
        }
      } finally {
        if (!opts?.silent) {
          setLoading(false);
        }
      }
    },
    [currentUid],
  );

  const loadConversations = useCallback(async (targetUid?: string) => {
    setLoadingConvs(true);
    setError(null);
    try {
      const list = await fetchAdminConversations(targetUid || undefined);
      setAdminConversations(list);
      return list;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations.');
      return [];
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  const loadTranscript = useCallback(
    async (
      conv: AdminConversationSummary,
      opts?: { silent?: boolean; preferredPerspectiveUid?: string },
    ) => {
      setSelectedConv(conv);
      if (!opts?.silent) {
        setLoadingTranscript(true);
        setReplyTargetMsg(null);
      }
      setError(null);
      try {
        // Strictly zero-trace server read: never updates readBy, deliveredTo, unreadCounts, or presence
        const res = await fetchAdminConversationMessages(conv.conversation.conversationId);
        setConvMessages(res.messages);
        setConvPeers(res.participants);
        if (!opts?.silent) {
          const activePersp = opts?.preferredPerspectiveUid ?? perspectiveUid;
          setOverrideConvPerspectiveUid('');
          setMonitorSenderUid(
            resolveDefaultComposerSenderUid(conv, activePersp, currentUid),
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load chat messages.';
        if (opts?.silent && /not found/i.test(msg)) {
          setSelectedConv(null);
          setConvMessages([]);
          loadConversations(perspectiveUid || undefined).catch(() => {});
        } else if (!opts?.silent) {
          setError(msg);
        }
      } finally {
        if (!opts?.silent) {
          setLoadingTranscript(false);
        }
      }
    },
    [currentUid, perspectiveUid, loadConversations],
  );

  useEffect(() => {
    if (!open) return;
    setSendAsUid(currentUid);
    setNotice(null);
    setImmersiveChatView(false);
    loadOverview();
  }, [open, currentUid, loadOverview]);

  useEffect(() => {
    if (!open) return;
    const settleTimer = setTimeout(() => {
      loadOverview({ silent: true }).catch(() => {});
    }, 1200);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadOverview({ silent: true }).catch(() => {});
      }
    }, 12_000);
    return () => {
      clearTimeout(settleTimer);
      clearInterval(timer);
    };
  }, [open, loadOverview]);

  useEffect(() => {
    if (!open || tab !== 'chats') return;
    loadConversations(perspectiveUid || undefined);
  }, [open, tab, perspectiveUid, loadConversations]);

  // Silent read-only auto-refresh when inspecting a live conversation
  useEffect(() => {
    if (!open || tab !== 'chats' || !selectedConv) return;
    const convSnapshot = selectedConv;
    const timer = setInterval(() => {
      loadTranscript(convSnapshot, { silent: true }).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [open, tab, selectedConv, loadTranscript]);

  useEffect(() => {
    if (tab === 'chats' && selectedConv && convMessages.length > 0) {
      timelineEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [tab, selectedConv?.conversation.conversationId, convMessages.length]);

  useEffect(() => {
    if (!open || !immersiveChatView) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !albumGalleryMsgId && !mediaViewerState) {
        setImmersiveChatView(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, immersiveChatView, albumGalleryMsgId, mediaViewerState]);

  const activeRightPerspectiveUid = useMemo(() => {
    if (!selectedConv) return perspectiveUid || '';
    if (
      overrideConvPerspectiveUid &&
      selectedConv.conversation.participantIds.includes(overrideConvPerspectiveUid)
    ) {
      return overrideConvPerspectiveUid;
    }
    return resolveActivePerspectiveUid(selectedConv, perspectiveUid);
  }, [selectedConv, perspectiveUid, overrideConvPerspectiveUid]);

  const activeHeaderMeta = useMemo(() => {
    if (!selectedConv) return null;
    return resolveAdminConversationHeader(selectedConv, activeRightPerspectiveUid);
  }, [selectedConv, activeRightPerspectiveUid]);

  const perspectiveUserProfile = useMemo(() => {
    if (!perspectiveUid || !data?.users) return null;
    return data.users.find((u) => u.uid === perspectiveUid) || null;
  }, [perspectiveUid, data?.users]);

  const usersByUid = useMemo(() => {
    const map: Record<string, UserProfile & { email: string }> = {};
    (data?.users || []).forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [data?.users]);

  const userCounts = useMemo(
    () => computeAdminUserStats(data?.users || []),
    [data?.users],
  );

  const filteredUsers = useMemo(
    () => filterAdminUsers(data?.users || [], userFilter, searchCode),
    [data?.users, userFilter, searchCode],
  );

  const filteredConversations = useMemo(() => {
    const base = filterConversationsForPerspective(adminConversations, perspectiveUid, convSearch);
    if (convFilter === 'direct') return base.filter((c) => !c.conversation.isGroup);
    if (convFilter === 'groups') return base.filter((c) => Boolean(c.conversation.isGroup));
    if (convFilter === 'business') {
      return base.filter((c) =>
        c.participants.some((p) => usersByUid[p.uid]?.businessProfile?.enabled),
      );
    }
    return base;
  }, [adminConversations, perspectiveUid, convSearch, convFilter, usersByUid]);

  const albumGalleryMsg = useMemo(
    () =>
      albumGalleryMsgId
        ? convMessages.find((m) => m.id === albumGalleryMsgId) || null
        : null,
    [albumGalleryMsgId, convMessages],
  );

  const allSingleMediaItems = useMemo<MediaViewerItem[]>(() => {
    const items: MediaViewerItem[] = [];
    convMessages.forEach((m) => {
      if (m.deletedForEveryone) return;
      if (m.type === 'file' && (!m.attachments || m.attachments.length < 2) && m.fileUrl && m.fileName) {
        const sender = convPeers[m.senderId];
        items.push({
          id: m.id,
          messageId: m.id,
          fileName: m.fileName,
          fileSize: m.fileSize,
          fileMime: m.fileMime,
          fileUrl: m.fileUrl,
          caption: m.text || undefined,
          senderName: getDisplayName(sender, 'User'),
          senderAvatar: sender?.avatarUrl,
          timestamp: formatAdminTime(m.createdAt),
        });
      }
    });
    return items;
  }, [convMessages, convPeers]);

  if (!open) return null;

  const selectUserCategory = (filter: AdminUserFilter) => {
    setUserFilter(filter);
    setTab('users');
    setError(null);
  };

  const handleOpenUserChats = async (uid: string) => {
    setPerspectiveUid(uid);
    setOverrideConvPerspectiveUid('');
    setSelectedConv(null);
    setConvMessages([]);
    setTab('chats');
    setError(null);
    const list = await loadConversations(uid);
    if (list && list.length > 0) {
      await loadTranscript(list[0], { preferredPerspectiveUid: uid });
    }
  };

  const handleFlipPerspective = () => {
    if (!selectedConv || selectedConv.conversation.isGroup) return;
    const other = selectedConv.participants.find(
      (p) => p.uid !== activeRightPerspectiveUid,
    );
    if (!other) return;
    setOverrideConvPerspectiveUid(other.uid);
    setMonitorSenderUid(other.uid);
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await adminCreateAnnouncement({ title: annTitle.trim(), message: annMessage.trim() });
      setAnnTitle('');
      setAnnMessage('');
      setNotice('Announcement published across active Binary Messenger workspaces.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish announcement.');
    }
  };

  const handleDeleteUser = async (uid: string) => {
    setDeletingUid(uid);
    setError(null);
    setNotice(null);
    try {
      await adminDeleteUser(uid);
      setConfirmDeleteUid(null);
      if (selectedConv?.participants.some((p) => p.uid === uid)) {
        setSelectedConv(null);
        setConvMessages([]);
      }
      if (perspectiveUid === uid) {
        setPerspectiveUid('');
      }
      setNotice('User deleted permanently from directory, chats, and storage.');
      await Promise.all([loadOverview(), loadConversations()]);
      onRefreshWorkspace?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setDeletingUid(null);
    }
  };

  const handleSendAsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientUid || !sendText.trim()) return;
    if (sendAsUid === recipientUid) {
      setError('Sender ID and Recipient must be different users.');
      return;
    }
    setSendingMsg(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminSendMessageAs({
        fromUid: sendAsUid,
        toUid: recipientUid,
        text: sendText.trim(),
      });
      setSendText('');
      const senderLabel =
        data?.users.find((u) => u.uid === sendAsUid)?.nickname || 'Selected User';
      const recipientLabel =
        data?.users.find((u) => u.uid === recipientUid)?.nickname || 'Recipient';
      setNotice(
        `Message sent from "${senderLabel}" to "${recipientLabel}" (${res.conversation.conversationId}).`,
      );
      await Promise.all([loadOverview(), loadConversations(perspectiveUid || undefined)]);
      onRefreshWorkspace?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleMonitorQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConv || !monitorReplyText.trim()) return;
    const isGroup = selectedConv.conversation.isGroup;
    const targetRecipient =
      selectedConv.participants.find((p) => p.uid !== monitorSenderUid)?.uid ||
      selectedConv.participants[0]?.uid;
    if (!isGroup && !targetRecipient) return;

    const cleanText = monitorReplyText.trim();
    const replySnapshot = replyTargetMsg;
    setSendingMonitorReply(true);
    setError(null);
    try {
      const res = await adminSendMessageAs({
        fromUid: monitorSenderUid,
        ...(isGroup
          ? { conversationId: selectedConv.conversation.conversationId }
          : { toUid: targetRecipient }),
        text: cleanText,
        ...(replySnapshot
          ? {
              replyToId: replySnapshot.id,
              replyToText: (replySnapshot.text || replySnapshot.fileName || 'Attachment').slice(0, 200),
              replyToSenderName: getDisplayName(convPeers[replySnapshot.senderId], 'User'),
            }
          : {}),
      });
      setMonitorReplyText('');
      setReplyTargetMsg(null);
      setConvMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      await loadConversations(perspectiveUid || undefined);
      onRefreshWorkspace?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSendingMonitorReply(false);
    }
  };

  const openUserEditor = (u: UserProfile & { email: string }) => {
    setEditingUser(u);
    setEditNickname(u.nickname || '');
    setEditUsername(u.username || '');
    setEditUniqueCode(u.uniqueCode || '');
    setEditBio(u.bio || '');
    setEditPrivacy(u.privacy === 'private' ? 'private' : 'public');
    setEditBusinessEnabled(Boolean(u.businessProfile?.enabled));
    setEditBusinessVerified(Boolean(u.businessProfile?.verified));
    setEditBusinessName(u.businessProfile?.businessName || u.nickname || '');
    setError(null);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingEditUser(true);
    setError(null);
    setNotice(null);
    try {
      await adminUpdateUser(editingUser.uid, {
        nickname: editNickname.trim(),
        username: editUsername.trim(),
        uniqueCode: editUniqueCode.trim(),
        bio: editBio.trim(),
        privacy: editPrivacy,
        businessProfile: {
          ...(editingUser.businessProfile || {}),
          enabled: editBusinessEnabled,
          verified: editBusinessEnabled ? editBusinessVerified : false,
          businessName: editBusinessEnabled ? editBusinessName.trim() || editNickname.trim() : '',
        },
      });
      setNotice(`Updated account settings for ${editNickname.trim() || editingUser.nickname}.`);
      setEditingUser(null);
      await loadOverview();
      onRefreshWorkspace?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    } finally {
      setSavingEditUser(false);
    }
  };

  const handleAdminDeleteMessage = async (msg: ChatMessage) => {
    if (!selectedConv) return;
    setDeletingMsgId(msg.id);
    setError(null);
    try {
      const updated = await adminDeleteMessage(selectedConv.conversation.conversationId, msg.id);
      setConvMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      await loadConversations(perspectiveUid || undefined);
      onRefreshWorkspace?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove message.');
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleAdminDeleteStatus = async (statusId: string) => {
    setDeletingStatusId(statusId);
    setError(null);
    setNotice(null);
    try {
      await deleteStatusApi(statusId);
      setNotice('Status update removed.');
      await loadOverview();
      onRefreshWorkspace?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove status.');
    } finally {
      setDeletingStatusId(null);
    }
  };

  const handleAdminDeleteFile = async (fileId: string, originalName: string) => {
    setDeletingFileId(fileId);
    setError(null);
    setNotice(null);
    try {
      await adminDeleteFile(fileId);
      setNotice(`Removed "${originalName}" from media vault.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove file.');
    } finally {
      setDeletingFileId(null);
    }
  };

  const tabItems: { id: AdminTab; label: string }[] = [
    { id: 'users', label: 'Users' },
    { id: 'chats', label: 'Chats' },
    { id: 'statuses', label: 'Statuses' },
    { id: 'files', label: 'Media Vault' },
    { id: 'send', label: 'Send Message' },
    { id: 'reports', label: 'Reports' },
    { id: 'groups', label: 'Groups' },
    { id: 'announcements', label: 'Announcements' },
  ];

  const isFullscreenChats = immersiveChatView && tab === 'chats';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFullscreenChats ? 'Binary Messenger Chat View' : 'Admin moderation console'}
      className={`fixed inset-0 z-50 flex items-center justify-center ${
        isFullscreenChats
          ? 'bg-slate-950 p-0'
          : 'bg-black/60 p-2 sm:p-4 backdrop-blur-sm'
      }`}
    >
      <div
        className={`flex w-full flex-col overflow-hidden bg-white dark:bg-[#111b21] ${
          isFullscreenChats
            ? 'h-full max-h-full max-w-none rounded-none border-0'
            : 'max-h-[94vh] max-w-6xl rounded-2xl border border-slate-200 shadow-2xl dark:border-slate-800'
        }`}
      >
        {!isFullscreenChats && (
          <>
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5 sm:px-6 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 text-[#008069] dark:text-[#25d366]" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Admin Control Center
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Manage accounts, open silent stealth chat views, and message any user
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    loadOverview();
                    if (tab === 'chats') loadConversations(perspectiveUid || undefined);
                  }}
                  aria-label="Refresh admin data"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-4 w-4 ${loading || loadingConvs ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close admin panel"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {data && (
              <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 sm:grid-cols-4 lg:grid-cols-8 sm:px-6 dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => selectUserCategory('all')}
                  aria-pressed={tab === 'users' && userFilter === 'all'}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'all'
                      ? 'border-[#008069] bg-emerald-50/70 dark:border-[#25d366] dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">All Users</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {userCounts.all}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectUserCategory('online')}
                  aria-pressed={tab === 'users' && userFilter === 'online'}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'online'
                      ? 'border-[#008069] bg-emerald-50/80 dark:border-[#25d366] dark:bg-emerald-950/35'
                      : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-[#25d366]" />
                    <span>Online</span>
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-[#008069] dark:text-[#25d366]">
                    {userCounts.online}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectUserCategory('offline')}
                  aria-pressed={tab === 'users' && userFilter === 'offline'}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'offline'
                      ? 'border-[#008069] bg-emerald-50/70 dark:border-[#25d366] dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    <span>Offline</span>
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-700 dark:text-slate-200">
                    {userCounts.offline}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectUserCategory('guests')}
                  aria-pressed={tab === 'users' && userFilter === 'guests'}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'guests'
                      ? 'border-[#008069] bg-emerald-50/70 dark:border-[#25d366] dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">Guests</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {userCounts.guests}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectUserCategory('accounts')}
                  aria-pressed={tab === 'users' && userFilter === 'accounts'}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'accounts'
                      ? 'border-[#008069] bg-emerald-50/70 dark:border-[#25d366] dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">Accounts</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {userCounts.accounts}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => selectUserCategory('business')}
                  aria-pressed={tab === 'users' && userFilter === 'business'}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'business'
                      ? 'border-[#008069] bg-emerald-50/70 dark:border-[#25d366] dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">Business</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-[#008069] dark:text-[#25d366]">
                    {userCounts.business}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTab('chats');
                    setError(null);
                  }}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'chats'
                      ? 'border-[#008069] bg-emerald-50/70 dark:border-[#25d366] dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">Chats / Groups</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {data.stats.totalConversations} / {data.stats.totalGroups}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (userCounts.suspended > 0) {
                      selectUserCategory('suspended');
                    } else {
                      setTab(data.stats.openReports > 0 ? 'reports' : 'statuses');
                      setError(null);
                    }
                  }}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                    tab === 'users' && userFilter === 'suspended'
                      ? 'border-rose-500 bg-rose-50/70 dark:border-rose-500 dark:bg-rose-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500">
                    {userCounts.suspended > 0 ? 'Suspended' : 'Msgs / Reports'}
                  </p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {userCounts.suspended > 0 ? (
                      <span className="text-rose-600">{userCounts.suspended}</span>
                    ) : (
                      <>
                        <span>{data.stats.totalMessages}</span>
                        <span className="mx-1 text-slate-300 dark:text-slate-700">/</span>
                        <span className={data.stats.openReports > 0 ? 'text-rose-600' : ''}>
                          {data.stats.openReports}
                        </span>
                      </>
                    )}
                  </p>
                </button>
              </div>
            )}

            <div className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 px-5 py-2 sm:px-6 dark:border-slate-800">
              <div className="flex items-center gap-1">
                {tabItems.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id);
                      setError(null);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      tab === t.id
                        ? 'bg-[#008069] text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {tab === 'chats' && (
                <button
                  type="button"
                  onClick={() => setImmersiveChatView(true)}
                  aria-label="Enter full chat view"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-[#008069] dark:text-[#25d366]" />
                  <span>Full Chat View</span>
                </button>
              )}
            </div>
          </>
        )}

        <div
          className={`flex-1 overflow-hidden ${
            tab === 'chats' ? 'flex flex-col p-0' : 'overflow-y-auto p-5 sm:p-6'
          }`}
        >
          {error && (
            <p
              role="alert"
              className={`rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300 ${
                tab === 'chats' ? 'm-3' : 'mb-4'
              }`}
            >
              {error}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className={`rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200 ${
                tab === 'chats' ? 'm-3' : 'mb-4'
              }`}
            >
              {notice}
            </p>
          )}

          {loading && !data ? (
            <p className="p-6 text-xs text-slate-500">Loading admin metrics...</p>
          ) : (
            <>
              {tab === 'users' && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950">
                      <Search className="h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        value={searchCode}
                        onChange={(e) => setSearchCode(e.target.value)}
                        placeholder="Filter by 10-digit code, name, @username, business, or email..."
                        aria-label="Filter users"
                        className="h-9 flex-1 bg-transparent text-xs outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: 'all', label: `All (${userCounts.all})` },
                          { id: 'online', label: `Online (${userCounts.online})` },
                          { id: 'offline', label: `Offline (${userCounts.offline})` },
                          { id: 'accounts', label: `Accounts (${userCounts.accounts})` },
                          { id: 'guests', label: `Guests (${userCounts.guests})` },
                          { id: 'business', label: `Business (${userCounts.business})` },
                          { id: 'suspended', label: `Suspended (${userCounts.suspended})` },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setUserFilter(chip.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                            userFilter === chip.id
                              ? 'bg-[#008069] text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {chip.id === 'online' && (
                            <span
                              className={`h-2 w-2 rounded-full ${
                                userFilter === 'online' ? 'bg-white' : 'bg-[#25d366]'
                              }`}
                            />
                          )}
                          {chip.id === 'offline' && (
                            <span
                              className={`h-2 w-2 rounded-full ${
                                userFilter === 'offline' ? 'bg-white/80' : 'bg-slate-400'
                              }`}
                            />
                          )}
                          <span>{chip.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {editingUser && (
                    <form
                      onSubmit={handleSaveEditUser}
                      className="space-y-3 rounded-xl border border-[#008069]/40 bg-emerald-50/40 p-4 dark:border-[#25d366]/30 dark:bg-emerald-950/15"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Edit User Profile — {editingUser.nickname}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {editingUser.email || editingUser.uid}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingUser(null)}
                          aria-label="Close user editor"
                          className="rounded-lg p-1 text-slate-500 hover:bg-black/5 dark:text-slate-400"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            Display Name
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={32}
                            value={editNickname}
                            onChange={(e) => setEditNickname(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            Username (@handle)
                          </label>
                          <input
                            type="text"
                            maxLength={24}
                            value={editUsername}
                            onChange={(e) => setEditUsername(e.target.value)}
                            placeholder="optional"
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            10-Digit Code
                          </label>
                          <input
                            type="text"
                            maxLength={12}
                            value={editUniqueCode}
                            onChange={(e) => setEditUniqueCode(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            Bio
                          </label>
                          <input
                            type="text"
                            maxLength={160}
                            value={editBio}
                            onChange={(e) => setEditBio(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            Privacy
                          </label>
                          <select
                            value={editPrivacy}
                            onChange={(e) =>
                              setEditPrivacy(e.target.value === 'private' ? 'private' : 'public')
                            }
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="public">Public</option>
                            <option value="private">Private</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-2 text-xs font-medium">
                            <input
                              type="checkbox"
                              checked={editBusinessEnabled}
                              onChange={(e) => {
                                setEditBusinessEnabled(e.target.checked);
                                if (!e.target.checked) setEditBusinessVerified(false);
                              }}
                              className="h-4 w-4 accent-[#008069]"
                            />
                            <span>Business Account</span>
                          </label>
                          {editBusinessEnabled && (
                            <>
                              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#008069] dark:text-[#25d366]">
                                <input
                                  type="checkbox"
                                  checked={editBusinessVerified}
                                  onChange={(e) => setEditBusinessVerified(e.target.checked)}
                                  className="h-4 w-4 accent-[#008069]"
                                />
                                <span>Verified Business Badge</span>
                              </label>
                              <input
                                type="text"
                                value={editBusinessName}
                                onChange={(e) => setEditBusinessName(e.target.value)}
                                placeholder="Business Name"
                                maxLength={48}
                                className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                              />
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingUser(null)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingEditUser}
                            className="rounded-lg bg-[#008069] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006d59] disabled:opacity-60"
                          >
                            {savingEditUser ? 'Saving...' : 'Save User'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {filteredUsers.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">No users matched your filter.</p>
                    ) : (
                      filteredUsers.map((u) => {
                        const isSelf = u.uid === currentUid;
                        const isConfirming = confirmDeleteUid === u.uid;
                        const isBusiness = Boolean(u.businessProfile?.enabled);
                        const isVerified = Boolean(u.businessProfile?.verified);
                        return (
                          <div
                            key={u.uid}
                            className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <div className="relative shrink-0">
                                <Avatar src={u.avatarUrl} name={u.nickname} size="sm" />
                                <span
                                  title={u.isOnline ? 'Online' : 'Offline'}
                                  className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#111b21] ${
                                    u.isOnline ? 'bg-[#25d366]' : 'bg-slate-400'
                                  }`}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {u.nickname}
                                  </p>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      u.isOnline
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${
                                        u.isOnline ? 'bg-[#25d366]' : 'bg-slate-400'
                                      }`}
                                    />
                                    <span>
                                      {u.isOnline
                                        ? 'Online'
                                        : u.lastSeen
                                          ? `Offline · ${formatAdminTime(u.lastSeen)}`
                                          : 'Offline'}
                                    </span>
                                  </span>
                                  {u.username && (
                                    <span className="font-mono text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                                      @{u.username}
                                    </span>
                                  )}
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    {u.isGuest ? 'Guest' : 'Account'}
                                  </span>
                                  {isBusiness && (
                                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                      <Briefcase className="h-2.5 w-2.5" />
                                      <span>
                                        {u.businessProfile?.businessName || 'Business'}
                                      </span>
                                    </span>
                                  )}
                                  {isVerified && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-300">
                                      <BadgeCheck className="h-2.5 w-2.5" />
                                      <span>Verified</span>
                                    </span>
                                  )}
                                  {isSelf && (
                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                      Admin (You)
                                    </span>
                                  )}
                                  {u.suspended && (
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                      Suspended
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 tabular-nums">
                                  {formatCodeSpaced(u.uniqueCode)} · {u.email}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenUserChats(u.uid)}
                                aria-label={`View chats for ${u.nickname}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#008069]/10 px-2.5 py-1.5 text-xs font-semibold text-[#008069] hover:bg-[#008069]/20 dark:bg-[#25d366]/15 dark:text-[#25d366]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>View Chats</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openUserEditor(u)}
                                aria-label={`Edit ${u.nickname}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>

                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecipientUid(u.uid);
                                    setSendAsUid(currentUid);
                                    setTab('send');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#008069] hover:bg-emerald-50 dark:border-slate-700 dark:text-[#25d366] dark:hover:bg-slate-800"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  <span>Message</span>
                                </button>
                              )}

                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminToggleSuspendUser(u.uid, !u.suspended);
                                    await loadOverview();
                                  }}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                                    u.suspended
                                      ? 'bg-[#008069] text-white'
                                      : 'border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400'
                                  }`}
                                >
                                  {u.suspended ? (
                                    <CheckCircle className="h-3.5 w-3.5" />
                                  ) : (
                                    <Ban className="h-3.5 w-3.5" />
                                  )}
                                  <span>{u.suspended ? 'Unsuspend' : 'Suspend'}</span>
                                </button>
                              )}

                              {!isSelf &&
                                (!isConfirming ? (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUid(u.uid)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete</span>
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={deletingUid === u.uid}
                                      onClick={() => handleDeleteUser(u.uid)}
                                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                                    >
                                      {deletingUid === u.uid ? 'Deleting...' : 'Confirm Delete'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUid(null)}
                                      className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ))}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {tab === 'chats' && (
                <div
                  data-testid="admin-stealth-chat-workspace"
                  className={`flex flex-1 overflow-hidden ${
                    isFullscreenChats ? 'h-full' : 'h-[66vh] min-h-[440px]'
                  }`}
                >
                  {/* Left Sidebar — Looks 100% like normal Relay/WhatsApp chat list */}
                  <aside
                    className={`${
                      selectedConv ? 'hidden md:flex' : 'flex'
                    } w-full flex-col border-r border-slate-200 bg-white md:w-80 lg:w-[340px] dark:border-slate-800 dark:bg-[#111b21]`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#f0f2f5] px-4 py-3 dark:border-slate-800 dark:bg-[#202c33]">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          src={
                            perspectiveUserProfile?.avatarUrl ||
                            convPeers[perspectiveUid]?.avatarUrl ||
                            (!perspectiveUid ? '/assets/aistudio/icon_432f4494.png' : '')
                          }
                          name={perspectiveUserProfile?.nickname || 'Chats'}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {perspectiveUserProfile
                              ? getDisplayName(perspectiveUserProfile)
                              : 'Chats'}
                          </p>
                          <p className="truncate font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                            {perspectiveUserProfile?.uniqueCode
                              ? formatCodeSpaced(perspectiveUserProfile.uniqueCode)
                              : `${adminConversations.length} active threads`}
                          </p>
                        </div>
                      </div>

                      <select
                        aria-label="Filter chats by user perspective"
                        value={perspectiveUid}
                        onChange={(e) => {
                          const nextUid = e.target.value;
                          setPerspectiveUid(nextUid);
                          setOverrideConvPerspectiveUid('');
                          setSelectedConv(null);
                          setConvMessages([]);
                        }}
                        className="h-8 max-w-[125px] truncate rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-[#111b21] dark:text-slate-200"
                      >
                        <option value="">All Chats</option>
                        {(data?.users || []).map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.nickname}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                      <div className="flex items-center gap-2 rounded-lg bg-[#f0f2f5] px-3 dark:bg-[#202c33]">
                        <Search className="h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={convSearch}
                          onChange={(e) => setConvSearch(e.target.value)}
                          placeholder="Search or start new chat"
                          aria-label="Search stealth chats"
                          className="h-8 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'direct', label: 'Direct' },
                            { id: 'groups', label: 'Groups' },
                            { id: 'business', label: 'Business' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setConvFilter(f.id)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                              convFilter === f.id
                                ? 'bg-[#008069] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#202c33] dark:text-slate-300'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
                      {loadingConvs && adminConversations.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500">Loading chats...</p>
                      ) : filteredConversations.length === 0 ? (
                        <p className="p-6 text-center text-xs text-slate-500">
                          No chats found for this view.
                        </p>
                      ) : (
                        filteredConversations.map((conv) => {
                          const isSelected =
                            selectedConv?.conversation.conversationId ===
                            conv.conversation.conversationId;
                          const rowHeader = resolveAdminConversationHeader(conv, perspectiveUid);
                          const rowTick = getLastMessageTickStatus(
                            conv.conversation.lastMessageReadBy,
                            conv.conversation.lastMessageSenderId,
                            rowHeader.rightPerspectiveUid,
                          );
                          const unreadCount =
                            perspectiveUid && conv.conversation.unreadCounts
                              ? conv.conversation.unreadCounts[perspectiveUid] || 0
                              : 0;

                          return (
                            <button
                              key={conv.conversation.conversationId}
                              type="button"
                              onClick={() => loadTranscript(conv)}
                              className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors ${
                                isSelected
                                  ? 'bg-[#f0f2f5] dark:bg-[#2a3942]'
                                  : 'hover:bg-slate-50 dark:hover:bg-[#202c33]/70'
                              }`}
                            >
                              <Avatar
                                src={rowHeader.avatarUrl}
                                name={rowHeader.title}
                                size="md"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {rowHeader.title}
                                  </p>
                                  <span
                                    className={`shrink-0 font-mono text-[10px] tabular-nums ${
                                      unreadCount > 0
                                        ? 'font-semibold text-[#008069] dark:text-[#25d366]'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {formatAdminTime(conv.conversation.lastMessageAt)}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between gap-2">
                                  <p className="flex min-w-0 flex-1 items-center gap-1 truncate text-xs text-slate-500 dark:text-slate-400">
                                    {rowTick === 'read' ? (
                                      <CheckCheck className="h-3.5 w-3.5 shrink-0 text-[#53bdeb]" />
                                    ) : rowTick === 'sent' ? (
                                      <Check className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    ) : null}
                                    <span className="truncate">
                                      {conv.conversation.lastMessageText || 'No messages yet'}
                                    </span>
                                  </p>
                                  {unreadCount > 0 && (
                                    <span className="flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-[#25d366] px-1 font-mono text-[10px] font-bold text-slate-950 tabular-nums">
                                      {unreadCount}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </aside>

                  {/* Right Active Chat Pane — Indistinguishable WhatsApp/Relay View */}
                  <section
                    className={`${
                      selectedConv ? 'flex' : 'hidden md:flex'
                    } relative flex-1 flex-col overflow-hidden bg-[#efeae2] dark:bg-[#0b141a]`}
                  >
                    {!selectedConv || !activeHeaderMeta ? (
                      <div className="wa-chat-wallpaper flex flex-1 flex-col items-center justify-center p-6 text-center">
                        <div className="max-w-xs rounded-2xl border border-slate-200/70 bg-white/90 px-6 py-5 shadow-sm dark:border-slate-800 dark:bg-[#202c33]/95">
                          <MessageSquare className="mx-auto mb-2.5 h-7 w-7 text-[#008069] dark:text-[#25d366]" />
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Select a chat to view
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Conversations open silently with authentic chat formatting and zero read notifications.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Authentic WhatsApp Chat Header */}
                        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-[#f0f2f5] px-3 py-2.5 sm:px-4 dark:border-slate-800 dark:bg-[#202c33]">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setSelectedConv(null)}
                              aria-label="Back to chat list"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 md:hidden dark:text-slate-300"
                            >
                              <ArrowLeft className="h-4 w-4" />
                            </button>
                            <Avatar
                              src={activeHeaderMeta.avatarUrl}
                              name={activeHeaderMeta.title}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {activeHeaderMeta.title}
                              </p>
                              {activeHeaderMeta.subtitle && (
                                <p className="truncate font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                  {activeHeaderMeta.subtitle}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {!selectedConv.conversation.isGroup &&
                              selectedConv.participants.length >= 2 && (
                                <button
                                  type="button"
                                  onClick={handleFlipPerspective}
                                  aria-label="Switch perspective side"
                                  title="Switch side (You ↔ Peer)"
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                                >
                                  <ArrowLeftRight className="h-4 w-4" />
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => loadTranscript(selectedConv)}
                              aria-label="Silent refresh chat"
                              title="Silent refresh"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                            >
                              <RefreshCw
                                className={`h-4 w-4 ${loadingTranscript ? 'animate-spin' : ''}`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setImmersiveChatView((v) => !v)}
                              aria-label={
                                immersiveChatView ? 'Exit full chat view' : 'Expand full chat view'
                              }
                              title={
                                immersiveChatView ? 'Exit Full Chat View (Esc)' : 'Full Chat View'
                              }
                              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
                            >
                              {immersiveChatView ? (
                                <Minimize2 className="h-4 w-4" />
                              ) : (
                                <Maximize2 className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </header>

                        {/* Authentic WhatsApp Wallpaper Timeline */}
                        <div className="wa-chat-wallpaper flex-1 overflow-y-auto px-3 py-4 sm:px-6">
                          {loadingTranscript && convMessages.length === 0 ? (
                            <div className="flex h-full items-center justify-center text-xs text-slate-500">
                              Loading messages...
                            </div>
                          ) : convMessages.length === 0 ? (
                            <div className="flex h-full items-center justify-center">
                              <p className="rounded-xl bg-white/90 px-4 py-2 text-xs font-medium text-slate-600 shadow-sm dark:bg-[#202c33] dark:text-slate-300">
                                No messages in this conversation yet
                              </p>
                            </div>
                          ) : (
                            <div className="mx-auto max-w-3xl space-y-2.5">
                              {convMessages.map((m, idx) => {
                                const prevMsg = idx > 0 ? convMessages[idx - 1] : null;
                                const currDateIso = m.createdAt || new Date().toISOString();
                                const prevDateIso = prevMsg?.createdAt || null;
                                const currDateKey = new Date(currDateIso).toDateString();
                                const prevDateKey = prevDateIso
                                  ? new Date(prevDateIso).toDateString()
                                  : null;
                                const showDateSeparator = currDateKey !== prevDateKey;
                                const dateDivider = showDateSeparator ? (
                                  <div className="my-2 flex justify-center">
                                    <span className="rounded-lg bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-xs dark:bg-[#182229] dark:text-slate-300">
                                      {formatMessageDateLabel(currDateIso)}
                                    </span>
                                  </div>
                                ) : null;

                                if (m.type === 'system') {
                                  return (
                                    <React.Fragment key={m.id}>
                                      {dateDivider}
                                      <div className="text-center">
                                        <span className="inline-block rounded-lg bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm dark:bg-[#182229] dark:text-slate-300">
                                          {m.text}
                                        </span>
                                      </div>
                                    </React.Fragment>
                                  );
                                }

                                const bubble = resolveAdminBubblePerspective(
                                  m,
                                  activeRightPerspectiveUid,
                                  Boolean(selectedConv.conversation.isGroup),
                                  convPeers,
                                );
                                const isOwn = bubble.isRightAligned;

                                return (
                                  <React.Fragment key={m.id}>
                                    {dateDivider}
                                    <div
                                      className={`group flex items-end gap-2 ${
                                        isOwn ? 'justify-end' : 'justify-start'
                                      }`}
                                    >
                                      {!isOwn && (
                                        <div className="mb-1 shrink-0">
                                          <Avatar
                                            src={bubble.senderAvatarUrl}
                                            name={bubble.senderDisplayName}
                                            size="sm"
                                          />
                                        </div>
                                      )}

                                      <div
                                        className={`relative min-w-[84px] max-w-[82%] rounded-2xl px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.08)] sm:max-w-[74%] ${
                                          isOwn
                                            ? 'rounded-br-sm bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]'
                                            : 'rounded-bl-sm bg-white text-[#111b21] dark:bg-[#202c33] dark:text-[#e9edef]'
                                        }`}
                                      >
                                        {bubble.showSenderName && (
                                          <p className="mb-1 text-[11px] font-semibold text-[#008069] dark:text-[#25d366]">
                                            {bubble.senderDisplayName}
                                          </p>
                                        )}

                                        {!m.deletedForEveryone && (
                                          <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setReplyTargetMsg(m);
                                                composerInputRef.current?.focus();
                                              }}
                                              aria-label={`Reply to ${bubble.senderDisplayName}`}
                                              title="Reply"
                                              className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-black/10 dark:text-slate-300 dark:hover:bg-white/10"
                                            >
                                              <Reply className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={deletingMsgId === m.id}
                                              onClick={() => handleAdminDeleteMessage(m)}
                                              aria-label="Remove message"
                                              title="Remove message"
                                              className="flex h-6 w-6 items-center justify-center rounded-full text-rose-600 hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-400"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        )}

                                        {m.forwardedFrom && (
                                          <p className="mb-1 flex items-center gap-1 text-[11px] italic opacity-75">
                                            <Forward className="h-3 w-3" />
                                            Forwarded
                                          </p>
                                        )}

                                        {m.replyToText && (
                                          <div
                                            className={`mb-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                                              isOwn
                                                ? 'bg-black/5 dark:bg-black/25'
                                                : 'bg-slate-100 dark:bg-[#182229]'
                                            }`}
                                          >
                                            <p className="font-semibold text-[#008069] dark:text-[#00a884]">
                                              {m.replyToSenderName || 'Reply'}
                                            </p>
                                            <p className="truncate opacity-80">{m.replyToText}</p>
                                          </div>
                                        )}

                                        {m.deletedForEveryone ? (
                                          <p className="text-xs italic opacity-70">
                                            This message was deleted
                                          </p>
                                        ) : (
                                          <>
                                            {m.type === 'voice' && m.fileUrl && (
                                              <div className="space-y-1">
                                                <audio
                                                  src={m.fileUrl}
                                                  controls
                                                  className="h-9 w-56 max-w-full"
                                                />
                                                {m.voiceDurationSec && (
                                                  <p className="font-mono text-[11px] opacity-75">
                                                    Voice note · {formatDuration(m.voiceDurationSec)}
                                                  </p>
                                                )}
                                              </div>
                                            )}

                                            {m.type === 'file' &&
                                            m.attachments &&
                                            m.attachments.length >= 2 ? (
                                              <ImageAlbumCard
                                                attachments={m.attachments}
                                                isOwn={isOwn}
                                                onOpenAlbum={() => setAlbumGalleryMsgId(m.id)}
                                              />
                                            ) : m.type === 'file' && m.fileName && m.fileUrl ? (
                                              <FileAttachmentCard
                                                fileName={m.fileName}
                                                fileSize={m.fileSize}
                                                fileMime={m.fileMime}
                                                fileUrl={m.fileUrl}
                                                isOwn={isOwn}
                                                caption={m.text || undefined}
                                                senderName={bubble.senderDisplayName}
                                                senderAvatar={bubble.senderAvatarUrl}
                                                timestamp={formatAdminTime(m.createdAt)}
                                                onOpenViewer={() => {
                                                  const idxInList = allSingleMediaItems.findIndex(
                                                    (item) => item.id === m.id,
                                                  );
                                                  if (idxInList >= 0) {
                                                    setMediaViewerState({
                                                      items: allSingleMediaItems,
                                                      index: idxInList,
                                                    });
                                                  }
                                                }}
                                              />
                                            ) : null}

                                            {m.type === 'call_log' && (
                                              <div className="flex items-center gap-2 text-xs font-medium">
                                                <Phone className="h-3.5 w-3.5 text-[#008069] dark:text-[#25d366]" />
                                                <span>{m.text}</span>
                                              </div>
                                            )}

                                            {m.text && m.type !== 'call_log' && (
                                              <div
                                                className={`${m.type === 'file' ? 'mt-2' : ''} ${
                                                  !m.deletedForEveryone && m.type !== 'file' ? 'pr-5' : ''
                                                }`}
                                              >
                                                <FormattedText text={m.text} isOwn={isOwn} />
                                              </div>
                                            )}
                                          </>
                                        )}

                                        <div
                                          className={`mt-1 flex items-center justify-end gap-1.5 font-mono text-[10px] tabular-nums ${
                                            isOwn
                                              ? 'text-slate-600 dark:text-emerald-100/75'
                                              : 'text-slate-400'
                                          }`}
                                        >
                                          {m.starredBy && m.starredBy.length > 0 && (
                                            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                                          )}
                                          {m.edited && <span>edited</span>}
                                          <span>{formatAdminTime(m.createdAt)}</span>
                                          {isOwn && bubble.tickStatus && (
                                            <span
                                              title={
                                                bubble.tickStatus === 'read' ? 'Seen' : 'Sent'
                                              }
                                            >
                                              {bubble.tickStatus === 'read' ? (
                                                <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
                                              ) : (
                                                <Check className="h-3.5 w-3.5 opacity-75" />
                                              )}
                                            </span>
                                          )}
                                        </div>

                                        {m.reactions && Object.keys(m.reactions).length > 0 && (
                                          <div className="mt-1.5 flex flex-wrap gap-1">
                                            {Object.entries(m.reactions).map(([emoji, uids]) => (
                                              <span
                                                key={emoji}
                                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-[#111b21]"
                                              >
                                                <span>{emoji}</span>
                                                <span className="text-[10px] tabular-nums">
                                                  {uids.length}
                                                </span>
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </React.Fragment>
                                );
                              })}
                              <div ref={timelineEndRef} />
                            </div>
                          )}
                        </div>

                        {/* Authentic WhatsApp Composer Bar */}
                        {selectedConv.participants.length >= 1 && (
                          <form
                            onSubmit={handleMonitorQuickSend}
                            className="shrink-0 border-t border-slate-200 bg-[#f0f2f5] px-3 py-2.5 sm:px-4 dark:border-slate-800 dark:bg-[#202c33]"
                          >
                            {replyTargetMsg && (
                              <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#111b21]">
                                <span className="truncate">
                                  <strong className="text-[#008069] dark:text-[#00a884]">
                                    Replying to{' '}
                                    {getDisplayName(convPeers[replyTargetMsg.senderId], 'User')}:{' '}
                                  </strong>
                                  {replyTargetMsg.text || replyTargetMsg.fileName || 'Attachment'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setReplyTargetMsg(null)}
                                  aria-label="Cancel reply"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}

                            <div className="mx-auto flex max-w-3xl items-center gap-2">
                              <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white py-1 pr-2 pl-1.5 dark:border-slate-700 dark:bg-[#111b21]">
                                <Avatar
                                  src={
                                    convPeers[monitorSenderUid]?.avatarUrl ||
                                    selectedConv.participants.find((p) => p.uid === monitorSenderUid)
                                      ?.avatarUrl
                                  }
                                  name={
                                    convPeers[monitorSenderUid]?.nickname ||
                                    selectedConv.participants.find((p) => p.uid === monitorSenderUid)
                                      ?.nickname ||
                                    'Sender'
                                  }
                                  size="sm"
                                />
                                <select
                                  aria-label="Send message as"
                                  value={monitorSenderUid}
                                  onChange={(e) => setMonitorSenderUid(e.target.value)}
                                  className="max-w-[95px] truncate bg-transparent text-[11px] font-medium text-slate-700 outline-none dark:text-slate-200"
                                >
                                  {selectedConv.participants.map((p) => (
                                    <option key={p.uid} value={p.uid}>
                                      {p.nickname}
                                    </option>
                                  ))}
                                  <option value={currentUid}>Binary Messenger Admin</option>
                                </select>
                              </div>

                              <input
                                ref={composerInputRef}
                                type="text"
                                value={monitorReplyText}
                                onChange={(e) => setMonitorReplyText(e.target.value)}
                                placeholder="Type a message..."
                                aria-label="Type a message"
                                className="h-10 flex-1 rounded-full border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#2a3942] dark:text-slate-100"
                              />
                              <button
                                type="submit"
                                disabled={sendingMonitorReply || !monitorReplyText.trim()}
                                aria-label="Send message"
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white transition-colors hover:bg-[#006d59] disabled:opacity-50"
                              >
                                <Send className="h-4 w-4" />
                              </button>
                            </div>
                          </form>
                        )}
                      </>
                    )}
                  </section>
                </div>
              )}

              {tab === 'statuses' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <CircleDot className="h-4 w-4 text-[#008069] dark:text-[#25d366]" />
                      <span>Active Status Updates ({data?.statuses.length || 0})</span>
                    </div>
                  </div>
                  {(data?.statuses || []).length === 0 ? (
                    <p className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
                      No active 24h statuses right now.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {(data?.statuses || []).map((st) => (
                        <div
                          key={st.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <Avatar
                                  src={st.authorAvatar}
                                  name={st.authorName}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {st.authorName}
                                  </p>
                                  <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                                    {formatAdminTime(st.createdAt)} · {st.viewerIds.length} views
                                  </p>
                                </div>
                              </div>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {st.type}
                              </span>
                            </div>

                            {st.type === 'image' && st.mediaUrl ? (
                              <img
                                src={st.mediaUrl}
                                alt={st.text || st.authorName}
                                className="h-32 w-full rounded-lg border border-slate-200 object-cover dark:border-slate-800"
                              />
                            ) : st.type === 'video' && st.mediaUrl ? (
                              <video
                                src={st.mediaUrl}
                                controls
                                muted
                                className="h-32 w-full rounded-lg border border-slate-200 bg-black object-cover dark:border-slate-800"
                              />
                            ) : (
                              <div
                                className="flex h-24 items-center justify-center rounded-lg p-3 text-center text-xs font-medium text-white"
                                style={{ backgroundColor: st.bgColor || '#075e54' }}
                              >
                                <span className="line-clamp-3">{st.text || 'Text status'}</span>
                              </div>
                            )}

                            {st.text && st.type !== 'text' && (
                              <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                                {st.text}
                              </p>
                            )}
                            {st.music && (
                              <p className="truncate text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                                Track: {st.music.title} — {st.music.artist}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <span className="text-[10px] text-slate-400">
                              {st.privacy === 'friends' ? 'Friends only' : 'Everyone'}
                            </span>
                            <button
                              type="button"
                              disabled={deletingStatusId === st.id}
                              onClick={() => handleAdminDeleteStatus(st.id)}
                              aria-label={`Delete status by ${st.authorName}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{deletingStatusId === st.id ? 'Removing...' : 'Delete'}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'files' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <ImageIcon className="h-4 w-4 text-[#008069] dark:text-[#25d366]" />
                      <span>
                        Media & File Vault ({data?.files.length || 0} shown ·{' '}
                        {formatBytes(
                          (data?.files || []).reduce((acc, f) => acc + (f.size || 0), 0),
                        )}
                        )
                      </span>
                    </div>
                  </div>
                  {(data?.files || []).length === 0 ? (
                    <p className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
                      No uploaded media files stored in vault.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {(data?.files || []).map((f) => {
                        const owner = usersByUid[f.ownerUid];
                        const isImage = f.mimeType.startsWith('image/');
                        return (
                          <div
                            key={f.id}
                            className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              {isImage ? (
                                <img
                                  src={f.url}
                                  alt={f.originalName}
                                  className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                                  <FileText className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {f.originalName}
                                </p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 tabular-nums">
                                  {formatBytes(f.size)} · {f.mimeType} · Owner:{' '}
                                  {owner ? owner.nickname : f.ownerUid}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <a
                                href={f.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Open</span>
                              </a>
                              <button
                                type="button"
                                disabled={deletingFileId === f.id}
                                onClick={() => handleAdminDeleteFile(f.id, f.originalName)}
                                aria-label={`Delete file ${f.originalName}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>
                                  {deletingFileId === f.id ? 'Deleting...' : 'Delete'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'statuses' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <CircleDot className="h-4 w-4 text-[#008069] dark:text-[#25d366]" />
                      <span>Active Status Updates ({data?.statuses.length || 0})</span>
                    </div>
                  </div>
                  {(data?.statuses || []).length === 0 ? (
                    <p className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
                      No active 24h statuses right now.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {(data?.statuses || []).map((st) => (
                        <div
                          key={st.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <Avatar
                                  src={st.authorAvatar}
                                  name={st.authorName}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {st.authorName}
                                  </p>
                                  <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                                    {formatAdminTime(st.createdAt)} · {st.viewerIds.length} views
                                  </p>
                                </div>
                              </div>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {st.type}
                              </span>
                            </div>

                            {st.type === 'image' && st.mediaUrl ? (
                              <img
                                src={st.mediaUrl}
                                alt={st.text || st.authorName}
                                className="h-32 w-full rounded-lg border border-slate-200 object-cover dark:border-slate-800"
                              />
                            ) : st.type === 'video' && st.mediaUrl ? (
                              <video
                                src={st.mediaUrl}
                                controls
                                muted
                                className="h-32 w-full rounded-lg border border-slate-200 bg-black object-cover dark:border-slate-800"
                              />
                            ) : (
                              <div
                                className="flex h-24 items-center justify-center rounded-lg p-3 text-center text-xs font-medium text-white"
                                style={{ backgroundColor: st.bgColor || '#075e54' }}
                              >
                                <span className="line-clamp-3">{st.text || 'Text status'}</span>
                              </div>
                            )}

                            {st.text && st.type !== 'text' && (
                              <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                                {st.text}
                              </p>
                            )}
                            {st.music && (
                              <p className="truncate text-[11px] font-medium text-[#008069] dark:text-[#25d366]">
                                Track: {st.music.title} — {st.music.artist}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <span className="text-[10px] text-slate-400">
                              {st.privacy === 'friends' ? 'Friends only' : 'Everyone'}
                            </span>
                            <button
                              type="button"
                              disabled={deletingStatusId === st.id}
                              onClick={() => handleAdminDeleteStatus(st.id)}
                              aria-label={`Delete status by ${st.authorName}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{deletingStatusId === st.id ? 'Removing...' : 'Delete'}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'files' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <ImageIcon className="h-4 w-4 text-[#008069] dark:text-[#25d366]" />
                      <span>
                        Media & File Vault ({data?.files.length || 0} shown ·{' '}
                        {formatBytes(
                          (data?.files || []).reduce((acc, f) => acc + (f.size || 0), 0),
                        )}
                        )
                      </span>
                    </div>
                  </div>
                  {(data?.files || []).length === 0 ? (
                    <p className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
                      No uploaded media files stored in vault.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {(data?.files || []).map((f) => {
                        const owner = usersByUid[f.ownerUid];
                        const isImage = f.mimeType.startsWith('image/');
                        return (
                          <div
                            key={f.id}
                            className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              {isImage ? (
                                <img
                                  src={f.url}
                                  alt={f.originalName}
                                  className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                                  <FileText className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {f.originalName}
                                </p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 tabular-nums">
                                  {formatBytes(f.size)} · {f.mimeType} · Owner:{' '}
                                  {owner ? owner.nickname : f.ownerUid}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <a
                                href={f.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Open</span>
                              </a>
                              <button
                                type="button"
                                disabled={deletingFileId === f.id}
                                onClick={() => handleAdminDeleteFile(f.id, f.originalName)}
                                aria-label={`Delete file ${f.originalName}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>
                                  {deletingFileId === f.id ? 'Deleting...' : 'Delete'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'send' && (
                <form
                  onSubmit={handleSendAsSubmit}
                  className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-200 p-5 dark:border-slate-800"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Send Message to Any User (From Any Account ID)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Choose which user ID appears as the sender and select any target recipient.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-send-as"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Send As (Sender ID)
                      </label>
                      <select
                        id="admin-send-as"
                        value={sendAsUid}
                        onChange={(e) => setSendAsUid(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        {(data?.users || []).map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.uid === currentUid ? '★ Admin: ' : ''}
                            {u.nickname} {u.username ? `(@${u.username})` : ''} · {u.uniqueCode}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-recipient"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Recipient User
                      </label>
                      <select
                        id="admin-recipient"
                        value={recipientUid}
                        onChange={(e) => setRecipientUid(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        {(data?.users || []).map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.nickname} {u.username ? `(@${u.username})` : ''} · {u.uniqueCode}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-send-text"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Message
                    </label>
                    <textarea
                      id="admin-send-text"
                      rows={3}
                      required
                      maxLength={2000}
                      value={sendText}
                      onChange={(e) => setSendText(e.target.value)}
                      placeholder="Write your message..."
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setTab('chats')}
                      className="text-xs font-semibold text-[#008069] hover:underline dark:text-[#25d366]"
                    >
                      Open Stealth Chat View &rarr;
                    </button>
                    <button
                      type="submit"
                      disabled={sendingMsg || !recipientUid || !sendText.trim()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#008069] px-5 text-xs font-semibold text-white hover:bg-[#006d59] disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{sendingMsg ? 'Sending...' : 'Send Message'}</span>
                    </button>
                  </div>
                </form>
              )}

              {tab === 'reports' && (
                <div className="space-y-3">
                  {(data?.reports || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No abuse reports submitted.</p>
                  ) : (
                    data!.reports.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                      >
                        <div>
                          <p className="text-xs font-semibold">
                            Reason: {r.reason} · Status: {r.status}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Target: {r.targetUid} · Details: {r.details || 'None'}
                          </p>
                        </div>
                        <select
                          value={r.status}
                          onChange={async (e) => {
                            await adminUpdateReportStatus(
                              r.id,
                              e.target.value as 'open' | 'reviewed' | 'resolved',
                            );
                            await loadOverview();
                          }}
                          className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="open">Open</option>
                          <option value="reviewed">Reviewed</option>
                          <option value="resolved">Resolved</option>
                        </select>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'groups' && (
                <div className="space-y-3">
                  {(data?.groups || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No groups active yet.</p>
                  ) : (
                    data!.groups.map((g) => (
                      <div
                        key={g.conversationId}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-2.5">
                          <Users className="h-4 w-4 text-[#008069]" />
                          <div>
                            <p className="text-xs font-semibold">{g.groupName}</p>
                            <p className="text-[11px] text-slate-500">
                              {g.participantIds.length} members
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteGroup(g.conversationId);
                            await loadOverview();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove Group</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'announcements' && (
                <div className="space-y-5">
                  <form
                    onSubmit={handlePublishAnnouncement}
                    className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Megaphone className="h-4 w-4 text-[#008069]" />
                      <span>Publish Platform Announcement</span>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Announcement title"
                      className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <textarea
                      required
                      rows={2}
                      maxLength={600}
                      value={annMessage}
                      onChange={(e) => setAnnMessage(e.target.value)}
                      placeholder="Message visible across active Binary Messenger workspaces..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#008069] px-4 py-2 text-xs font-semibold text-white hover:bg-[#006d59]"
                    >
                      Broadcast Announcement
                    </button>
                  </form>

                  <div className="space-y-2">
                    {(data?.announcements || []).map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                      >
                        <div>
                          <p className="text-xs font-semibold">{a.title}</p>
                          <p className="text-xs text-slate-500">{a.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteAnnouncement(a.id);
                            await loadOverview();
                          }}
                          className="text-xs font-medium text-rose-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Interactive WhatsApp Album Gallery inside Stealth Chat View */}
      <AlbumGalleryModal
        open={Boolean(albumGalleryMsg && albumGalleryMsg.attachments?.length)}
        attachments={albumGalleryMsg?.attachments || []}
        senderName={
          albumGalleryMsg
            ? getDisplayName(convPeers[albumGalleryMsg.senderId], 'User')
            : 'Photos'
        }
        timestamp={albumGalleryMsg ? formatAdminTime(albumGalleryMsg.createdAt) : ''}
        caption={albumGalleryMsg?.text || undefined}
        onClose={() => setAlbumGalleryMsgId(null)}
        onExpandImage={(index) => {
          if (!albumGalleryMsg?.attachments) return;
          const items: MediaViewerItem[] = albumGalleryMsg.attachments.map((att, idx) => ({
            id: `${albumGalleryMsg.id}_${idx}`,
            messageId: albumGalleryMsg.id,
            fileName: att.fileName || `photo-${idx + 1}.jpg`,
            fileSize: att.fileSize,
            fileMime: att.fileMime || 'image/jpeg',
            fileUrl: att.fileUrl,
            caption: albumGalleryMsg.text || undefined,
            senderName: getDisplayName(convPeers[albumGalleryMsg.senderId], 'User'),
            senderAvatar: convPeers[albumGalleryMsg.senderId]?.avatarUrl,
            timestamp: formatAdminTime(albumGalleryMsg.createdAt),
          }));
          setMediaViewerState({ items, index });
        }}
      />

      {/* Fullscreen Media Viewer inside Stealth Chat View */}
      <WhatsAppMediaViewer
        items={mediaViewerState?.items || []}
        activeIndex={mediaViewerState ? mediaViewerState.index : null}
        onChangeIndex={(nextIdx) =>
          setMediaViewerState((prev) => (prev ? { ...prev, index: nextIdx } : null))
        }
        onClose={() => setMediaViewerState(null)}
      />
    </div>
  );
}
