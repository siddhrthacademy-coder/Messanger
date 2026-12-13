import { useState } from 'react';
import {
  BadgeCheck,
  Ban,
  Briefcase,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Info,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Store,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import type { BusinessCatalogItem, PresenceState, UserProfile } from '../types/chat';
import { formatCodeSpaced } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface PeerProfileModalProps {
  open: boolean;
  peer: UserProfile | null;
  currentUid: string;
  presence?: PresenceState;
  isFriend: boolean;
  isBlocked: boolean;
  onClose: () => void;
  onMessagePeer: (peer: UserProfile) => void;
  onAudioCall: (peer: UserProfile) => void;
  onVideoCall: (peer: UserProfile) => void;
  onToggleFriend: (peer: UserProfile, makeFriend: boolean) => Promise<void>;
  onToggleBlock: (peer: UserProfile, shouldBlock: boolean) => Promise<void>;
  onInquireCatalogItem?: (peer: UserProfile, item: BusinessCatalogItem) => void;
  onOpenChatInfo?: () => void;
}

function formatLastSeenShort(iso?: string | null): string {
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

export function PeerProfileModal({
  open,
  peer,
  currentUid,
  presence,
  isFriend,
  isBlocked,
  onClose,
  onMessagePeer,
  onAudioCall,
  onVideoCall,
  onToggleFriend,
  onToggleBlock,
  onInquireCatalogItem,
  onOpenChatInfo,
}: PeerProfileModalProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  if (!open || !peer) return null;

  const isOwn = peer.uid === currentUid;
  const isOnline = Boolean(presence?.online);

  const handleCopyCode = () => {
    if (!peer.uniqueCode) return;
    navigator.clipboard?.writeText(peer.uniqueCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Profile card for ${peer.nickname}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111b21]">
        {/* WhatsApp Emerald Profile Banner */}
        <div className="relative bg-[#008069] px-5 pt-4 pb-14 text-white dark:bg-[#202c33]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {peer.businessProfile?.enabled ? (
                <Briefcase className="h-4 w-4 text-emerald-200" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-emerald-200" />
              )}
              <span className="text-xs font-semibold tracking-wide uppercase">
                {peer.businessProfile?.enabled ? 'Business Account' : 'Contact Profile'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close contact profile"
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/90 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Overlapping Profile Avatar */}
        <div className="relative -mt-11 px-5 pb-5">
          <div className="flex items-end justify-between gap-3">
            <div className="relative inline-block rounded-full bg-white p-1 shadow-md dark:bg-[#111b21]">
              <Avatar src={peer.avatarUrl} name={peer.nickname} size="xl" />
              {isOnline && (
                <span
                  aria-label="Online"
                  className="absolute right-1.5 bottom-1.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-[#25d366] dark:border-[#111b21]"
                />
              )}
            </div>
            {!isOwn && (
              <div className="flex items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    onMessagePeer(peer);
                    onClose();
                  }}
                  aria-label={`Message ${peer.nickname}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#008069] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#006d59]"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Message</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAudioCall(peer);
                    onClose();
                  }}
                  aria-label={`Audio call ${peer.nickname}`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#008069] hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-[#00a884]"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onVideoCall(peer);
                    onClose();
                  }}
                  aria-label={`Video call ${peer.nickname}`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#008069] hover:bg-slate-100 dark:border-slate-700 dark:bg-[#202c33] dark:text-[#00a884]"
                >
                  <Video className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Profile Identity Details */}
          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                {peer.businessProfile?.enabled && peer.businessProfile.businessName
                  ? peer.businessProfile.businessName
                  : peer.nickname}
              </h2>
              {peer.businessProfile?.enabled && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#d9fdd3] px-2 py-0.5 text-[11px] font-semibold text-[#008069] dark:bg-[#005c4b] dark:text-[#d9fdd3]">
                  {peer.businessProfile.verified && <BadgeCheck className="h-3.5 w-3.5" />}
                  {peer.businessProfile.verified ? 'Verified Business' : 'Business'}
                </span>
              )}
              {peer.username && (
                <span className="font-mono text-xs font-medium text-[#008069] dark:text-[#00a884]">
                  @{peer.username}
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{isOnline ? 'Online' : formatLastSeenShort(presence?.lastSeen)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                {peer.privacy === 'public' ? (
                  <>
                    <Globe className="h-3.5 w-3.5 text-[#008069] dark:text-[#00a884]" />
                    Public ID (Direct Chat)
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Private ID (Request Required)
                  </>
                )}
              </span>
            </div>
          </div>

          {/* 10-Digit Permanent Unique Code */}
          {peer.uniqueCode && (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#202c33]">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  10-Digit Unique ID
                </p>
                <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatCodeSpaced(peer.uniqueCode)}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                aria-label="Copy contact 10-digit code"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111b21] dark:text-slate-200"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#008069]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Bio / About */}
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#202c33]">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              About &amp; Bio
            </p>
            <p className="mt-0.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {peer.bio?.trim() || 'Hey there! Using Binary Messenger.'}
            </p>
          </div>

          {/* Business Details & Catalog */}
          {peer.businessProfile?.enabled && (
            <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-[#202c33]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#008069] dark:text-[#00a884]">
                  {peer.businessProfile.category || 'Business Profile'}
                </span>
                {peer.businessProfile.awayMode && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Away Right Now
                  </span>
                )}
              </div>
              {peer.businessProfile.description && (
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {peer.businessProfile.description}
                </p>
              )}
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {peer.businessProfile.hours && (
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span>{peer.businessProfile.hours}</span>
                  </p>
                )}
                {peer.businessProfile.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span>{peer.businessProfile.address}</span>
                  </p>
                )}
                {peer.businessProfile.businessEmail && (
                  <p className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span className="truncate">{peer.businessProfile.businessEmail}</span>
                  </p>
                )}
                {peer.businessProfile.website && (
                  <a
                    href={
                      /^https?:\/\//i.test(peer.businessProfile.website)
                        ? peer.businessProfile.website
                        : `https://${peer.businessProfile.website}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-[#008069] hover:underline dark:text-[#00a884]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{peer.businessProfile.website}</span>
                  </a>
                )}
              </div>

              {peer.businessProfile.catalog.length > 0 && (
                <div className="border-t border-slate-200 pt-2.5 dark:border-slate-700">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Catalog ({peer.businessProfile.catalog.length})
                  </p>
                  <div className="space-y-2">
                    {peer.businessProfile.catalog.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#111b21]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              className="h-9 w-9 shrink-0 rounded-md object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800">
                              <Store className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <p className="font-mono text-[11px] font-medium text-[#008069] dark:text-[#00a884]">
                              {item.currency} {item.price}
                              {item.inStock === false ? ' · Out of stock' : ''}
                            </p>
                          </div>
                        </div>
                        {!isOwn && onInquireCatalogItem && (
                          <button
                            type="button"
                            onClick={() => {
                              onInquireCatalogItem(peer, item);
                              onClose();
                            }}
                            className="shrink-0 rounded-lg bg-[#008069] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#006d59]"
                          >
                            Inquire
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Business Details & Catalog */}
          {peer.businessProfile?.enabled && (
            <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-[#202c33]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#008069] dark:text-[#00a884]">
                  {peer.businessProfile.category || 'Business Profile'}
                </span>
                {peer.businessProfile.awayMode && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Away Right Now
                  </span>
                )}
              </div>
              {peer.businessProfile.description && (
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {peer.businessProfile.description}
                </p>
              )}
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {peer.businessProfile.hours && (
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span>{peer.businessProfile.hours}</span>
                  </p>
                )}
                {peer.businessProfile.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span>{peer.businessProfile.address}</span>
                  </p>
                )}
                {peer.businessProfile.businessEmail && (
                  <p className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    <span className="truncate">{peer.businessProfile.businessEmail}</span>
                  </p>
                )}
                {peer.businessProfile.website && (
                  <a
                    href={
                      /^https?:\/\//i.test(peer.businessProfile.website)
                        ? peer.businessProfile.website
                        : `https://${peer.businessProfile.website}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-[#008069] hover:underline dark:text-[#00a884]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{peer.businessProfile.website}</span>
                  </a>
                )}
              </div>

              {peer.businessProfile.catalog.length > 0 && (
                <div className="border-t border-slate-200 pt-2.5 dark:border-slate-700">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Catalog ({peer.businessProfile.catalog.length})
                  </p>
                  <div className="space-y-2">
                    {peer.businessProfile.catalog.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#111b21]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              className="h-9 w-9 shrink-0 rounded-md object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800">
                              <Store className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <p className="font-mono text-[11px] font-medium text-[#008069] dark:text-[#00a884]">
                              {item.currency} {item.price}
                              {item.inStock === false ? ' · Out of stock' : ''}
                            </p>
                          </div>
                        </div>
                        {!isOwn && onInquireCatalogItem && (
                          <button
                            type="button"
                            onClick={() => {
                              onInquireCatalogItem(peer, item);
                              onClose();
                            }}
                            className="shrink-0 rounded-lg bg-[#008069] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#006d59]"
                          >
                            Inquire
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Secondary Actions */}
          {!isOwn && (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyAction === 'friend'}
                onClick={async () => {
                  setBusyAction('friend');
                  try {
                    await onToggleFriend(peer, !isFriend);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-200"
              >
                {isFriend ? (
                  <>
                    <UserMinus className="h-3.5 w-3.5" />
                    <span>Remove Friend</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3.5 w-3.5 text-[#008069] dark:text-[#00a884]" />
                    <span>Add Friend</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busyAction === 'block'}
                onClick={async () => {
                  setBusyAction('block');
                  try {
                    await onToggleBlock(peer, !isBlocked);
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/50 dark:bg-[#202c33] dark:text-rose-400"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>{isBlocked ? 'Unblock User' : 'Block User'}</span>
              </button>
            </div>
          )}

          {onOpenChatInfo && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenChatInfo();
              }}
              className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-[#202c33]"
            >
              <Info className="h-3.5 w-3.5" />
              <span>View Shared Media, Docs &amp; Call History</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
