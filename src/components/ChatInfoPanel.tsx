import React, { useState } from 'react';
import {
  Archive,
  BadgeCheck,
  Ban,
  BellOff,
  Briefcase,
  Check,
  Clock,
  Copy,
  FileText,
  Flag,
  Heart,
  Image as ImageIcon,
  LogOut,
  Phone,
  Pin,
  Play,
  Shield,
  Store,
  Tag,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  BusinessCatalogItem,
  CallSession,
  ChatMessage,
  Conversation,
  UserProfile,
} from '../types/chat';
import { CHAT_LABEL_PRESETS } from '../utils/businessLogic';
import { categorizeFile, formatCodeSpaced, formatDuration } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface ChatInfoPanelProps {
  open: boolean;
  conversation: Conversation;
  peer: UserProfile | null;
  peers: Record<string, UserProfile>;
  currentUid: string;
  messages: ChatMessage[];
  calls: CallSession[];
  isFriend: boolean;
  isBlockedByMe: boolean;
  onClose: () => void;
  onToggleMeta: (patch: {
    pinned?: boolean;
    archived?: boolean;
    muted?: boolean;
    favorited?: boolean;
    disappearingHours?: number;
    labels?: string[];
  }) => Promise<void>;
  onAddFriend: (uid: string) => Promise<void>;
  onRemoveFriend: (uid: string) => Promise<void>;
  onToggleBlock: (uid: string, shouldBlock: boolean) => Promise<void>;
  onReportUser: (targetUid: string, reason: string, details: string) => Promise<void>;
  onManageGroup: (payload: Record<string, unknown>) => Promise<void>;
  onOpenMediaItem?: (msgId: string) => void;
  onInquireCatalogItem?: (peer: UserProfile, item: BusinessCatalogItem) => void;
}

