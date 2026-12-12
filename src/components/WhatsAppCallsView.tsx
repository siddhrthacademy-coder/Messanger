import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import type { CallMode, CallSession, UserProfile } from '../types/chat';
import { formatDuration, getDisplayName } from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface WhatsAppCallsViewProps {
  currentUid: string;
  calls: CallSession[];
  peers: Record<string, UserProfile>;
  onOpenProfile: (uid: string) => void;
  onStartCallWithPeer: (peer: UserProfile, mode: CallMode) => void;
}

export function WhatsAppCallsView({
  currentUid,
  calls,
  peers,
  onOpenProfile,
  onStartCallWithPeer,
}: WhatsAppCallsViewProps) {
  if (calls.length === 0) {
    return (
      <div className="p-8 text-center">
        <Phone className="mx-auto h-7 w-7 text-slate-400" />
        <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
          No call history yet
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Audio and video calls you place or receive appear here with quick callback buttons.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
      {calls.map((c) => {
        const otherUid = c.callerId === currentUid ? c.calleeId : c.callerId;
        const peer = peers[otherUid];
        const isOutgoing = c.callerId === currentUid;
        const isMissed = c.status === 'missed' || c.status === 'declined';

        return (
          <div
            key={c.id}
            className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-[#202c33]"
          >
            <button
              type="button"
              onClick={() => onOpenProfile(otherUid)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <Avatar
                src={peer?.avatarUrl}
                name={peer?.nickname || otherUid}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm font-semibold ${
                    isMissed
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {getDisplayName(peer, 'Contact')}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {isMissed ? (
                    <PhoneMissed className="h-3.5 w-3.5 text-rose-500" />
                  ) : isOutgoing ? (
                    <PhoneOutgoing className="h-3.5 w-3.5 text-[#008069] dark:text-[#00a884]" />
                  ) : (
                    <PhoneIncoming className="h-3.5 w-3.5 text-[#008069] dark:text-[#00a884]" />
                  )}
                  <span className="capitalize">{c.status}</span>
                  {typeof c.durationSec === 'number' && c.durationSec > 0 && (
                    <>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {formatDuration(c.durationSec)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </button>

            {peer && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label={`Audio call ${peer.nickname}`}
                  onClick={() => onStartCallWithPeer(peer, 'audio')}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#008069] hover:bg-[#008069]/10 dark:text-[#00a884]"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Video call ${peer.nickname}`}
                  onClick={() => onStartCallWithPeer(peer, 'video')}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#008069] hover:bg-[#008069]/10 dark:text-[#00a884]"
                >
                  <Video className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
