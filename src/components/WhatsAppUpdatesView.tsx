import { Camera, CircleDot, Plus } from 'lucide-react';
import type { StatusStory, UserProfile } from '../types/chat';
import { getDisplayName, groupStatusesByAuthor } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface WhatsAppUpdatesViewProps {
  currentProfile: UserProfile;
  statuses: StatusStory[];
  peers: Record<string, UserProfile>;
  onCreateStatus: () => void;
  onViewStory: (story: StatusStory) => void;
  onOpenProfile: (uid: string) => void;
}

function formatStatusTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Recently';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Today, ${new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function WhatsAppUpdatesView({
  currentProfile,
  statuses,
  peers,
  onCreateStatus,
  onViewStory,
  onOpenProfile,
}: WhatsAppUpdatesViewProps) {
  const { ownGroup, recentGroups, viewedGroups } = groupStatusesByAuthor(
    statuses,
    currentProfile.uid,
  );

  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
      {/* My Status Card */}
      <div className="p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() =>
              ownGroup && ownGroup.stories.length > 0
                ? onViewStory(ownGroup.stories[0])
                : onCreateStatus()
            }
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <div className="relative shrink-0">
              <div
                className={`rounded-full p-0.5 ${
                  ownGroup ? 'border-2 border-[#25d366]' : 'border-2 border-dashed border-slate-300 dark:border-slate-700'
                }`}
              >
                <Avatar
                  src={currentProfile.avatarUrl}
                  name={currentProfile.nickname}
                  size="md"
                />
              </div>
              <span className="absolute right-0 bottom-0 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#008069] text-white dark:border-[#111b21] dark:bg-[#00a884]">
                <Plus className="h-3 w-3" />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                My Status
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {ownGroup
                  ? `${ownGroup.stories.length} update${ownGroup.stories.length > 1 ? 's' : ''} · ${formatStatusTime(ownGroup.latestAt)}`
                  : 'Tap to add a 24h status update'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onCreateStatus}
            aria-label="Create new status"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#008069]/10 text-[#008069] hover:bg-[#008069]/20 dark:bg-[#00a884]/15 dark:text-[#00a884]"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Recent Unviewed Updates */}
      {recentGroups.length > 0 && (
        <div className="py-2">
          <p className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#008069] dark:text-[#00a884]">
            Recent updates
          </p>
          {recentGroups.map((group) => {
            const peer = peers[group.uid];
            const firstStory = group.stories[0];
            return (
              <div
                key={group.uid}
                className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-[#202c33]"
              >
                <button
                  type="button"
                  onClick={() => onViewStory(firstStory)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="shrink-0 rounded-full border-2 border-[#25d366] p-0.5">
                    <Avatar
                      src={group.authorAvatar || peer?.avatarUrl}
                      name={group.authorName}
                      size="md"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {getDisplayName(peer, group.authorName)}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {group.stories.length}{' '}
                      {group.stories.length === 1 ? 'status' : 'statuses'} ·{' '}
                      {formatStatusTime(group.latestAt)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProfile(group.uid)}
                  className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Profile
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Viewed Updates */}
      {viewedGroups.length > 0 && (
        <div className="py-2">
          <p className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Viewed updates
          </p>
          {viewedGroups.map((group) => {
            const peer = peers[group.uid];
            const firstStory = group.stories[0];
            return (
              <div
                key={group.uid}
                className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-[#202c33]"
              >
                <button
                  type="button"
                  onClick={() => onViewStory(firstStory)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="shrink-0 rounded-full border-2 border-slate-300 p-0.5 dark:border-slate-600">
                    <Avatar
                      src={group.authorAvatar || peer?.avatarUrl}
                      name={group.authorName}
                      size="md"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {getDisplayName(peer, group.authorName)}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {formatStatusTime(group.latestAt)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProfile(group.uid)}
                  className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Profile
                </button>
              </div>
            );
          })}
        </div>
      )}

      {recentGroups.length === 0 && viewedGroups.length === 0 && (
        <div className="p-8 text-center">
          <CircleDot className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
            No contact status updates yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            24-hour text, photo, and video status updates from contacts appear here.
          </p>
        </div>
      )}
    </div>
  );
}
