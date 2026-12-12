import React, { useState } from 'react';
import { Check, Link2, Users, X } from 'lucide-react';
import type { UserProfile } from '../types/chat';
import { Avatar } from './Avatar';

interface GroupModalProps {
  open: boolean;
  peers: UserProfile[];
  onClose: () => void;
  onCreateGroup: (params: {
    groupName: string;
    groupDescription: string;
    memberUids: string[];
  }) => Promise<void>;
  onJoinByInvite: (inviteCode: string) => Promise<void>;
}

export function GroupModal({
  open,
  peers,
  onClose,
  onCreateGroup,
  onJoinByInvite,
}: GroupModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2) {
      setError('Group name must be at least 2 characters.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreateGroup({
        groupName: groupName.trim(),
        groupDescription: groupDescription.trim(),
        memberUids: selectedUids,
      });
      setGroupName('');
      setGroupDescription('');
      setSelectedUids([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inviteCode.trim();
    const extracted = raw.includes('invite=')
      ? new URLSearchParams(raw.split('?')[1] || '').get('invite') || raw
      : raw;
    if (!extracted) {
      setError('Enter an invite code or invite link.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onJoinByInvite(extracted);
      setInviteCode('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create or join group chat"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Group Chats
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
              tab === 'create'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Create Group
          </button>
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
              tab === 'join'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Join by Invite
          </button>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="group-name-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Group Name
              </label>
              <input
                id="group-name-input"
                type="text"
                required
                maxLength={64}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Design & Architecture"
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="group-desc-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Description (Optional)
              </label>
              <input
                id="group-desc-input"
                type="text"
                maxLength={240}
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="What is this group for?"
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Add Members ({selectedUids.length} selected)
              </span>
              <div className="mt-1.5 max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {peers.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500 dark:text-slate-400">
                    Connect with users by code first or invite them after creation with the invite link.
                  </p>
                ) : (
                  peers.map((p) => {
                    const checked = selectedUids.includes(p.uid);
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => toggleMember(p.uid)}
                        className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <div className="flex items-center gap-2.5">
                          <Avatar src={p.avatarUrl} name={p.nickname} size="sm" />
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                            {p.nickname}
                          </span>
                        </div>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            checked
                              ? 'border-teal-600 bg-teal-700 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Creating Group...' : 'Create Group'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoin} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="group-invite-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Group Invite Code or Link
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <Link2 className="h-4 w-4 text-slate-400" />
                <input
                  id="group-invite-input"
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Paste invite code or ?invite=... URL"
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Joining...' : 'Join Group'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
