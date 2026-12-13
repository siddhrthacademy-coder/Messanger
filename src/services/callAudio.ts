import type { RingtoneSetting } from '../types/chat';

export interface BuiltinRingtonePreset extends RingtoneSetting {
  description: string;
  waveform: OscillatorType;
  cycleMs: number;
  notes: { offsetMs: number; freq: number; durationMs: number; gain?: number }[];
}

export const BUILTIN_RINGTONES: BuiltinRingtonePreset[] = [
  {
    id: 'classic_ghanti',
    presetId: 'classic_ghanti',
    title: 'Classic Bell (Ghanti)',
    description: 'Traditional double-ring telephone bell cadence',
    waveform: 'triangle',
    cycleMs: 2600,
    notes: [
      { offsetMs: 0, freq: 784.0, durationMs: 110, gain: 0.14 },
      { offsetMs: 95, freq: 987.77, durationMs: 110, gain: 0.14 },
      { offsetMs: 190, freq: 784.0, durationMs: 110, gain: 0.14 },
      { offsetMs: 285, freq: 987.77, durationMs: 130, gain: 0.14 },
      { offsetMs: 560, freq: 784.0, durationMs: 110, gain: 0.14 },
      { offsetMs: 655, freq: 987.77, durationMs: 110, gain: 0.14 },
      { offsetMs: 750, freq: 784.0, durationMs: 110, gain: 0.14 },
      { offsetMs: 845, freq: 987.77, durationMs: 140, gain: 0.14 },
    ],
  },
  {
    id: 'relay_marimba',
    presetId: 'relay_marimba',
    title: 'Binary Marimba',
    description: 'Crisp warm marimba arpeggio melody',
    waveform: 'sine',
    cycleMs: 2500,
    notes: [
      { offsetMs: 0, freq: 523.25, durationMs: 140, gain: 0.15 },
      { offsetMs: 150, freq: 659.25, durationMs: 140, gain: 0.15 },
      { offsetMs: 300, freq: 783.99, durationMs: 150, gain: 0.16 },
      { offsetMs: 470, freq: 1046.5, durationMs: 220, gain: 0.16 },
      { offsetMs: 740, freq: 783.99, durationMs: 140, gain: 0.14 },
      { offsetMs: 900, freq: 1046.5, durationMs: 260, gain: 0.16 },
    ],
  },
  {
    id: 'digital_pulse',
    presetId: 'digital_pulse',
    title: 'Digital Pulse',
    description: 'Modern clean triple chime pulse',
    waveform: 'sine',
    cycleMs: 2400,
    notes: [
      { offsetMs: 0, freq: 880.0, durationMs: 130, gain: 0.13 },
      { offsetMs: 170, freq: 1174.66, durationMs: 130, gain: 0.13 },
      { offsetMs: 340, freq: 1318.51, durationMs: 210, gain: 0.14 },
      { offsetMs: 720, freq: 880.0, durationMs: 130, gain: 0.13 },
      { offsetMs: 890, freq: 1174.66, durationMs: 130, gain: 0.13 },
      { offsetMs: 1060, freq: 1318.51, durationMs: 210, gain: 0.14 },
    ],
  },
  {
    id: 'soft_chime',
    presetId: 'soft_chime',
    title: 'Soft Chime',
    description: 'Gentle melodic glass chime',
    waveform: 'sine',
    cycleMs: 2800,
    notes: [
      { offsetMs: 0, freq: 587.33, durationMs: 240, gain: 0.13 },
      { offsetMs: 220, freq: 739.99, durationMs: 240, gain: 0.13 },
      { offsetMs: 440, freq: 880.0, durationMs: 320, gain: 0.14 },
      { offsetMs: 820, freq: 1174.66, durationMs: 380, gain: 0.14 },
    ],
  },
  {
    id: 'zen_harp',
    presetId: 'zen_harp',
    title: 'Zen Harp',
    description: 'Ascending calm harp pluck pattern',
    waveform: 'triangle',
    cycleMs: 2800,
    notes: [
      { offsetMs: 0, freq: 392.0, durationMs: 200, gain: 0.11 },
      { offsetMs: 140, freq: 493.88, durationMs: 200, gain: 0.11 },
      { offsetMs: 280, freq: 587.33, durationMs: 200, gain: 0.12 },
      { offsetMs: 420, freq: 783.99, durationMs: 340, gain: 0.13 },
      { offsetMs: 840, freq: 987.77, durationMs: 380, gain: 0.12 },
    ],
  },
];

export const DEFAULT_RINGTONE: RingtoneSetting = {
  id: 'classic_ghanti',
  presetId: 'classic_ghanti',
  title: 'Classic Bell (Ghanti)',
};

export function resolveRingtonePreset(ringtone?: RingtoneSetting | null): BuiltinRingtonePreset {
  const key = ringtone?.presetId || ringtone?.id || 'classic_ghanti';
  return BUILTIN_RINGTONES.find((r) => r.id === key || r.presetId === key) || BUILTIN_RINGTONES[0];
}

export function isSafeCustomRingtoneUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/storage/file/')) return true;
  if (trimmed.startsWith('blob:')) return true;
  return /^https?:\/\//i.test(trimmed);
}

let activeCtx: AudioContext | null = null;
let activeCycleTimer: ReturnType<typeof setInterval> | null = null;
let activeNoteTimers: ReturnType<typeof setTimeout>[] = [];
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeMode: 'idle' | 'incoming' | 'ringback' | 'preview' = 'idle';