export function ChatInfoPanel({
  open,
  conversation,
  peer,
  peers,
  currentUid,
  messages,
  calls,
  isFriend,
  isBlockedByMe,
  onClose,
  onToggleMeta,
  onAddFriend,
  onRemoveFriend,
  onToggleBlock,
  onReportUser,
  onManageGroup,
  onOpenMediaItem,
  onInquireCatalogItem,
}: ChatInfoPanelProps) {
  const [tab, setTab] = useState<'info' | 'media' | 'docs' | 'calls'>('info');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [addMemberUid, setAddMemberUid] = useState('');

  if (!open) return null;

  const isPinned = Boolean(conversation.pinnedBy?.includes(currentUid));
  const isArchived = Boolean(conversation.archivedBy?.includes(currentUid));
  const isMuted = Boolean(conversation.mutedBy?.includes(currentUid));
  const isFavorited = Boolean(conversation.favoritedBy?.includes(currentUid));
  const activeLabels = conversation.labelsByUser?.[currentUid] || [];
  const isGroup = Boolean(conversation.isGroup);
  const isGroupAdmin = Boolean(conversation.groupAdminIds?.includes(currentUid));
  const isGroupMod = isGroupAdmin || Boolean(conversation.groupModeratorIds?.includes(currentUid));

  const mediaMessages = messages.filter((m) => {
    if (m.type !== 'file' || !m.fileUrl) return false;
    const cat = categorizeFile(m.fileMime || '', m.fileName || '');
    return cat === 'image' || cat === 'video';
  });

  const docMessages = messages.filter((m) => {
    if (m.type !== 'file' || !m.fileUrl) return false;
    const cat = categorizeFile(m.fileMime || '', m.fileName || '');
    return cat !== 'image' && cat !== 'video';
  });

  const convCalls = calls.filter((c) => c.conversationId === conversation.conversationId);

  const handleCopyInvite = () => {
    if (!conversation.inviteCode) return;
    const link = `${window.location.origin}/?invite=${conversation.inviteCode}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = isGroup ? conversation.requesterId : peer?.uid || '';
    if (!target) return;
    await onReportUser(target, reportReason, reportDetails);
    setReportSent(true);
    setReportDetails('');
    setTimeout(() => {
      setReportSent(false);
      setReportOpen(false);
    }, 1200);
  };

  return (
    <aside
      aria-label="Chat information"
      className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-slate-200 bg-white sm:w-80 lg:static dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {isGroup ? 'Group Info' : 'Chat Info'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close info panel"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950">
        {(
          [
            ['info', 'Info'],
            ['media', `Media (${mediaMessages.length})`],
            ['docs', `Docs (${docMessages.length})`],
            ['calls', `Calls (${convCalls.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
              tab === key
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'info' && (
          <div className="space-y-5">
            {/* Identity Summary */}
            <div className="flex flex-col items-center text-center">
              <Avatar
                src={isGroup ? conversation.groupAvatar : peer?.avatarUrl}
                name={isGroup ? conversation.groupName || 'Group' : peer?.nickname || 'Binary Messenger User'}
                size="xl"
              />
              <h3 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {isGroup ? conversation.groupName : peer?.nickname || 'Binary Messenger User'}
              </h3>
              {!isGroup && peer?.uniqueCode && (
                <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {formatCodeSpaced(peer.uniqueCode)}
                  {peer.username ? ` · @${peer.username}` : ''}
                </p>
              )}
              {(isGroup ? conversation.groupDescription : peer?.bio) && (
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {isGroup ? conversation.groupDescription : peer?.bio}
                </p>
              )}
            </div>

            {/* Quick Folder Toggles */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onToggleMeta({ pinned: !isPinned })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium ${
                  isPinned
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300'
                    : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                <span>{isPinned ? 'Pinned' : 'Pin Chat'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleMeta({ favorited: !isFavorited })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium ${
                  isFavorited
                    ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                <span>{isFavorited ? 'Favorited' : 'Favorite'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleMeta({ muted: !isMuted })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium ${
                  isMuted
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <BellOff className="h-3.5 w-3.5" />
                <span>{isMuted ? 'Muted' : 'Mute'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleMeta({ archived: !isArchived })}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium ${
                  isArchived
                    ? 'border-slate-800 bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                    : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Archive className="h-3.5 w-3.5" />
                <span>{isArchived ? 'Unarchive' : 'Archive'}</span>
              </button>
            </div>

            {/* Disappearing Messages */}
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>Disappearing Messages</span>
                </div>
                <select
                  aria-label="Disappearing message duration"
                  value={conversation.disappearingHours || 0}
                  onChange={(e) =>
                    onToggleMeta({ disappearingHours: Number(e.target.value) })
                  }
                  className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value={0}>Off</option>
                  <option value={24}>24 hours</option>
                  <option value={168}>7 days</option>
                  <option value={720}>30 days</option>
                </select>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                New messages expire automatically after the chosen time. Note: screenshots or external saves cannot be prevented.
              </p>
            </div>

            {/* Per-User Chat Labels */}
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Tag className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                <span>Chat Labels</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CHAT_LABEL_PRESETS.map((preset) => {
                  const selected = activeLabels.includes(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const next = selected
                          ? activeLabels.filter((id) => id !== preset.id)
                          : [...activeLabels, preset.id];
                        onToggleMeta({ labels: next });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? preset.badgeClass
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${preset.dotClass}`} />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Business Profile & Quick Catalog */}
            {!isGroup && peer?.businessProfile?.enabled && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Briefcase className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>{peer.businessProfile.businessName || peer.nickname}</span>
                  </div>
                  {peer.businessProfile.verified && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {peer.businessProfile.category}
                  {peer.businessProfile.hours ? ` · ${peer.businessProfile.hours}` : ''}
                </p>
                {peer.businessProfile.catalog.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {peer.businessProfile.catalog.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Store className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {item.currency} {item.price}
                            </p>
                          </div>
                        </div>
                        {onInquireCatalogItem && (
                          <button
                            type="button"
                            onClick={() => onInquireCatalogItem(peer, item)}
                            className="shrink-0 rounded-md bg-teal-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-teal-800"
                          >
                            Inquire
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Per-User Chat Labels */}
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Tag className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                <span>Chat Labels</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CHAT_LABEL_PRESETS.map((preset) => {
                  const selected = activeLabels.includes(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const next = selected
                          ? activeLabels.filter((id) => id !== preset.id)
                          : [...activeLabels, preset.id];
                        onToggleMeta({ labels: next });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? preset.badgeClass
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${preset.dotClass}`} />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Business Profile & Quick Catalog */}
            {!isGroup && peer?.businessProfile?.enabled && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Briefcase className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>{peer.businessProfile.businessName || peer.nickname}</span>
                  </div>
                  {peer.businessProfile.verified && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {peer.businessProfile.category}
                  {peer.businessProfile.hours ? ` · ${peer.businessProfile.hours}` : ''}
                </p>
                {peer.businessProfile.catalog.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {peer.businessProfile.catalog.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Store className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {item.currency} {item.price}
                            </p>
                          </div>
                        </div>
                        {onInquireCatalogItem && (
                          <button
                            type="button"
                            onClick={() => onInquireCatalogItem(peer, item)}
                            className="shrink-0 rounded-md bg-teal-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-teal-800"
                          >
                            Inquire
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 1:1 Actions */}
            {!isGroup && peer && (
              <div className="space-y-2">
                {isFriend ? (
                  <button
                    type="button"
                    onClick={() => onRemoveFriend(peer.uid)}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    <span>Remove Friend</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAddFriend(peer.uid)}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50/50 text-xs font-semibold text-teal-800 hover:bg-teal-100/70 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-300"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add Friend</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleBlock(peer.uid, !isBlockedByMe)}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{isBlockedByMe ? 'Unblock User' : 'Block User'}</span>
                </button>
              </div>
            )}

            {/* Group Management */}
            {isGroup && (
              <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                {conversation.inviteCode && (
                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Group Invite Link</span>
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400"
                      >
                        {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedInvite ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11px] text-slate-500">
                      ?invite={conversation.inviteCode}
                    </p>
                  </div>
                )}

                <div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Members ({conversation.participantIds.length})
                  </span>
                  <div className="mt-2 space-y-2">
                    {conversation.participantIds.map((uid) => {
                      const m = peers[uid];
                      const roleLabel = conversation.groupAdminIds?.includes(uid)
                        ? 'Admin'
                        : conversation.groupModeratorIds?.includes(uid)
                          ? 'Mod'
                          : '';
                      return (
                        <div key={uid} className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Avatar src={m?.avatarUrl} name={m?.nickname || 'User'} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium">
                                {uid === currentUid ? 'You' : m?.nickname || uid}
                              </p>
                              {roleLabel && (
                                <p className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                                  {roleLabel}
                                </p>
                              )}
                            </div>
                          </div>
                          {isGroupMod && uid !== currentUid && (
                            <div className="flex items-center gap-1">
                              {isGroupAdmin && (
                                <button
                                  type="button"
                                  title="Toggle moderator"
                                  onClick={() =>
                                    onManageGroup({
                                      action: conversation.groupModeratorIds?.includes(uid)
                                        ? 'demoteModerator'
                                        : 'promoteModerator',
                                      targetUid: uid,
                                    })
                                  }
                                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Shield className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Remove member"
                                onClick={() =>
                                  onManageGroup({ action: 'removeMember', targetUid: uid })
                                }
                                className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {isGroupMod && Object.values(peers).some((p) => !conversation.participantIds.includes(p.uid)) && (
                    <div className="mt-3 flex items-center gap-1.5">
                      <select
                        value={addMemberUid}
                        onChange={(e) => setAddMemberUid(e.target.value)}
                        className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="">Add contact to group...</option>
                        {Object.values(peers)
                          .filter((p) => !conversation.participantIds.includes(p.uid))
                          .map((p) => (
                            <option key={p.uid} value={p.uid}>
                              {p.nickname}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!addMemberUid}
                        onClick={async () => {
                          if (!addMemberUid) return;
                          await onManageGroup({
                            action: 'addMembers',
                            memberUids: [addMemberUid],
                          });
                          setAddMemberUid('');
                        }}
                        className="h-8 rounded-lg bg-teal-700 px-3 text-xs font-medium text-white disabled:opacity-50"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onManageGroup({ action: 'leave' })}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Leave Group</span>
                </button>
              </div>
            )}

            {/* Report */}
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              {!reportOpen ? (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-600"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Report {isGroup ? 'Group' : 'User'}</span>
                </button>
              ) : (
                <form onSubmit={handleReportSubmit} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-xs font-semibold">Submit Abuse Report</p>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Spam or harassment">Spam or harassment</option>
                    <option value="Inappropriate media">Inappropriate media</option>
                    <option value="Impersonation or scam">Impersonation or scam</option>
                  </select>
                  <textarea
                    rows={2}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Additional context (optional)..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReportOpen(false)}
                      className="text-xs text-slate-500"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      {reportSent ? 'Reported' : 'Submit'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {tab === 'media' && (
          <div className="grid grid-cols-2 gap-2">
            {mediaMessages.length === 0 ? (
              <div className="col-span-2 py-10 text-center text-xs text-slate-500">
                <ImageIcon className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                No shared photos or videos yet.
              </div>
            ) : (
              mediaMessages.flatMap((m) => {
                const items =
                  m.attachments && m.attachments.length >= 2
                    ? m.attachments.map((att, idx) => ({
                        key: `${m.id}::${idx}`,
                        targetId: `${m.id}::${idx}`,
                        url: att.fileUrl,
                        name: att.fileName,
                        mime: att.fileMime || '',
                      }))
                    : [
                        {
                          key: m.id,
                          targetId: m.id,
                          url: m.fileUrl!,
                          name: m.fileName || 'Shared media',
                          mime: m.fileMime || '',
                        },
                      ];

                return items.map((item) => {
                  const isVideo = Boolean(
                    item.mime.startsWith('video/') ||
                      categorizeFile(item.mime, item.name) === 'video',
                  );
                  const thumbContent = isVideo ? (
                    <div className="relative h-24 w-full bg-black">
                      <video
                        src={`${item.url}#t=0.1`}
                        preload="metadata"
                        muted
                        playsInline
                        className="h-24 w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white">
                          <Play className="ml-0.5 h-3.5 w-3.5 fill-white" />
                        </span>
                      </span>
                    </div>
                  ) : (
                    <img
                      src={item.url}
                      alt={item.name}
                      className="h-24 w-full object-cover"
                    />
                  );

                  return onOpenMediaItem ? (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onOpenMediaItem(item.targetId)}
                      aria-label={`Open ${item.name}`}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 transition-opacity hover:opacity-90 dark:border-slate-800 dark:bg-slate-950"
                    >
                      {thumbContent}
                    </button>
                  ) : (
                    <a
                      key={item.key}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
                    >
                      {thumbContent}
                    </a>
                  );
                });
              })
            )}
          </div>
        )}

        {tab === 'docs' && (
          <div className="space-y-2">
            {docMessages.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                <FileText className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                No shared documents or files yet.
              </div>
            ) : (
              docMessages.map((m) =>
                onOpenMediaItem && !m.fileUrl?.startsWith('#') ? (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onOpenMediaItem(m.id)}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 p-2.5 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                    <span className="truncate font-medium">{m.fileName}</span>
                  </button>
                ) : (
                  <a
                    key={m.id}
                    href={m.fileUrl?.startsWith('#') ? undefined : `${m.fileUrl}?download=1`}
                    download={m.fileName}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-2.5 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                    <span className="truncate font-medium">{m.fileName}</span>
                  </a>
                ),
              )
            )}
          </div>
        )}

        {tab === 'calls' && (
          <div className="space-y-2">
            {convCalls.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                <Phone className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                No call logs in this conversation yet.
              </div>
            ) : (
              convCalls.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div>
                    <p className="font-semibold capitalize">
                      {c.mode} call ·{' '}
                      <span
                        className={
                          c.status === 'missed' || c.status === 'declined'
                            ? 'text-rose-600'
                            : 'text-teal-700 dark:text-teal-400'
                        }
                      >
                        {c.status}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {typeof c.createdAt === 'string'
                        ? new Date(c.createdAt).toLocaleString()
                        : 'Recent'}
                    </p>
                  </div>
                  {typeof c.durationSec === 'number' && c.durationSec > 0 && (
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatDuration(c.durationSec)}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
