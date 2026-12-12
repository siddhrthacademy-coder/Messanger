import type { StatusMusicTrack } from '../types/chat';

export interface PresetStatusSong extends StatusMusicTrack {
  mood: string;
  tempoMs: number;
  notes: number[];
  waveform: 'sine' | 'triangle';
}

export const BUILTIN_STATUS_SONGS: PresetStatusSong[] = [
  {
    id: 'lofi_breeze',
    presetId: 'lofi_breeze',
    title: 'Lo-Fi Sunset',
    artist: 'Chill Beats',
    mood: 'Relaxed',
    durationSec: 30,
    tempoMs: 520,
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 349.23],
    waveform: 'sine',
  },
  {
    id: 'acoustic_glow',
    presetId: 'acoustic_glow',
    title: 'Golden Acoustic',
    artist: 'Warm Strings',
    mood: 'Feel Good',
    durationSec: 30,
    tempoMs: 420,
    notes: [293.66, 369.99, 440.0, 587.33, 440.0, 369.99, 329.63, 440.0],
    waveform: 'triangle',
  },
  {
    id: 'midnight_piano',
    presetId: 'midnight_piano',
    title: 'Midnight Piano',
    artist: 'Soft Keys',
    mood: 'Dreamy',
    durationSec: 30,
    tempoMs: 600,
    notes: [220.0, 261.63, 329.63, 440.0, 392.0, 329.63, 246.94, 293.66],
    waveform: 'sine',
  },
  {
    id: 'upbeat_vibe',
    presetId: 'upbeat_vibe',
    title: 'Morning Vibe',
    artist: 'Indi Pop',
    mood: 'Upbeat',
    durationSec: 30,
    tempoMs: 320,
    notes: [329.63, 392.0, 493.88, 659.25, 587.33, 493.88, 392.0, 523.25],
    waveform: 'triangle',
  },
  {
    id: 'ambient_dream',
    presetId: 'ambient_dream',
    title: 'Starlight Drift',
    artist: 'Ambient Synth',
    mood: 'Calm',
    durationSec: 30,
    tempoMs: 680,
    notes: [196.0, 246.94, 293.66, 392.0, 329.63, 293.66, 220.0, 246.94],
    waveform: 'sine',
  },
];

let activeCtx: AudioContext | null = null;
let activeInterval: ReturnType<typeof setInterval> | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;

export function stopStatusMusic(): void {
  if (activeInterval) {
    clearInterval(activeInterval);
    activeInterval = null;
  }
  if (activeCtx) {
    activeCtx.close().catch(() => {});
    activeCtx = null;
  }
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {
      // Ignore audio pause errors
    }
    activeHtmlAudio = null;
  }
}

export function playStatusMusic(
  track: StatusMusicTrack | undefined | null,
  opts: { muted?: boolean } = {},
): void {
  stopStatusMusic();
  if (!track || opts.muted) return;

  if (track.audioUrl) {
    try {
      const audio = new Audio(track.audioUrl);
      audio.loop = true;
      audio.volume = 0.72;
      activeHtmlAudio = audio;
      audio.play().catch(() => {});
      return;
    } catch {
      // Fall back to synthesized preset if browser blocks HTMLAudio
    }
  }

  const preset =
    BUILTIN_STATUS_SONGS.find((s) => s.presetId === (track.presetId || track.id)) ||
    BUILTIN_STATUS_SONGS[0];

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    activeCtx = ctx;
    let step = 0;

    const triggerNote = () => {
      if (!activeCtx || activeCtx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const freq = preset.notes[step % preset.notes.length];
      step += 1;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = preset.waveform;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.25, preset.tempoMs / 1000));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + Math.max(0.28, preset.tempoMs / 1000 + 0.05));
    };

    triggerNote();
    activeInterval = setInterval(triggerNote, preset.tempoMs);
  } catch {
    // Ignore autoplay / audio context restrictions gracefully
  }
}
