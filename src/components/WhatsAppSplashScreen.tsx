import { Lock } from 'lucide-react';

interface WhatsAppSplashScreenProps {
  progressPct: number;
  stageText: string;
}

export function WhatsAppSplashScreen({
  progressPct,
  stageText,
}: WhatsAppSplashScreenProps) {
  const clampedPct = Math.max(8, Math.min(100, Math.round(progressPct)));

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[#f0f2f5] text-[#111b21] dark:bg-[#111b21] dark:text-[#e9edef]"
    >
      {/* Mobile (<768px): Centered app icon only */}
      <div className="flex min-h-screen items-center justify-center px-6 md:hidden">
        <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-full shadow-lg ring-4 ring-[#008069]/15 dark:ring-[#25d366]/20">
          <img
            src="/assets/aistudio/icon_432f4494.png"
            alt="Relay app icon"
            className="h-full w-full scale-[1.06] rounded-full object-cover"
          />
        </div>
      </div>

      {/* Desktop (md+): Full WhatsApp Web loading screen */}
      <div className="hidden min-h-screen flex-col items-center justify-between px-6 py-12 md:flex">
        <div />

        <div className="flex w-full max-w-xs flex-col items-center text-center">
          <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full shadow-md ring-4 ring-[#008069]/15 dark:ring-[#25d366]/20">
            <img
              src="/assets/aistudio/icon_432f4494.png"
              alt="Relay app icon"
              className="h-full w-full scale-[1.06] rounded-full object-cover"
            />
          </div>

          <h1 className="mt-6 font-display text-xl font-semibold tracking-tight text-[#111b21] dark:text-white">
            Relay Web
          </h1>

          <div
            aria-label="Loading progress"
            className="mt-5 h-1 w-full overflow-hidden rounded-full bg-slate-300/80 dark:bg-[#202c33]"
          >
            <div
              className="h-full rounded-full bg-[#00a884] transition-all duration-300 ease-out dark:bg-[#25d366]"
              style={{ width: `${clampedPct}%` }}
            />
          </div>

          <p className="mt-3 text-xs font-medium text-slate-600 dark:text-slate-300">
            {stageText}
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Lock className="h-3.5 w-3.5" />
          <span>End-to-end encrypted</span>
        </div>
      </div>
    </div>
  );
}
