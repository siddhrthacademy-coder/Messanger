import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { StatusMusicTrack, StatusStory, UserProfile } from '../types/chat';
import { uploadMediaWithProgress } from '../services/mediaStorage';
import {
  BUILTIN_STATUS_SONGS,
  playStatusMusic,
  stopStatusMusic,
} from '../services/statusAudio';
import {
  buildStatusPlaybackQueue,
  shouldRestartStatusTrack,
} from '../utils/statusPlayback';
import { Avatar } from './Avatar';

export interface CreateStatusSlideInput {
  type: 'text' | 'image' | 'video';
  text: string;
  bgColor?: string;
  mediaUrl?: string;
}

interface DraftSlide extends CreateStatusSlideInput {
  id: string;
  fileName?: string;
}

interface StatusModalProps {
  open: boolean;
  mode: 'create' | 'view';
  currentUid: string;
  isDemoMode: boolean;
  story: StatusStory | null;
  allStories?: StatusStory[];
  peers?: Record<string, UserProfile>;
  onClose: () => void;
  onCreate: (params: {
    type: 'text' | 'image' | 'video';
    text: string;
    bgColor?: string;
    mediaUrl?: string;
    music?: StatusMusicTrack;
    privacy: 'everyone' | 'friends';
  }) => Promise<void>;
  onCreateBatch?: (params: {
    slides: CreateStatusSlideInput[];
    music?: StatusMusicTrack;
    privacy: 'everyone' | 'friends';
  }) => Promise<void>;
  onMarkViewed: (statusId: string) => void;
  onReact: (statusId: string, emoji: string) => Promise<void>;
  onDelete: (statusId: string) => Promise<void>;
  onReplyToStory?: (story: StatusStory, text: string) => Promise<void>;
  onOpenProfile?: (uid: string) => void;
}

const BG_SWATCHES = ['#008069', '#0f766e', '#1e293b', '#4338ca', '#be123c', '#b45309'];
const STATUS_DURATION_MS = 7000;
const TICK_MS = 50;

function makeEmptyTextSlide(): DraftSlide {
  return {
    id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: 'text',
    text: '',
    bgColor: BG_SWATCHES[0],
  };
}

