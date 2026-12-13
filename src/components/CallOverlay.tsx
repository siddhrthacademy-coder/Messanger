import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CallMode, CallSession, RingtoneSetting, UserProfile } from '../types/chat';
import {
  playIncomingRingtone,
  playOutgoingRingbackTone,
  stopCallAudio,
} from '../services/callAudio';
import { formatDuration } from '../utils/chatLogic';
import { Avatar } from './Avatar';

export type CallConnectionState =
  | 'idle'
  | 'loading-ice'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'failed';

interface CallOverlayProps {
  callSession: CallSession | null;
  demoCall?: { mode: CallMode; peer: UserProfile; status: 'ringing' | 'accepted' } | null;
  currentUid: string;
  peerProfile: UserProfile | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  mediaError: string | null;
  callError?: string | null;
  connectionState?: CallConnectionState;
  isAccepting?: boolean;
  ringtone?: RingtoneSetting;
  callRingbackEnabled?: boolean;
  onAccept: () => Promise<void>;
  onDecline: () => Promise<void>;
  onHangup: (durationSec: number) => Promise<void>;
  onRetryConnection?: () => Promise<void>;
  onSwitchCamera?: () => Promise<void>;
  onToggleDemoAccept?: () => void;
}

export function CallOverlay({
  callSession,
  demoCall,
  currentUid,
  peerProfile,
  localStream,
  remoteStream,
  mediaError,
  callError,
  connectionState = 'idle',
  isAccepting = false,
  ringtone,
  callRingbackEnabled = true,
  onAccept,
  onDecline,
  onHangup,
  onRetryConnection,
  onSwitchCamera,
  onToggleDemoAccept,
}: CallOverlayProps) {
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [ringMuted, setRingMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const activeMode: CallMode | null = demoCall?.mode || callSession?.mode || null;
  const activeStatus = demoCall?.status || callSession?.status || null;
  const activeCallKey = demoCall ? `demo_${demoCall.peer.uid}` : callSession?.id || null;
  const isIncomingRinging =
    !demoCall &&
    callSession?.status === 'ringing' &&
    callSession.calleeId === currentUid;
  const isOutgoingRinging =
    (demoCall?.status === 'ringing') ||
    (callSession?.status === 'ringing' && callSession.callerId === currentUid);

  useEffect(() => {
    setRingMuted(false);
  }, [activeCallKey]);

  useEffect(() => {
    if (!activeMode || activeStatus !== 'ringing' || ringMuted) {
      stopCallAudio();
      return;
    }

    if (isIncomingRinging) {
      playIncomingRingtone(ringtone);
    } else if (isOutgoingRinging && callRingbackEnabled) {
      playOutgoingRingbackTone();
    } else {
      stopCallAudio();
    }

    return () => {
      stopCallAudio();
    };
  }, [
    activeMode,
    activeStatus,
    isIncomingRinging,
    isOutgoingRinging,
    ringMuted,
    callRingbackEnabled,
    ringtone,
  ]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeStatus]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, activeStatus]);

  useEffect(() => {
    if (activeStatus !== 'accepted') {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeStatus]);

  if (!activeMode || !activeStatus) return null;

  const toggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    localStream?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
  };

  const toggleCamera = () => {
    const nextCamOff = !camOff;
    setCamOff(nextCamOff);
    localStream?.getVideoTracks().forEach((track) => {
      track.enabled = !nextCamOff;
    });
  };

  const displayPeer = demoCall?.peer || peerProfile;
  const peerName = displayPeer?.nickname || 'Binary Messenger User';

  if (isIncomingRinging) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Incoming ${activeMode} call from ${peerName}`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      >
        <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-7 text-center text-white">
          <div className="mx-auto flex justify-center">
            <Avatar src={displayPeer?.avatarUrl} name={peerName} size="xl" />
          </div>
          <p className="mt-4 text-xs font-medium text-teal-300">
            Incoming {activeMode === 'video' ? 'Video Call' : 'Audio Call'}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold">{peerName}</h2>
          {callError && (
            <p role="alert" className="mt-3 rounded-lg bg-rose-950/80 px-3 py-1.5 text-xs text-rose-200">
              {callError}
            </p>
          )}
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => setRingMuted((prev) => !prev)}
              aria-label={ringMuted ? 'Unmute ringtone' : 'Mute ringtone'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {ringMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-teal-400" />
              )}
              <span>
                {ringMuted
                  ? 'Ringtone Muted'
                  : `Ringtone: ${ringtone?.title || 'Classic Bell (Ghanti)'}`}
              </span>
            </button>
          </div>
          <div className="mt-6 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={onDecline}
              disabled={isAccepting}
              aria-label="Decline call"
              className="flex h-12 items-center gap-2 rounded-full bg-rose-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={onAccept}
              disabled={isAccepting}
              aria-label="Accept call"
              className="flex h-12 items-center gap-2 rounded-full bg-teal-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:opacity-60"
            >
              {activeMode === 'video' ? (
                <Video className="h-4 w-4" />
              ) : (
                <Phone className="h-4 w-4" />
              )}
              <span>{isAccepting ? 'Connecting...' : 'Accept'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const headerStatusText = (() => {
    if (connectionState === 'reconnecting') return 'Reconnecting media...';
    if (connectionState === 'failed') return 'Connection interrupted';
    if (connectionState === 'loading-ice') return 'Securing TURN relay...';
    if (activeStatus === 'ringing') return `Calling (${activeMode})...`;
    if (connectionState === 'connecting') return `Connecting · ${formatDuration(elapsedSec)}`;
    return `Connected · ${formatDuration(elapsedSec)}`;
  })();

  const bannerMessage = callError || mediaError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${activeMode === 'video' ? 'Video' : 'Audio'} call with ${peerName}`}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />

      <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
        <div className="flex items-center gap-3">
          <Avatar src={displayPeer?.avatarUrl} name={peerName} size="sm" />
          <div>
            <p className="text-sm font-semibold">{peerName}</p>
            <p className="font-mono text-xs text-slate-400 tabular-nums">
              {headerStatusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isOutgoingRinging && (
            <button
              type="button"
              onClick={() => setRingMuted((prev) => !prev)}
              aria-label={ringMuted ? 'Unmute ringback tone' : 'Mute ringback tone'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {ringMuted || !callRingbackEnabled ? (
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-teal-400" />
              )}
              <span>
                {!callRingbackEnabled
                  ? 'Ghanti Off'
                  : ringMuted
                    ? 'Ghanti Muted'
                    : 'Ghanti Ringing'}
              </span>
            </button>
          )}

          {demoCall && activeStatus === 'ringing' && onToggleDemoAccept && (
            <button
              type="button"
              onClick={onToggleDemoAccept}
              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-600"
            >
              Simulate Peer Answer
            </button>
          )}
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-6">
        {activeMode === 'video' ? (
          <>
            {remoteStream ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full rounded-2xl bg-slate-900 object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center">
                <Avatar src={displayPeer?.avatarUrl} name={peerName} size="xl" />
                <p className="mt-4 text-lg font-semibold">{peerName}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {activeStatus === 'ringing'
                    ? 'Waiting for peer video stream...'
                    : 'Peer camera is off or connecting'}
                </p>
              </div>
            )}

            <div className="absolute bottom-6 right-6 h-36 w-48 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-lg sm:h-44 sm:w-60">
              {localStream && !camOff ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                  {camOff ? 'Camera off' : 'Local preview'}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center text-center">
            <div className="rounded-full border-4 border-teal-500/30 p-3">
              <Avatar src={displayPeer?.avatarUrl} name={peerName} size="xl" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold">{peerName}</h2>
            <p className="mt-1.5 font-mono text-sm text-teal-300 tabular-nums">
              {activeStatus === 'ringing' ? 'Ringing...' : formatDuration(elapsedSec)}
            </p>
          </div>
        )}

        {bannerMessage && (
          <div
            role="alert"
            className="absolute top-6 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-950/85 px-4 py-2 text-xs text-amber-200"
          >
            <span>{bannerMessage}</span>
            {(connectionState === 'failed' || connectionState === 'reconnecting') && onRetryConnection && (
              <button
                type="button"
                onClick={onRetryConnection}
                className="rounded-md bg-amber-500/25 px-2.5 py-1 font-semibold text-amber-100 hover:bg-amber-500/40"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-4 border-t border-slate-800 bg-slate-900/90 px-6 py-5">
        <button
          type="button"
          onClick={toggleMic}
          aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
            micMuted
              ? 'border-rose-500 bg-rose-600 text-white'
              : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
          }`}
        >
          {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>

        {activeMode === 'video' && (
          <>
            <button
              type="button"
              onClick={toggleCamera}
              aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
              className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                camOff
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {camOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
            </button>

            {onSwitchCamera && (
              <button
                type="button"
                onClick={onSwitchCamera}
                aria-label="Switch camera"
                className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-slate-200 transition-colors hover:bg-slate-700"
              >
                <RefreshCw className="h-5 w-5" />
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onClick={() => onHangup(elapsedSec)}
          aria-label="End call"
          className="flex h-12 items-center gap-2 rounded-full bg-rose-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-rose-700"
        >
          <PhoneOff className="h-5 w-5" />
          <span>End Call</span>
        </button>
      </div>
    </div>
  );
}
