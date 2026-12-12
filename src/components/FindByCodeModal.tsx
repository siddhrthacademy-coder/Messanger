import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Globe,
  Loader2,
  Lock,
  MessageSquarePlus,
  QrCode,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import type { CodeDirectoryEntry } from '../types/chat';
import { DEMO_DIRECTORY } from '../data/demoSeed';
import { lookupUserByCode } from '../services/chatSupabase';
import {
  lookupDirectoryExact,
  searchDirectoryUsers,
} from '../services/relayApi';
import {
  classifyDirectoryQuery,
  formatCodeSpaced,
  isValidUniqueCode,
  strictSearchDirectoryEntries,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface FindByCodeModalProps {
  open: boolean;
  currentUid: string;
  isDemoMode: boolean;
  initialSearchCode?: string;
  friendUids: Set<string>;
  onClose: () => void;
  onOpenQrScanner: () => void;
  onStartChat: (target: CodeDirectoryEntry) => Promise<void>;
  onAddFriend: (target: CodeDirectoryEntry) => Promise<void>;
  onInspectProfile?: (entry: CodeDirectoryEntry) => void;
}

export function FindByCodeModal({
  open,
  currentUid,
  isDemoMode,
  initialSearchCode = '',
  friendUids,
  onClose,
  onOpenQrScanner,
  onStartChat,
  onAddFriend,
  onInspectProfile,
}: FindByCodeModalProps) {
  const [queryInput, setQueryInput] = useState(initialSearchCode);
  const [searching, setSearching] = useState(false);
  const [startingUid, setStartingUid] = useState<string | null>(null);
  const [friendSentUids, setFriendSentUids] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<CodeDirectoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const searchSeqRef = useRef(0);

  const classifiedQuery = classifyDirectoryQuery(queryInput);

  const runLiveSearch = useCallback(
    async (rawQuery: string, exactFallback = false) => {
      const seq = ++searchSeqRef.current;
      const clean = rawQuery.trim();
      const classified = classifyDirectoryQuery(clean);
      setError(null);

      // Strict search rule: numeric code < 10 digits produces NO suggestions
      if (classified.mode === 'partial_code') {
        setSearching(false);
        setResults([]);
        return;
      }

      setSearching(true);
      try {
        if (isDemoMode) {
          const demoList = strictSearchDirectoryEntries(
            Object.values(DEMO_DIRECTORY),
            clean,
            currentUid,
            20,
          );
          if (seq === searchSeqRef.current) setResults(demoList);
          return;
        }

        if (classified.mode === 'full_code' && isValidUniqueCode(classified.digits)) {
          const [exactServer, exactSb, serverMatches] = await Promise.all([
            lookupDirectoryExact({ code: classified.digits }).catch(() => null),
            lookupUserByCode(classified.digits).catch(() => null),
            searchDirectoryUsers(classified.digits, currentUid).catch(() => []),
          ]);
          if (seq !== searchSeqRef.current) return;
          const merged = new Map<string, CodeDirectoryEntry>();
          serverMatches.forEach((item) => {
            if (item.uid !== currentUid) merged.set(item.uid, item);
          });
          if (exactSb && exactSb.uid !== currentUid) {
            merged.set(exactSb.uid, exactSb);
          }
          if (exactServer && exactServer.uid !== currentUid) {
            merged.set(exactServer.uid, exactServer);
          }
          setResults(Array.from(merged.values()));
          return;
        }

        if (exactFallback && clean.startsWith('@') && clean.length > 3) {
          const exactUser = await lookupDirectoryExact({ username: clean.slice(1) }).catch(
            () => null,
          );
          if (seq !== searchSeqRef.current) return;
          if (exactUser && exactUser.uid !== currentUid) {
            setResults([exactUser]);
            return;
          }
        }

        const list = await searchDirectoryUsers(clean, currentUid);
        if (seq === searchSeqRef.current) {
          setResults(list);
        }
      } catch (err) {
        if (seq === searchSeqRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to search users.');
        }
      } finally {
        if (seq === searchSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [currentUid, isDemoMode],
  );

  // Sync initial code when modal opens
  useEffect(() => {
    if (open) {
      setQueryInput(initialSearchCode);
    }
  }, [open, initialSearchCode]);

  // Real-time debounced live suggestions on every keystroke (even empty -> discoverable list)
  useEffect(() => {
    if (!open) return;
    let active = true;
    const delay = queryInput.trim().length === 0 ? 0 : 160;
    const timer = setTimeout(() => {
      if (active) {
        runLiveSearch(queryInput, false);
      }
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, queryInput, runLiveSearch]);

  if (!open) return null;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    runLiveSearch(queryInput, true);
  };

  const handleConnect = async (entry: CodeDirectoryEntry) => {
    if (startingUid) return;
    if (entry.uid === currentUid) {
      setError('That is your own account.');
      return;
    }
    setStartingUid(entry.uid);
    setError(null);
    try {
      await onStartChat(entry);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start conversation.');
    } finally {
      setStartingUid(null);
    }
  };

  const handleFriend = async (entry: CodeDirectoryEntry) => {
    setError(null);
    try {
      await onAddFriend(entry);
      setFriendSentUids((prev) => new Set(prev).add(entry.uid));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send friend request.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Find user by 10-digit code or username"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#111b21]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Find People
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Type a full 10-digit code (direct match) or @username / name for live suggestions.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQrScanner();
              }}
              aria-label="Scan QR code"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#202c33]"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0 text-[#008069] dark:text-[#00a884]" />
              <span>Scan QR</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close find user modal"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#202c33]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSearch} className="mt-4 flex items-center gap-2">
          <label htmlFor="find-code-input" className="sr-only">
            10-digit code, @username, or name
          </label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="find-code-input"
              type="text"
              autoFocus
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Enter 10-digit code, @username, or name..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-10 text-sm text-slate-900 outline-none focus:border-[#008069] focus:bg-white dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-100"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => setQueryInput('')}
                aria-label="Clear search query"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#008069] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#006d59] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {searching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Search</span>
          </button>
        </form>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {classifiedQuery.mode === 'partial_code'
              ? `10-digit code mode (${classifiedQuery.digits.length}/10 digits)`
              : searching
                ? 'Searching directory...'
                : queryInput.trim()
                  ? `${results.length} matching ${results.length === 1 ? 'profile' : 'profiles'} found`
                  : `${results.length} active directory ${results.length === 1 ? 'user' : 'users'}`}
          </span>
          {isDemoMode && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQueryInput('5501928374')}
                className="font-mono text-[#008069] underline dark:text-[#00a884]"
              >
                5501928374
              </button>
              <button
                type="button"
                onClick={() => setQueryInput('@kabir')}
                className="font-mono text-[#008069] underline dark:text-[#00a884]"
              >
                @kabir
              </button>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
          {!searching && results.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-[#202c33] dark:text-slate-400">
              {classifiedQuery.mode === 'partial_code'
                ? `Keep typing your 10-digit code (${classifiedQuery.digits.length}/10). The user profile will appear directly once all 10 digits are entered — or type @username / name for live suggestions.`
                : queryInput.trim()
                  ? `No matching user found for "${queryInput.trim()}". Check the 10-digit code, @username, or profile name.`
                  : 'No other users registered in the directory yet.'}
            </div>
          )}

          {results.map((entry) => {
            const isSelf = entry.uid === currentUid;
            const alreadyFriend = friendUids.has(entry.uid);
            const sentFriend = friendSentUids.has(entry.uid);
            return (
              <div
                key={entry.uid}
                className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 transition-colors hover:border-[#008069]/40 dark:border-slate-800 dark:bg-[#202c33]"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (onInspectProfile) {
                        onInspectProfile(entry);
                        onClose();
                      }
                    }}
                    className="shrink-0 rounded-full hover:ring-2 hover:ring-[#008069]"
                  >
                    <Avatar src={entry.avatarUrl} name={entry.nickname} size="md" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {entry.nickname}
                      </p>
                      {entry.username && (
                        <span className="rounded-md bg-[#008069]/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#008069] dark:bg-[#00a884]/15 dark:text-[#00a884]">
                          @{entry.username}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-medium text-slate-700 tabular-nums dark:text-slate-200">
                        {formatCodeSpaced(entry.code)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                        {entry.privacy === 'public' ? (
                          <>
                            <Globe className="h-3.5 w-3.5 text-[#008069] dark:text-[#00a884]" />
                            Public
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                            Private
                          </>
                        )}
                      </span>
                    </div>
                    {entry.bio && (
                      <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.bio}
                      </p>
                    )}
                  </div>
                </div>

                {!isSelf && (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleFriend(entry)}
                      disabled={alreadyFriend || sentFriend}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-[#111b21] dark:text-slate-200"
                    >
                      {alreadyFriend || sentFriend ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#008069]" />
                          <span>{alreadyFriend ? 'Friends' : 'Requested'}</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>Add Friend</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleConnect(entry)}
                      disabled={startingUid === entry.uid}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#008069] px-3 text-xs font-semibold text-white hover:bg-[#006d59] disabled:opacity-60"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      <span>
                        {startingUid === entry.uid
                          ? 'Opening...'
                          : entry.privacy === 'public' || alreadyFriend
                            ? 'Message'
                            : 'Send Request'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