export function StatusModal({
  open,
  mode,
  currentUid,
  isDemoMode,
  story,
  allStories = [],
  peers = {},
  onClose,
  onCreate,
  onCreateBatch,
  onMarkViewed,
  onReact,
  onDelete,
  onReplyToStory,
  onOpenProfile,
}: StatusModalProps) {
  const [slides, setSlides] = useState<DraftSlide[]>([makeEmptyTextSlide()]);
  const [activeDraftIdx, setActiveDraftIdx] = useState(0);
  const [selectedMusic, setSelectedMusic] = useState<StatusMusicTrack | undefined>(undefined);
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [previewingSongId, setPreviewingSongId] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<'everyone' | 'friends'>('everyone');
  const [uploading, setUploading] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Status viewer playback state
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyFocused, setReplyFocused] = useState(false);
  const [replySent, setReplySent] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wasOpenRef = useRef(false);
  const prevModeRef = useRef(mode);
  const prevMusicRef = useRef<StatusMusicTrack | undefined>(undefined);
  const pressStartRef = useRef<number>(0);

  const playbackQueue = useMemo(
    () => buildStatusPlaybackQueue(allStories, story, currentUid),
    [allStories, story, currentUid],
  );
  const orderedStories = playbackQueue.orderedStories;

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      prevModeRef.current = mode;
      prevMusicRef.current = undefined;
      stopStatusMusic();
      setPreviewingSongId(null);
      return;
    }

    const justOpened = !wasOpenRef.current || prevModeRef.current !== mode;
    wasOpenRef.current = true;
    prevModeRef.current = mode;
    setError(null);

    if (mode === 'view' && story) {
      if (justOpened || !activeStoryId) {
        setActiveStoryId(playbackQueue.initialStoryId || story.id);
        setProgressPct(0);
        setPaused(false);
        setShowViewers(false);
        setReplyText('');
        setReplySent(false);
      }
    } else if (mode === 'create' && justOpened) {
      prevMusicRef.current = undefined;
      stopStatusMusic();
      setPreviewingSongId(null);
      setSubmitting(false);
      setUploading(false);
      setUploadingAudio(false);
      setSlides((prev) => (prev.length > 0 ? prev : [makeEmptyTextSlide()]));
      setActiveDraftIdx(0);
    }
  }, [open, mode, story, playbackQueue.initialStoryId, activeStoryId]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      prevMusicRef.current = undefined;
      stopStatusMusic();
    };
  }, []);

  const currentIdx = useMemo(() => {
    if (!orderedStories.length) return -1;
    const found = orderedStories.findIndex((s) => s.id === activeStoryId);
    return found >= 0 ? found : 0;
  }, [orderedStories, activeStoryId]);

  const activeStory = currentIdx >= 0 ? orderedStories[currentIdx] : story;

  const authorStories = useMemo(() => {
    if (!activeStory) return [];
    return orderedStories.filter((s) => s.uid === activeStory.uid);
  }, [orderedStories, activeStory]);

  const authorIdx = activeStory
    ? authorStories.findIndex((s) => s.id === activeStory.id)
    : -1;

  // Sync song playback seamlessly across slides that share the same track
  useEffect(() => {
    if (!open || mode !== 'view' || !activeStory) {
      if (prevMusicRef.current) {
        prevMusicRef.current = undefined;
        stopStatusMusic();
      }
      return;
    }
    if (!activeStory.music || paused || muted || showViewers) {
      if (prevMusicRef.current) {
        prevMusicRef.current = undefined;
        stopStatusMusic();
      }
      return;
    }
    if (shouldRestartStatusTrack(prevMusicRef.current, activeStory.music)) {
      prevMusicRef.current = activeStory.music;
      playStatusMusic(activeStory.music, { muted });
    }
  }, [open, mode, activeStory, paused, muted, showViewers]);

  // Sync video mute & pause state
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !open || mode !== 'view' || activeStory?.type !== 'video') return;
    vid.muted = muted;
    const shouldPause = paused || showViewers || replyFocused || replyText.trim().length > 0;
    if (shouldPause) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [open, mode, activeStory?.id, activeStory?.type, paused, muted, showViewers, replyFocused, replyText]);

  // Mark status viewed when it becomes active
  useEffect(() => {
    if (
      open &&
      mode === 'view' &&
      activeStory &&
      activeStory.uid !== currentUid &&
      !activeStory.viewerIds.includes(currentUid)
    ) {
      onMarkViewed(activeStory.id);
    }
  }, [open, mode, activeStory, currentUid, onMarkViewed]);

  // Auto-advance progress timer (for text and image slides; videos drive progress via onTimeUpdate)
  useEffect(() => {
    if (
      !open ||
      mode !== 'view' ||
      !activeStory ||
      paused ||
      showViewers ||
      replyFocused ||
      replyText.trim().length > 0
    ) {
      return;
    }
    if (activeStory.type === 'video') return;

    const timer = setInterval(() => {
      setProgressPct((prev) => Math.min(100, prev + (TICK_MS / STATUS_DURATION_MS) * 100));
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [open, mode, activeStory, paused, showViewers, replyFocused, replyText]);

  // Advance to next status or close when progress reaches 100%
  useEffect(() => {
    if (!open || mode !== 'view' || progressPct < 100) return;
    if (currentIdx < orderedStories.length - 1) {
      setActiveStoryId(orderedStories[currentIdx + 1].id);
      setProgressPct(0);
    } else {
      prevMusicRef.current = undefined;
      stopStatusMusic();
      onClose();
    }
  }, [open, mode, progressPct, currentIdx, orderedStories, onClose]);

  if (!open) return null;

  const activeDraft = slides[Math.min(activeDraftIdx, Math.max(0, slides.length - 1))] || slides[0];

  const handleClose = () => {
    prevMusicRef.current = undefined;
    stopStatusMusic();
    setPreviewingSongId(null);
    onClose();
  };

  const restartAuthorFromSlideOne = () => {
    if (authorStories.length > 0) {
      setActiveStoryId(authorStories[0].id);
      setProgressPct(0);
      setPaused(false);
    }
  };

  const goPrevStatus = () => {
    if (currentIdx > 0) {
      setActiveStoryId(orderedStories[currentIdx - 1].id);
      setProgressPct(0);
    }
  };

  const goNextStatus = () => {
    if (currentIdx < orderedStories.length - 1) {
      setActiveStoryId(orderedStories[currentIdx + 1].id);
      setProgressPct(0);
    } else {
      handleClose();
    }
  };

  const handleMultiMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    const remainingSlots = Math.max(0, 30 - slides.filter((s) => Boolean(s.mediaUrl)).length);
    const filesToUpload = fileList.slice(0, remainingSlots || 30);
    if (filesToUpload.length === 0) {
      setError('Maximum 30 slides allowed in one status batch.');
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const uploadedSlides: DraftSlide[] = [];
      for (let i = 0; i < filesToUpload.length; i += 1) {
        const file = filesToUpload[i];
        const uploaded = await uploadMediaWithProgress(file, {
          folder: 'statuses',
          isDemoMode,
        });
        uploadedSlides.push({
          id: `slide_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          type: file.type.startsWith('video/') ? 'video' : 'image',
          mediaUrl: uploaded.url,
          fileName: file.name,
          text: '',
          bgColor: activeDraft?.bgColor || BG_SWATCHES[0],
        });
      }

      setSlides((prev) => {
        const isOnlyEmptyText =
          prev.length === 1 &&
          prev[0].type === 'text' &&
          !prev[0].mediaUrl &&
          !prev[0].text.trim();
        const base = isOnlyEmptyText ? [] : prev;
        const next = [...base, ...uploadedSlides].slice(0, 30);
        setActiveDraftIdx(Math.max(0, base.length));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCustomAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      setError('Please pick an audio file (MP3, WAV, OGG, M4A).');
      return;
    }
    setError(null);
    setUploadingAudio(true);
    try {
      const uploaded = await uploadMediaWithProgress(file, {
        folder: 'statuses',
        isDemoMode,
      });
      const track: StatusMusicTrack = {
        id: `custom_${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Custom Song',
        artist: 'Uploaded Audio',
        audioUrl: uploaded.url,
        durationSec: 30,
      };
      setSelectedMusic(track);
      setPreviewingSongId(track.id);
      playStatusMusic(track);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUpdateActiveDraft = (patch: Partial<DraftSlide>) => {
    setSlides((prev) =>
      prev.map((slide, idx) => (idx === activeDraftIdx ? { ...slide, ...patch } : slide)),
    );
  };

  const handleRemoveDraftSlide = (idxToRemove: number) => {
    setSlides((prev) => {
      if (prev.length <= 1) {
        return [makeEmptyTextSlide()];
      }
      const next = prev.filter((_, idx) => idx !== idxToRemove);
      setActiveDraftIdx((cur) => Math.min(cur, Math.max(0, next.length - 1)));
      return next;
    });
  };

  const handleToggleSongPreview = (track: StatusMusicTrack) => {
    if (previewingSongId === track.id) {
      stopStatusMusic();
      setPreviewingSongId(null);
      return;
    }
    setSelectedMusic(track);
    setPreviewingSongId(track.id);
    playStatusMusic(track);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading || uploadingAudio) {
      setError('Please wait for your media or song upload to finish.');
      return;
    }

    const validSlides: CreateStatusSlideInput[] = slides
      .filter((s) => Boolean(s.mediaUrl) || Boolean(s.text.trim()))
      .map((s) => ({
        type: s.mediaUrl ? (s.type === 'video' ? 'video' : 'image') : 'text',
        text: s.text.trim(),
        bgColor: s.bgColor || BG_SWATCHES[0],
        ...(s.mediaUrl ? { mediaUrl: s.mediaUrl } : {}),
      }));

    if (validSlides.length === 0) {
      setError('Add at least one photo, video, or text message for your status.');
      return;
    }

    setError(null);
    setSubmitting(true);
    stopStatusMusic();
    setPreviewingSongId(null);

    try {
      if (validSlides.length > 1 || onCreateBatch) {
        if (onCreateBatch) {
          await onCreateBatch({
            slides: validSlides,
            ...(selectedMusic ? { music: selectedMusic } : {}),
            privacy,
          });
        } else {
          for (const slide of validSlides) {
            await onCreate({
              ...slide,
              ...(selectedMusic ? { music: selectedMusic } : {}),
              privacy,
            });
          }
        }
      } else {
        await onCreate({
          ...validSlides[0],
          ...(selectedMusic ? { music: selectedMusic } : {}),
          privacy,
        });
      }

      setSlides([makeEmptyTextSlide()]);
      setActiveDraftIdx(0);
      setSelectedMusic(undefined);
      setMusicPickerOpen(false);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendStatusReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim() || !onReplyToStory || sendingReply) return;
    setSendingReply(true);
    try {
      await onReplyToStory(activeStory, replyText.trim());
      setReplyText('');
      setReplySent(true);
      setTimeout(() => setReplySent(false), 2000);
    } finally {
      setSendingReply(false);
    }
  };

  if (mode === 'view' && activeStory) {
    const authorProfile = peers[activeStory.uid];
    const isOwn = activeStory.uid === currentUid;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Status from ${activeStory.authorName}`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b141a]/95 p-0 sm:p-4"
      >
        <div className="relative flex h-full w-full max-w-md flex-col overflow-hidden bg-[#111b21] text-white sm:h-auto sm:max-h-[90vh] sm:rounded-2xl sm:border sm:border-slate-800 sm:shadow-2xl">
          {/* Multi-segment WhatsApp Status Progress Bars */}
          <div className="flex items-center gap-1 px-3 pt-3">
            {authorStories.map((seg, idx) => {
              const fill =
                idx < authorIdx ? 100 : idx === authorIdx ? progressPct : 0;
              return (
                <div
                  key={seg.id}
                  className="h-1 flex-1 overflow-hidden rounded-full bg-white/25"
                >
                  <div
                    className="h-full bg-[#25d366] transition-[width] duration-75"
                    style={{ width: `${fill}%` }}
                  />
                </div>
              );
            })}
          </div>

          {/* Status Header */}
          <div className="flex items-center justify-between px-4 py-3">
            <button
              type="button"
              onClick={() => {
                if (!isOwn && onOpenProfile) {
                  onOpenProfile(activeStory.uid);
                  handleClose();
                }
              }}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <Avatar
                src={activeStory.authorAvatar || authorProfile?.avatarUrl}
                name={activeStory.authorName}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {isOwn ? 'My Status' : activeStory.authorName}
                  {authorProfile?.username && !isOwn && (
                    <span className="ml-1.5 font-mono text-[11px] font-normal text-emerald-300">
                      @{authorProfile.username}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-300 tabular-nums">
                  {new Date(activeStory.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {activeStory.privacy === 'friends' ? 'Friends only' : 'All contacts'}
                  {authorStories.length > 1 && ` · Slide ${Math.max(1, authorIdx + 1)}/${authorStories.length}`}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1">
              {authorStories.length > 1 && authorIdx > 0 && (
                <button
                  type="button"
                  onClick={restartAuthorFromSlideOne}
                  title="Restart from Slide 1"
                  aria-label="Restart from Slide 1"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
              {activeStory.music && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute status music' : 'Mute status music'}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 hover:bg-white/10"
                >
                  {muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4 text-[#25d366]" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume status' : 'Pause status'}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 hover:bg-white/10"
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              {isOwn && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDelete(activeStory.id);
                    goNextStatus();
                  }}
                  aria-label="Delete status"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-rose-400 hover:bg-white/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close status viewer"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Main Status Canvas */}
          <div
            className="relative flex min-h-[340px] flex-1 flex-col items-center justify-center p-6 text-center select-none"
            style={{
              backgroundColor:
                activeStory.type === 'text'
                  ? activeStory.bgColor || '#008069'
                  : '#020617',
            }}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('button, video')) return;
              pressStartRef.current = Date.now();
              setPaused(true);
            }}
            onMouseUp={(e) => {
              if ((e.target as HTMLElement).closest('button, video')) return;
              const heldMs = Date.now() - pressStartRef.current;
              setPaused(false);
              if (heldMs < 220) {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = e.clientX - rect.left;
                if (relX < rect.width * 0.3) {
                  goPrevStatus();
                } else {
                  goNextStatus();
                }
              }
            }}
          >
            {activeStory.music && (
              <div className="mb-3 inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-xs text-white backdrop-blur-sm">
                <Music className={`h-3.5 w-3.5 shrink-0 text-[#25d366] ${!paused && !muted ? 'animate-pulse' : ''}`} />
                <span className="truncate font-medium">
                  {activeStory.music.title}
                  {activeStory.music.artist ? ` · ${activeStory.music.artist}` : ''}
                </span>
              </div>
            )}

            {currentIdx > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrevStatus();
                }}
                aria-label="Previous status"
                className="absolute top-1/2 left-2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {currentIdx < orderedStories.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNextStatus();
                }}
                aria-label="Next status"
                className="absolute top-1/2 right-2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}

            {activeStory.type === 'image' && activeStory.mediaUrl && (
              <img
                src={activeStory.mediaUrl}
                alt={activeStory.text || 'Status photo'}
                className="max-h-80 rounded-xl object-contain"
              />
            )}
            {activeStory.type === 'video' && activeStory.mediaUrl && (
              <video
                key={activeStory.id}
                ref={videoRef}
                src={activeStory.mediaUrl}
                controls
                autoPlay
                playsInline
                muted={muted}
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
                    setProgressPct(Math.min(99.5, (el.currentTime / el.duration) * 100));
                  }
                }}
                onEnded={() => setProgressPct(100)}
                className="max-h-80 w-full rounded-xl bg-black"
              />
            )}
            {activeStory.text && (
              <p className="mt-3 max-w-sm text-lg font-medium leading-relaxed text-white">
                {activeStory.text}
              </p>
            )}
          </div>

          {/* Viewer Breakdown Drawer */}
          {showViewers && isOwn && (
            <div className="max-h-40 overflow-y-auto border-t border-slate-800 bg-[#182229] px-4 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Viewed by ({activeStory.viewerIds.filter((u) => u !== currentUid).length})
              </p>
              {activeStory.viewerIds.filter((u) => u !== currentUid).length === 0 ? (
                <p className="mt-1 text-xs text-slate-400">No viewers yet</p>
              ) : (
                <div className="mt-1.5 space-y-1.5">
                  {activeStory.viewerIds
                    .filter((u) => u !== currentUid)
                    .map((viewerId) => {
                      const vp = peers[viewerId];
                      return (
                        <div key={viewerId} className="flex items-center gap-2 text-xs">
                          <Avatar src={vp?.avatarUrl} name={vp?.nickname || viewerId} size="sm" />
                          <span>{vp?.nickname || viewerId}</span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Reactions + Direct Reply Footer */}
          <div className="space-y-2.5 border-t border-slate-800 bg-[#111b21] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => isOwn && setShowViewers((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white"
              >
                <Eye className="h-4 w-4 text-[#25d366]" />
                <span className="tabular-nums">{activeStory.viewerIds.length} views</span>
              </button>
              <div className="flex items-center gap-1">
                {['❤️', '😂', '👍', '🔥', '😮', '🙏'].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact(activeStory.id, emoji)}
                    className="rounded-lg bg-[#202c33] px-2 py-1 text-sm hover:bg-[#2a3942]"
                  >
                    {emoji} {((activeStory.reactions || {})[emoji] || []).length || ''}
                  </button>
                ))}
              </div>
            </div>

            {!isOwn && onReplyToStory && (
              <form onSubmit={handleSendStatusReply} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onFocus={() => setReplyFocused(true)}
                  onBlur={() => setReplyFocused(false)}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${activeStory.authorName}'s status...`}
                  aria-label="Reply to status"
                  className="h-10 flex-1 rounded-xl border border-slate-700 bg-[#202c33] px-3.5 text-xs text-white placeholder:text-slate-400 focus:border-[#00a884] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply}
                  aria-label="Send status reply"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00a884] text-[#0b141a] hover:bg-[#06cf9c] disabled:opacity-45"
                >
                  {replySent ? <Check className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create WhatsApp status update"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111b21]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Create Status (24h)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Select multiple photos or videos at once and add a song
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close status modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#202c33]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Active Slide Preview & Caption Canvas */}
          <div
            className="relative flex min-h-[190px] flex-col items-center justify-center rounded-xl p-4 text-center text-white"
            style={{
              backgroundColor: activeDraft.mediaUrl
                ? '#0b141a'
                : activeDraft.bgColor || BG_SWATCHES[0],
            }}
          >
            {selectedMusic && (
              <div className="mb-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-black/50 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                <Music className="h-3 w-3 shrink-0 text-[#25d366]" />
                <span className="truncate">
                  {selectedMusic.title} · {selectedMusic.artist}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    stopStatusMusic();
                    setPreviewingSongId(null);
                    setSelectedMusic(undefined);
                  }}
                  aria-label="Remove status song"
                  className="ml-1 rounded-full p-0.5 hover:bg-white/20"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {(activeDraft.mediaUrl || slides.length > 1) && (
              <button
                type="button"
                onClick={() => handleRemoveDraftSlide(activeDraftIdx)}
                aria-label="Remove current slide"
                className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {activeDraft.mediaUrl && activeDraft.type === 'image' && (
              <img
                src={activeDraft.mediaUrl}
                alt="Status slide preview"
                className="mb-2 max-h-44 rounded-lg object-contain"
              />
            )}
            {activeDraft.mediaUrl && activeDraft.type === 'video' && (
              <video
                src={activeDraft.mediaUrl}
                controls
                className="mb-2 max-h-44 rounded-lg"
              />
            )}

            <textarea
              value={activeDraft.text}
              onChange={(e) => handleUpdateActiveDraft({ text: e.target.value })}
              maxLength={500}
              rows={activeDraft.mediaUrl ? 2 : 3}
              placeholder={
                activeDraft.mediaUrl
                  ? 'Add a caption for this photo/video...'
                  : 'Type a status update or add photos below...'
              }
              className="w-full resize-none bg-transparent text-center text-sm font-medium text-white placeholder:text-white/75 focus:outline-none sm:text-base"
            />
          </div>

          {/* Multi-Slide Filmstrip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {slides.map((slide, idx) => {
              const isSelected = idx === activeDraftIdx;
              return (
                <div
                  key={slide.id}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 ${
                    isSelected
                      ? 'border-[#008069] ring-2 ring-[#25d366]/35'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveDraftIdx(idx)}
                    aria-label={`Select slide ${idx + 1}`}
                    className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-white"
                    style={{
                      backgroundColor: slide.mediaUrl ? '#111b21' : slide.bgColor || '#008069',
                    }}
                  >
                    {slide.mediaUrl && slide.type === 'image' ? (
                      <img
                        src={slide.mediaUrl}
                        alt={`Slide ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    ) : slide.mediaUrl && slide.type === 'video' ? (
                      <span>Video</span>
                    ) : (
                      <span className="truncate px-1">{slide.text.trim() || 'Text'}</span>
                    )}
                  </button>
                </div>
              );
            })}

            <label className="flex h-14 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-dashed border-[#008069] px-3 text-xs font-semibold text-[#008069] hover:bg-emerald-50/70 dark:border-[#00a884] dark:text-[#00a884] dark:hover:bg-[#202c33]">
              <Plus className="h-4 w-4" />
              <span>{uploading ? 'Uploading...' : 'Add Photos'}</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleMultiMediaUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Controls Row: Color Swatches + Song Picker Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!activeDraft.mediaUrl ? (
              <div className="flex items-center gap-1.5">
                {BG_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleUpdateActiveDraft({ bgColor: c })}
                    aria-label={`Select background ${c}`}
                    className={`h-6 w-6 rounded-full border-2 ${
                      (activeDraft.bgColor || BG_SWATCHES[0]) === c
                        ? 'border-slate-900 dark:border-white'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Slide {activeDraftIdx + 1} of {slides.length}
              </span>
            )}

            <button
              type="button"
              onClick={() => setMusicPickerOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedMusic || musicPickerOpen
                  ? 'border-[#008069] bg-[#d9fdd3]/70 text-[#008069] dark:border-[#00a884] dark:bg-[#005c4b] dark:text-[#d9fdd3]'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              <span>{selectedMusic ? 'Change Song' : 'Add Song'}</span>
            </button>
          </div>

          {/* Built-in & Custom Song Picker */}
          {musicPickerOpen && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-[#202c33]/70">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Choose Background Song
                </p>
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  disabled={uploadingAudio}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#008069] hover:bg-emerald-50 dark:border-slate-600 dark:bg-[#111b21] dark:text-[#25d366]"
                >
                  <Upload className="h-3 w-3" />
                  <span>{uploadingAudio ? 'Uploading...' : 'Upload Song'}</span>
                </button>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleCustomAudioUpload}
                  className="hidden"
                />
              </div>

              <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {BUILTIN_STATUS_SONGS.map((song) => {
                  const isChosen = selectedMusic?.id === song.id;
                  const isPlaying = previewingSongId === song.id;
                  return (
                    <div
                      key={song.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        isChosen
                          ? 'border-[#008069] bg-emerald-50 dark:border-[#00a884] dark:bg-[#005c4b]/40'
                          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-[#111b21]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMusic({
                            id: song.id,
                            presetId: song.presetId,
                            title: song.title,
                            artist: song.artist,
                            durationSec: song.durationSec,
                          });
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {song.title}
                        </p>
                        <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {song.artist} · {song.mood}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleSongPreview({
                            id: song.id,
                            presetId: song.presetId,
                            title: song.title,
                            artist: song.artist,
                            durationSec: song.durationSec,
                          })
                        }
                        aria-label={isPlaying ? `Stop ${song.title}` : `Preview ${song.title}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#008069]/10 text-[#008069] hover:bg-[#008069]/20 dark:bg-[#25d366]/15 dark:text-[#25d366]"
                      >
                        {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Status Privacy
            </span>
            <select
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as 'everyone' | 'friends')}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#202c33] dark:text-slate-200"
            >
              <option value="everyone">My Contacts &amp; Public</option>
              <option value="friends">Friends Only</option>
            </select>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || uploading || uploadingAudio}
            className="h-10 w-full rounded-xl bg-[#008069] text-sm font-semibold text-white hover:bg-[#006d59] disabled:opacity-60"
          >
            {submitting
              ? 'Publishing Status...'
              : slides.length > 1
                ? `Publish ${slides.length} Status Slides (24h)`
                : 'Publish Status (24h)'}
          </button>
        </form>
      </div>
    </div>
  );
}
