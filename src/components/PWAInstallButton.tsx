import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'icon' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const iosGuideModal = showIOSGuide ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install Binary Messenger on iPhone or iPad"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#202c33]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Binary Messenger app icon"
              className="h-9 w-9 rounded-full object-cover"
            />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Install Binary Messenger
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">iPhone &amp; iPad Safari</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            aria-label="Close install instructions"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mt-4 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
          <li className="flex items-start gap-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#008069] text-xs font-bold text-white">
              1
            </span>
            <span>
              Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-[#008069]" />{' '}
              <strong>Share</strong> button in the Safari toolbar.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#008069] text-xs font-bold text-white">
              2
            </span>
            <span>
              Scroll down and tap <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#008069] text-xs font-bold text-white">
              3
            </span>
            <span>
              Tap <strong>Add</strong> to launch Binary Messenger full-screen like a native app.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={() => setShowIOSGuide(false)}
          className="mt-5 w-full rounded-xl bg-[#008069] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#006d59]"
        >
          Got it
        </button>
      </div>
    </div>
  ) : null;

  if (variant === 'card') {
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Install Binary Messenger App (PWA)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isInstalled
                  ? 'Running in standalone app mode on your device.'
                  : isInstallable
                    ? 'Install on your home screen or desktop for instant standalone launch & offline access.'
                    : isIOS
                      ? 'Add Binary Messenger to your iPhone or iPad home screen via Safari.'
                      : 'Install directly from your browser address bar or menu ("Install Binary Messenger").'}
              </p>
            </div>
          </div>

          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Installed
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#008069] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#006d59]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          ) : isIOS ? (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install on iOS</span>
            </button>
          ) : null}
        </div>
        {iosGuideModal}
      </>
    );
  }

  if (isInstalled) {
    return null;
  }

  if (variant === 'icon') {
    if (!isInstallable && !isIOS) return null;
    return (
      <>
        <button
          type="button"
          onClick={isInstallable ? install : () => setShowIOSGuide(true)}
          aria-label={isInstallable ? 'Install Binary Messenger app' : 'Install on iOS'}
          title={isInstallable ? 'Install Binary Messenger' : 'Install on iOS'}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-[#008069] hover:bg-teal-50 dark:text-[#25d366] dark:hover:bg-[#2a3942]"
        >
          <Download className="h-5 w-5" />
        </button>
        {iosGuideModal}
      </>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#111B21]/20 bg-white px-3.5 text-xs font-semibold text-[#111B21] transition-colors hover:bg-slate-100 dark:border-white/20 dark:bg-[#202C33] dark:text-white dark:hover:bg-[#2a3942]"
      >
        <Download className="h-3.5 w-3.5 text-[#008069] dark:text-[#25D366]" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#111B21]/20 bg-white px-3.5 text-xs font-semibold text-[#111B21] transition-colors hover:bg-slate-100 dark:border-white/20 dark:bg-[#202C33] dark:text-white dark:hover:bg-[#2a3942]"
        >
          <Download className="h-3.5 w-3.5 text-[#008069] dark:text-[#25D366]" />
          <span>Install on iOS</span>
        </button>
        {iosGuideModal}
      </>
    );
  }

  return null;
};