function getAudioContextCtor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

export function getActiveCallAudioMode(): typeof activeMode {
  return activeMode;
}

export function stopCallAudio(): void {
  activeMode = 'idle';
  if (activeCycleTimer) {
    clearInterval(activeCycleTimer);
    activeCycleTimer = null;
  }
  while (activeNoteTimers.length > 0) {
    const t = activeNoteTimers.pop();
    if (t) clearTimeout(t);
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
      // Ignore cleanup errors
    }
    activeHtmlAudio = null;
  }
}

function scheduleSynthRingtoneCycle(
  ctx: AudioContext,
  preset: BuiltinRingtonePreset,
): void {
  preset.notes.forEach((n) => {
    const t = setTimeout(() => {
      if (!activeCtx || activeCtx !== ctx || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = preset.waveform;
      osc.frequency.setValueAtTime(n.freq, now);

      const peak = n.gain ?? 0.13;
      const durSec = Math.max(0.08, n.durationMs / 1000);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durSec + 0.02);
    }, n.offsetMs);
    activeNoteTimers.push(t);
  });
}

function startSynthRingtoneLoop(preset: BuiltinRingtonePreset, repeat: boolean): void {
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    activeCtx = ctx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    scheduleSynthRingtoneCycle(ctx, preset);
    if (repeat) {
      activeCycleTimer = setInterval(() => {
        if (!activeCtx || activeCtx !== ctx || ctx.state === 'closed') return;
        scheduleSynthRingtoneCycle(ctx, preset);
      }, preset.cycleMs);
    } else {
      const autoStop = setTimeout(() => {
        if (activeCtx === ctx && activeMode === 'preview') {
          stopCallAudio();
        }
      }, Math.min(2800, preset.cycleMs));
      activeNoteTimers.push(autoStop);
    }
  } catch {
    // Ignore restricted audio environments
  }
}

/**
 * Plays incoming call ringtone (custom uploaded audio file if configured, otherwise chosen preset).
 */
export function playIncomingRingtone(
  ringtone?: RingtoneSetting | null,
  options?: { onPlaybackBlocked?: () => void },
): void {
  stopCallAudio();
  activeMode = 'incoming';

  if (ringtone?.audioUrl && isSafeCustomRingtoneUrl(ringtone.audioUrl)) {
    try {
      const audio = new Audio(ringtone.audioUrl);
      audio.loop = true;
      audio.volume = 0.85;
      activeHtmlAudio = audio;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (activeHtmlAudio === audio) {
            activeHtmlAudio = null;
          }
          startSynthRingtoneLoop(resolveRingtonePreset(ringtone), true);
          options?.onPlaybackBlocked?.();
        });
      }
      return;
    } catch {
      // Fallback to built-in synthesized preset below
    }
  }

  startSynthRingtoneLoop(resolveRingtonePreset(ringtone), true);
}

/**
 * Plays realistic dual-tone outgoing ringback ("ghanti": ring-ring ... pause) while waiting for peer to answer.
 */
export function playOutgoingRingbackTone(): void {
  stopCallAudio();
  activeMode = 'ringback';
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    activeCtx = ctx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const triggerRingBurst = (startOffsetSec: number, durationSec: number) => {
      if (!activeCtx || activeCtx !== ctx || ctx.state === 'closed') return;
      const start = ctx.currentTime + startOffsetSec;
      const end = start + durationSec;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      // Standard dual-frequency telephone ringback tone (440 Hz + 480 Hz)
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(440, start);
      osc2.frequency.setValueAtTime(480, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.075, start + 0.025);
      gain.gain.setValueAtTime(0.075, Math.max(start + 0.03, end - 0.03));
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(start);
      osc2.start(start);
      osc1.stop(end + 0.02);
      osc2.stop(end + 0.02);
    };

    const runRingbackCycle = () => {
      if (!activeCtx || activeCtx !== ctx || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      // Classic cadence: double ring ("trrring-trrring") followed by pause
      triggerRingBurst(0.05, 0.42);
      triggerRingBurst(0.68, 0.42);
    };

    runRingbackCycle();
    activeCycleTimer = setInterval(runRingbackCycle, 3200);
  } catch {
    // Ignore audio context errors cleanly
  }
}

/**
 * Plays a short non-looping preview of a built-in or custom ringtone inside Settings.
 */
export function previewRingtone(
  ringtone: RingtoneSetting,
  onEnded?: () => void,
): void {
  stopCallAudio();
  activeMode = 'preview';

  if (ringtone.audioUrl && isSafeCustomRingtoneUrl(ringtone.audioUrl)) {
    try {
      const audio = new Audio(ringtone.audioUrl);
      audio.loop = false;
      audio.volume = 0.85;
      activeHtmlAudio = audio;
      audio.onended = () => {
        if (activeHtmlAudio === audio) {
          stopCallAudio();
          onEnded?.();
        }
      };
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          stopCallAudio();
          onEnded?.();
        });
      }
      const maxPreviewTimer = setTimeout(() => {
        if (activeHtmlAudio === audio) {
          stopCallAudio();
          onEnded?.();
        }
      }, 6500);
      activeNoteTimers.push(maxPreviewTimer);
      return;
    } catch {
      // Fallback to preset
    }
  }

  const preset = resolveRingtonePreset(ringtone);
  startSynthRingtoneLoop(preset, false);
  const doneTimer = setTimeout(() => {
    onEnded?.();
  }, Math.min(2800, preset.cycleMs));
  activeNoteTimers.push(doneTimer);
}
