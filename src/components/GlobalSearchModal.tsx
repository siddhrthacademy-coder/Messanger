import { useEffect, useState } from 'react';
import {
  FileText,
  Globe,
  Lock,
  MessageSquare,
  Search,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { DEMO_DIRECTORY } from '../data/demoSeed';
import { lookupDirectoryExact, searchDirectoryUsers } from '../services/relayApi';
import type {
  ChatMessage,
  CodeDirectoryEntry,
  Conversation,
  UserProfile,
} from '../types/chat';
import {
  classifyDirectoryQuery,
  formatCodeSpaced,
  getDisplayName,
  strictSearchDirectoryEntries,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface GlobalSearchModalProps {
  open: boolean;
  isDemoMode?: boolean;
  conversations: Conversation[];
  messagesByConv: Record<string, ChatMessage[]>;
  peers: Record<string, UserProfile>;
  currentUid: string;
  onClose: () => void;
  onSelectConversation: (convId: string, highlightMsgId?: string) => void;
  onOpenFindByCode: (prefill: string) => void;
  onOpenProfile?: (uid: string) => void;
  onStartChatWithEntry?: (entry: CodeDirectoryEntry) => Promise<void>;
}

export function GlobalSearchModal({
  open,
  isDemoMode = false,
  conversations,
  messagesByConv,
  peers,
  currentUid,
  onClose,
  onSelectConversation,
  onOpenFindByCode,
  onOpenProfile,
  onStartChatWithEntry,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'people' | 'messages' | 'files' | 'starred' | 'groups' | 'contacts'
  >('all');
  const [directoryMatches, setDirectoryMatches] = useState<CodeDirectoryEntry[]>([]);
  const [searchingDirectory, setSearchingDirectory] = useState(false);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const classified = classifyDirectoryQuery(trimmed);
    if (classified.mode === 'partial_code') {
      setDirectoryMatches([]);
      setSearchingDirectory(false);
      return;
    }
    if (!trimmed && typeFilter !== 'people') {
      setDirectoryMatches([]);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearchingDirectory(true);
      try {
        if (isDemoMode) {
          const list = strictSearchDirectoryEntries(
            Object.values(DEMO_DIRECTORY),
            trimmed,
            currentUid,
            15,
          );
          if (active) setDirectoryMatches(list);
        } else if (classified.mode === 'full_code') {
          const [exactEntry, list] = await Promise.all([
            lookupDirectoryExact({ code: classified.digits }).catch(() => null),
            searchDirectoryUsers(trimmed, currentUid).catch(() => []),
          ]);
          const merged = new Map<string, CodeDirectoryEntry>();
          list.forEach((item) => {
            if (item.uid !== currentUid) merged.set(item.uid, item);
          });
          if (exactEntry && exactEntry.uid !== currentUid) {
            merged.set(exactEntry.uid, exactEntry);
          }
          if (active) setDirectoryMatches(Array.from(merged.values()));
        } else {
          const list = await searchDirectoryUsers(trimmed, currentUid);
          if (active) setDirectoryMatches(list);
        }
      } catch {
        if (active) setDirectoryMatches([]);
      } finally {
        if (active) setSearchingDirectory(false);
      }
    }, 160);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, typeFilter, isDemoMode, currentUid]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const digitsQ = query.replace(/\D/g, '');
  const textQ = q.replace(/^@+/, '');

  const matchingGroups =
    typeFilter === 'all' || typeFilter === 'groups'
      ? conversations.filter((c) => {
          if (!c.isGroup) return false;
          if (!q) return true;
          return (c.groupName || '').toLowerCase().includes(q);
        })
      : [];

  const matchingMessages: {
    convId: string;
    convTitle: string;
    senderLabel: string;
    msg: ChatMessage;
  }[] = [];

  if (
    typeFilter === 'starred' ||
    (q && (typeFilter === 'all' || typeFilter === 'messages' || typeFilter === 'files'))
  ) {
    conversations.forEach((conv) => {
      const msgs = messagesByConv[conv.conversationId] || [];
      const peerUid = conv.participantIds.find((p) => p !== currentUid) || '';
      const peer = peers[peerUid];
      const convTitle = conv.isGroup
        ? conv.groupName || 'Group'
        : getDisplayName(peer, 'Chat');

      msgs.forEach((m) => {
        if (m.deletedForEveryone) return;
        if (typeFilter === 'files' && m.type !== 'file' && m.type !== 'voice') return;
        if (typeFilter === 'starred' && !m.starredBy?.includes(currentUid)) return;
        const textMatch = !q || (m.text || '').toLowerCase().includes(q);
        const fileMatch = !q || (m.fileName || '').toLowerCase().includes(q);
        if (textMatch || fileMatch) {
          const senderPeer = peers[m.senderId];
          const senderLabel =
            m.senderId === currentUid
              ? 'You'
              : getDisplayName(senderPeer, 'Contact');
          matchingMessages.push({
            convId: conv.conversationId,
            convTitle,
            senderLabel,
            msg: m,
          });
        }
      });
    });
  }

  const matchingContacts =
    typeFilter === 'all' || typeFilter === 'contacts'
      ? Object.values(peers).filter(
          (p) =>
            !q ||
            (digitsQ && p.uniqueCode.includes(digitsQ)) ||
            (textQ && p.nickname.toLowerCase().includes(textQ)) ||
            (textQ && (p.username || '').toLowerCase().includes(textQ)),
        )
      : [];

  const showDirectoryResults = typeFilter === 'all' || typeFilter === 'people';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111b21]">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 text-[#008069] dark:text-[#00a884]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people by 10-digit code / @username, messages, files..."
            className="h-9 flex-1 bg-transparent text-sm text-slate-900 outline-none dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close global search"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#202c33]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-[#202c33]">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['all', 'All'],
                ['people', 'Directory'],
                ['messages', 'Messages'],
                ['files', 'Media & Docs'],
                ['starred', 'Starred'],
                ['groups', 'Groups'],
                ['contacts', 'Contacts'],
              ] as const
            ).map(([fId, label]) => (
              <button
                key={fId}
                type="button"
                onClick={() => setTypeFilter(fId)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  typeFilter === fId
                    ? 'bg-[#008069] text-white'
                    : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-[#111b21]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFindByCode(query.trim());
            }}
            className="text-xs font-semibold text-[#008069] hover:underline dark:text-[#00a884]"
          >
            Full Directory &rarr;
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {showDirectoryResults && (directoryMatches.length > 0 || searchingDirectory) && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#008069] dark:text-[#00a884]">
                <UserPlus className="h-3.5 w-3.5" />
                <span>
                  {searchingDirectory
                    ? 'Searching User Database...'
                    : `People Suggestions (${directoryMatches.length})`}
                </span>
              </p>
              <div className="space-y-1.5">
                {directoryMatches.map((entry) => (
                  <div
                    key={entry.uid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-[#202c33]"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        if (onStartChatWithEntry) {
                          await onStartChatWithEntry(entry);
                          onClose();
                        } else {
                          onClose();
                          onOpenFindByCode(entry.code);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <Avatar src={entry.avatarUrl} name={entry.nickname} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {entry.nickname}
                          </p>
                          {entry.username && (
                            <span className="font-mono text-[11px] text-[#008069] dark:text-[#00a884]">
                              @{entry.username}
                            </span>
                          )}
                        </div>
                        <p className="flex items-center gap-1.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{formatCodeSpaced(entry.code)}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 font-sans">
                            {entry.privacy === 'public' ? (
                              <>
                                <Globe className="h-3 w-3 text-[#008069]" />
                                Public
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3 text-amber-500" />
                                Private
                              </>
                            )}
                          </span>
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (onStartChatWithEntry) {
                          await onStartChatWithEntry(entry);
                          onClose();
                        } else {
                          onClose();
                          onOpenFindByCode(entry.code);
                        }
                      }}
                      className="shrink-0 rounded-lg bg-[#008069] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#006d59]"
                    >
                      {entry.privacy === 'public' ? 'Chat' : 'Request'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {matchingGroups.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Groups
              </p>
              <div className="space-y-1">
                {matchingGroups.map((g) => (
                  <button
                    key={g.conversationId}
                    type="button"
                    onClick={() => {
                      onSelectConversation(g.conversationId);
                      onClose();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-[#202c33]"
                  >
                    <Users className="h-4 w-4 text-[#008069] dark:text-[#00a884]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{g.groupName}</p>
                      <p className="text-[11px] text-slate-500">
                        {g.participantIds.length} members
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingMessages.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {typeFilter === 'starred' ? 'Starred Messages' : 'Messages & Shared Media'} ({matchingMessages.length})
              </p>
              <div className="space-y-1">
                {matchingMessages.slice(0, 35).map(({ convId, convTitle, senderLabel, msg }) => (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      onSelectConversation(convId, msg.id);
                      onClose();
                    }}
                    className="flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-[#202c33]"
                  >
                    {msg.starredBy?.includes(currentUid) ? (
                      <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
                    ) : msg.type === 'file' ? (
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#008069] dark:text-[#00a884]" />
                    ) : (
                      <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {convTitle} · <span className="font-normal text-slate-500">{senderLabel}</span>
                        </p>
                      </div>
                      <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                        {msg.fileName || msg.text}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingContacts.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Contacts &amp; Profiles
              </p>
              <div className="space-y-1">
                {matchingContacts.slice(0, 12).map((p) => (
                  <div
                    key={p.uid}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 hover:bg-slate-100 dark:hover:bg-[#202c33]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenProfile) {
                          onClose();
                          onOpenProfile(p.uid);
                        } else {
                          onClose();
                          onOpenFindByCode(p.uniqueCode);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <Avatar src={p.avatarUrl} name={p.nickname} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {p.nickname}{' '}
                          {p.username && (
                            <span className="font-mono text-[#008069] dark:text-[#00a884]">
                              @{p.username}
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {formatCodeSpaced(p.uniqueCode)} · {p.bio || p.privacy}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenFindByCode(p.uniqueCode);
                      }}
                      className="shrink-0 rounded-lg bg-[#008069]/10 px-2.5 py-1 text-[11px] font-semibold text-[#008069] dark:text-[#00a884]"
                    >
                      Connect
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {directoryMatches.length === 0 &&
            !searchingDirectory &&
            matchingGroups.length === 0 &&
            matchingMessages.length === 0 &&
            matchingContacts.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {typeFilter === 'starred'
                  ? 'No starred messages yet. Star any message inside a chat to find it quickly here.'
                  : q
                    ? 'No matches found. Try another 10-digit code, @username, or keyword.'
                    : 'Type to search people by 10-digit code / @username, messages, media, or groups.'}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
