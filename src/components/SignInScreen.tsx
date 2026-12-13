import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCheck,
  Globe,
  Hash,
  Heart,
  Lock,
  Mail,
  Mic,
  Moon,
  Paperclip,
  Search,
  ShieldCheck,
  Sun,
  UserCheck,
  Video,
} from 'lucide-react';
import { AVATAR_PRESETS, SIGNIN_BACKDROP_URL } from '../data/demoSeed';
import { PWAInstallButton } from './PWAInstallButton';
import type { PrivacyMode } from '../utils/chatLogic';
import {
  isValidEmailFormat,
  normalizeUsername,
  validateNickname,
  validateUsername,
} from '../utils/chatLogic';

interface SignInScreenProps {
  onGoogleSignIn: () => Promise<void>;
  onEmailAuth: (params: {
    mode: 'login' | 'signup';
    email: string;
    password: string;
    nickname?: string;
  }) => Promise<{ needsVerification?: boolean; message?: string } | void>;
  onGuestSignIn: (params: {
    email: string;
    nickname: string;
    username?: string;
    avatarUrl: string;
    avatarExplicit?: boolean;
    privacy: PrivacyMode;
  }) => Promise<void>;
  error: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

async function fileToResizedAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(typeof reader.result === 'string' ? reader.result : AVATAR_PRESETS[0].url);
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function SignInScreen({
  onGoogleSignIn,
  onEmailAuth,
  onGuestSignIn,
  error,
  darkMode,
  onToggleDarkMode,
}: SignInScreenProps) {
  const [submittingGoogle, setSubmittingGoogle] = useState(false);
  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  const [emailAuthMode, setEmailAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authNickname, setAuthNickname] = useState('');
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  const [guestOpen, setGuestOpen] = useState(false);
  const [guestEmail, setGuestEmail] = useState('');
  const [guestNickname, setGuestNickname] = useState('');
  const [guestUsername, setGuestUsername] = useState('');
  const [guestPrivacy, setGuestPrivacy] = useState<PrivacyMode>('public');
  const [guestAvatar, setGuestAvatar] = useState(AVATAR_PRESETS[0].url);
  const [guestAvatarExplicit, setGuestAvatarExplicit] = useState(false);
  const [guestSubmitting, setGuestSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const emailFormRef = useRef<HTMLFormElement | null>(null);
  const guestFormRef = useRef<HTMLFormElement | null>(null);
  const customPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const handleGoogle = async () => {
    if (submittingGoogle) return;
    setLocalError(null);
    setEmailNotice(null);
    setSubmittingGoogle(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSubmittingGoogle(false);
    }
  };

  const handleOpenEmailPanel = (defaultMode?: 'login' | 'signup') => {
    setLocalError(null);
    setEmailNotice(null);
    if (defaultMode) setEmailAuthMode(defaultMode);
    setEmailPanelOpen((prev) => {
      const next = defaultMode ? true : !prev;
      if (next) {
        setGuestOpen(false);
        setTimeout(() => {
          emailFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      }
      return next;
    });
  };

  const handleOpenGuest = () => {
    setLocalError(null);
    setEmailNotice(null);
    setGuestOpen((prev) => {
      const next = !prev;
      if (next) {
        setEmailPanelOpen(false);
        setTimeout(() => {
          guestFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      }
      return next;
    });
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setEmailNotice(null);
    if (!isValidEmailFormat(authEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (authPassword.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (emailAuthMode === 'signup' && authNickname.trim()) {
      const nickErr = validateNickname(authNickname);
      if (nickErr) {
        setLocalError(nickErr);
        return;
      }
    }
    setEmailSubmitting(true);
    try {
      const res = await onEmailAuth({
        mode: emailAuthMode,
        email: authEmail.trim(),
        password: authPassword,
        ...(emailAuthMode === 'signup' && authNickname.trim()
          ? { nickname: authNickname.trim() }
          : {}),
      });
      if (res?.needsVerification && res.message) {
        setEmailNotice(res.message);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Email authentication failed.');
    } finally {
      setEmailSubmitting(false);
    }
  };

  const handleCustomPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLocalError('Please choose an image file for your profile picture.');
      return;
    }
    setLocalError(null);
    try {
      const dataUrl = await fileToResizedAvatarDataUrl(file);
      setGuestAvatar(dataUrl);
      setGuestAvatarExplicit(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!isValidEmailFormat(guestEmail)) {
      setLocalError('Enter any valid-format email (e.g. alex@demo.mail).');
      return;
    }
    const trimmedNick = guestNickname.trim();
    if (trimmedNick.length > 0) {
      const nickErr = validateNickname(trimmedNick);
      if (nickErr) {
        setLocalError(nickErr);
        return;
      }
    }
    const normalizedUser = guestUsername ? normalizeUsername(guestUsername) : '';
    const usernameErr = validateUsername(normalizedUser);
    if (usernameErr) {
      setLocalError(usernameErr);
      return;
    }
    setGuestSubmitting(true);
    try {
      await onGuestSignIn({
        email: guestEmail.trim(),
        nickname: trimmedNick,
        ...(normalizedUser ? { username: normalizedUser } : {}),
        avatarUrl: guestAvatar,
        avatarExplicit: guestAvatarExplicit,
        privacy: guestPrivacy,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Guest sign-in failed.');
    } finally {
      setGuestSubmitting(false);
    }
  };

  const displayError = localError || error;

  return (
    <div className="min-h-screen bg-[#FCF5EB] text-[#111B21] dark:bg-[#111B21] dark:text-[#E9EDEF]">
      {/* Sticky WhatsApp.com Style Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#111B21]/10 bg-[#FCF5EB]/95 backdrop-blur-md dark:border-white/10 dark:bg-[#111B21]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          <a href="#top" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15">
              <img
                src="/pwa-192x192.png"
                alt="Binary Messenger app icon"
                className="h-full w-full scale-[1.06] rounded-full object-cover"
              />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-[#111B21] dark:text-white">
              Binary Messenger
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#111B21]/80 lg:flex dark:text-[#E9EDEF]/80">
            <a href="#features" className="transition-colors hover:text-[#111B21] dark:hover:text-white">
              Features
            </a>
            <a href="#privacy" className="transition-colors hover:text-[#111B21] dark:hover:text-white">
              Privacy
            </a>
            <a href="#codes" className="transition-colors hover:text-[#111B21] dark:hover:text-white">
              10-Digit ID &amp; Search
            </a>
            <a href="#calls" className="transition-colors hover:text-[#111B21] dark:hover:text-white">
              Calls &amp; Status
            </a>
            <a href="#faq" className="transition-colors hover:text-[#111B21] dark:hover:text-white">
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#111B21]/15 bg-white/80 text-[#111B21] transition-colors hover:bg-white dark:border-white/15 dark:bg-[#202C33] dark:text-[#E9EDEF] dark:hover:bg-[#2a3942]"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handleOpenGuest}
              className="hidden h-10 items-center gap-1.5 rounded-full border border-[#111B21]/20 bg-white px-4 text-xs font-semibold text-[#111B21] transition-colors hover:bg-slate-100 sm:inline-flex dark:border-white/20 dark:bg-[#202C33] dark:text-white dark:hover:bg-[#2a3942]"
            >
              Guest Mode
            </button>
            <button
              type="button"
              onClick={handleGoogle}
              disabled={submittingGoogle}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#111B21] bg-[#25D366] px-4 text-xs font-semibold text-[#111B21] transition-colors hover:bg-[#1fc35b] disabled:opacity-60 sm:px-5 sm:text-sm"
            >
              <span>{submittingGoogle ? 'Signing in...' : 'Log in'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-4 pt-4 pb-16 sm:px-8 sm:pt-6">
        {/* WhatsApp.com Hero Card */}
        <section className="relative overflow-hidden rounded-[28px] bg-[#111B21] text-white shadow-xl">
          <img
            src={SIGNIN_BACKDROP_URL}
            alt="People messaging privately on Binary Messenger"
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#111B21]/92 via-[#111B21]/72 to-[#111B21]/45" />

          <div className="relative z-10 grid grid-cols-1 items-center gap-10 px-6 py-12 sm:px-12 sm:py-16 lg:grid-cols-12 lg:py-20">
            <div className="lg:col-span-6">
              <h1 className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-[62px] lg:leading-[1.06]">
                Message privately
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-white/90 sm:text-lg">
                Simple, reliable, private messaging, 24-hour status updates, and HD audio &amp; video calling. Connect instantly via @username or your unique 10-digit code.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={submittingGoogle}
                  className="inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-[#111B21] bg-[#25D366] px-6 text-sm font-semibold text-[#111B21] transition-colors hover:bg-[#1fc35b] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#111B21"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                    />
                  </svg>
                  <span>{submittingGoogle ? 'Connecting Google...' : 'Continue with Google'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenEmailPanel()}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/30 bg-white/15 px-6 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
                >
                  <Mail className="h-4 w-4 text-[#25D366]" />
                  <span>{emailPanelOpen ? 'Hide Email Auth' : 'Email & Password'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenGuest}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <UserCheck className="h-4 w-4 text-[#25D366]" />
                  <span>{guestOpen ? 'Hide Guest Mode' : 'Continue as Guest'}</span>
                </button>
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="mt-5 rounded-2xl border border-rose-400/40 bg-rose-950/70 px-4 py-3 text-sm text-rose-100 backdrop-blur-sm"
                >
                  {displayError}
                </div>
              )}

              {emailNotice && (
                <div
                  role="status"
                  className="mt-5 rounded-2xl border border-emerald-400/40 bg-emerald-950/75 px-4 py-3 text-sm text-emerald-100 backdrop-blur-sm"
                >
                  {emailNotice}
                </div>
              )}
            </div>

            {/* Right Floating WhatsApp Conversation Stack */}
            <div className="space-y-3.5 lg:col-span-6 lg:pl-6">
              {/* Incoming Profile-First Bubble */}
              <div className="ml-auto max-w-md rounded-2xl rounded-tl-xs bg-white p-3.5 text-[#111B21] shadow-lg">
                <div className="flex items-center gap-2.5">
                  <img
                    src={AVATAR_PRESETS[1].url}
                    alt="Ananya Kapoor profile photo"
                    className="h-8 w-8 rounded-full object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#008069]">@ananya_k</p>
                    <p className="font-mono text-[10px] text-slate-500 tabular-nums">739-104-8261</p>
                  </div>
                  <span className="text-[10px] text-slate-400">09:42</span>
                </div>
                <p className="mt-2 text-sm leading-snug text-[#111B21]">
                  Good morning! Just shared our updated photos and posted a 24h status update with music. ☕
                </p>
                <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#FCF5EB] px-2 py-0.5 text-xs shadow-xs">
                  <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
                  <span className="text-[11px] font-medium">2</span>
                </div>
              </div>

              {/* Voice Note Pill */}
              <div className="ml-auto flex max-w-xs items-center gap-3 rounded-2xl bg-[#D9FDD3] px-4 py-3 text-[#111B21] shadow-lg">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white">
                  <Mic className="h-4 w-4" />
                </span>
                <div className="flex flex-1 items-center gap-1">
                  {[12, 22, 16, 28, 18, 26, 14, 24, 18, 12, 20, 15].map((h, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${h}px` }}
                      className="w-1 rounded-full bg-[#008069]/75"
                    />
                  ))}
                </div>
                <span className="font-mono text-[11px] font-medium text-[#111B21]/70 tabular-nums">
                  0:18
                </span>
              </div>

              {/* Outgoing Read Receipt Bubble */}
              <div className="ml-auto max-w-sm rounded-2xl rounded-tr-xs bg-[#D9FDD3] px-4 py-3 text-[#111B21] shadow-lg">
                <p className="text-sm leading-snug">
                  Got it! Let&apos;s jump on a crystal-clear HD video call — end-to-end encrypted &amp; ready.
                </p>
                <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-600">
                  <span>09:44</span>
                  <CheckCheck className="h-3.5 w-3.5 text-[#53BDEB]" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Inline Email & Password Sign Up / Log In Card */}
        {emailPanelOpen && (
          <form
            ref={emailFormRef}
            onSubmit={handleEmailSubmit}
            aria-label="Email and Password authentication"
            className="mx-auto mt-6 max-w-2xl space-y-5 rounded-[24px] border border-[#111B21]/15 bg-white p-6 shadow-md sm:p-8 dark:border-white/10 dark:bg-[#202C33]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111B21] dark:text-white">
                  {emailAuthMode === 'login' ? 'Log in with Email' : 'Create Email Account'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Use your email &amp; password to sign in or create a permanent Binary Messenger profile.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-[#FCF5EB]/70 p-1 dark:border-slate-700 dark:bg-[#111B21]">
                <button
                  type="button"
                  onClick={() => {
                    setEmailAuthMode('login');
                    setLocalError(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    emailAuthMode === 'login'
                      ? 'bg-[#008069] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmailAuthMode('signup');
                    setLocalError(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    emailAuthMode === 'signup'
                      ? 'bg-[#008069] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </div>

            <div className={`grid grid-cols-1 gap-4 ${emailAuthMode === 'signup' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              {emailAuthMode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-email-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Display Name
                  </label>
                  <input
                    id="auth-email-name"
                    type="text"
                    maxLength={32}
                    value={authNickname}
                    onChange={(e) => setAuthNickname(e.target.value)}
                    placeholder="Your name"
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-[#FCF5EB]/60 px-3 text-sm text-[#111B21] outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#111B21] dark:text-white"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email-address"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Email Address
                </label>
                <input
                  id="auth-email-address"
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-[#FCF5EB]/60 px-3 text-sm text-[#111B21] outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#111B21] dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-email-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <input
                  id="auth-email-password"
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-[#FCF5EB]/60 px-3 text-sm text-[#111B21] outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#111B21] dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={emailSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#111B21]/15 bg-[#25D366] px-6 text-sm font-semibold text-[#111B21] transition-colors hover:bg-[#1fc35b] disabled:opacity-60"
            >
              <span>
                {emailSubmitting
                  ? emailAuthMode === 'login'
                    ? 'Logging in...'
                    : 'Creating account...'
                  : emailAuthMode === 'login'
                    ? 'Log In & Open Chats'
                    : 'Create Account & Continue'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* Inline Guest Sign-In Card */}
        {guestOpen && (
          <form
            ref={guestFormRef}
            onSubmit={handleGuestSubmit}
            aria-label="Guest Mode sign-in"
            className="mx-auto mt-6 max-w-3xl space-y-5 rounded-[24px] border border-[#111B21]/15 bg-white p-6 shadow-md sm:p-8 dark:border-white/10 dark:bg-[#202C33]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111B21] dark:text-white">
                  Instant Guest Account
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Get your permanent 10-digit code immediately, load all chats, and message anyone live.
                </p>
              </div>
              <span className="rounded-full bg-[#D9FDD3] px-3 py-1 text-xs font-semibold text-[#008069] dark:bg-[#005C4B] dark:text-[#D9FDD3]">
                Real-Time Database Sync
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="guest-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Email
                </label>
                <input
                  id="guest-email"
                  type="email"
                  required
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-[#FCF5EB]/60 px-3 text-sm text-[#111B21] outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#111B21] dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="guest-nickname"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Profile Name (blank if returning)
                </label>
                <input
                  id="guest-nickname"
                  type="text"
                  maxLength={32}
                  value={guestNickname}
                  onChange={(e) => setGuestNickname(e.target.value)}
                  placeholder="Your name (or blank to resume)"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-[#FCF5EB]/60 px-3 text-sm text-[#111B21] outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#111B21] dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="guest-username"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  @Username (optional)
                </label>
                <input
                  id="guest-username"
                  type="text"
                  maxLength={24}
                  value={guestUsername}
                  onChange={(e) => setGuestUsername(normalizeUsername(e.target.value))}
                  placeholder="alex_chat"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-[#FCF5EB]/60 px-3 font-mono text-sm text-[#111B21] outline-none focus:border-[#008069] dark:border-slate-700 dark:bg-[#111B21] dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-700/60">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Profile Photo:
                </span>
                <img
                  src={guestAvatar}
                  alt="Selected profile picture"
                  className="h-9 w-9 rounded-full border-2 border-[#25D366] object-cover"
                />
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setGuestAvatar(preset.url);
                      setGuestAvatarExplicit(true);
                    }}
                    aria-label={`Select ${preset.label}`}
                    className={`overflow-hidden rounded-full border-2 transition-transform hover:scale-105 ${
                      guestAvatar === preset.url
                        ? 'border-[#008069]'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={preset.url} alt={preset.label} className="h-8 w-8 object-cover" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => customPhotoInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Upload
                </button>
                <input
                  ref={customPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCustomPhotoPick}
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGuestPrivacy('public')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    guestPrivacy === 'public'
                      ? 'border-[#008069] bg-[#D9FDD3] text-[#008069] dark:bg-[#005C4B] dark:text-[#D9FDD3]'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Public
                </button>
                <button
                  type="button"
                  onClick={() => setGuestPrivacy('private')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    guestPrivacy === 'private'
                      ? 'border-[#008069] bg-[#D9FDD3] text-[#008069] dark:bg-[#005C4B] dark:text-[#D9FDD3]'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Private
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={guestSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#111B21]/15 bg-[#25D366] px-6 text-sm font-semibold text-[#111B21] transition-colors hover:bg-[#1fc35b] disabled:opacity-60"
            >
              <span>
                {guestSubmitting
                  ? 'Signing in & generating 10-digit code...'
                  : 'Sign In & Load Chats'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* Editorial Quote Band (WhatsApp.com signature) */}
        <section id="features" className="mx-auto max-w-4xl py-14 text-center sm:py-20">
          <h2 className="font-display text-2xl font-medium tracking-tight text-[#111B21] sm:text-4xl dark:text-white [text-wrap:balance]">
            With private messaging and calling, you can be yourself, speak freely and find real profiles by live search.
          </h2>
        </section>

        {/* Dark WhatsApp.com Showcase Grid */}
        <section
          id="privacy"
          className="rounded-[28px] bg-[#111B21] px-6 py-12 text-white sm:px-12 sm:py-16 dark:bg-[#182229]"
        >
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold tracking-wider text-[#25D366] uppercase">
                Speak freely
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
                Every message shows the real profile, never just a name.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                Start typing a 10-digit code, @username, or profile name to see live database suggestions with avatars, privacy status, and instant chat or friend actions.
              </p>
              <div className="mt-6 flex items-center gap-3 text-xs text-slate-300">
                <ShieldCheck className="h-5 w-5 text-[#25D366]" />
                <span>Private profiles stay protected via chat requests &amp; block controls</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              <div id="codes" className="rounded-2xl border border-white/10 bg-[#202C33] p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366]">
                  <Search className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-white">
                  Live Code &amp; Username Suggestions
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Enter a full 10-digit code like <span className="font-mono text-[#25D366]">048-291-7350</span> or start typing <span className="font-mono text-[#25D366]">@user</span> for live database suggestions.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#202C33] p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366]">
                  <Hash className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-white">
                  Permanent 10-Digit ID + QR
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Leading-zero-safe server codes with instant QR sharing and camera scanning.
                </p>
              </div>

              <div id="calls" className="rounded-2xl border border-white/10 bg-[#202C33] p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366]">
                  <Video className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-white">
                  HD Calls &amp; 24h Status Updates
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Crystal-clear WebRTC audio &amp; video calls plus multi-photo &amp; music status updates.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#202C33] p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366]">
                  <Paperclip className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-base font-semibold text-white">
                  Voice Notes, Folders &amp; Cloud Files
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Send voice messages, PDFs, ZIPs, code snippets, starred bookmarks, and replies effortlessly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions (matches Schema.org FAQPage) */}
        <section id="faq" aria-labelledby="faq-heading" className="mt-14">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold tracking-wider text-[#008069] uppercase dark:text-[#25D366]">
              Frequently Asked Questions
            </p>
            <h2
              id="faq-heading"
              className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#111B21] sm:text-3xl dark:text-white"
            >
              Everything you need in a modern web messenger
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-[#111B21]/10 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#202C33]">
              <h3 className="font-display text-base font-semibold text-[#111B21] dark:text-white">
                What makes Binary Messenger a fast WhatsApp-style web messenger?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Binary Messenger works directly in your browser or as an installable app on phone and desktop with instant chats, group conversations, multi-photo album grids, voice notes, read receipts, and 24-hour status updates with background music.
              </p>
            </article>

            <article className="rounded-2xl border border-[#111B21]/10 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#202C33]">
              <h3 className="font-display text-base font-semibold text-[#111B21] dark:text-white">
                How do 10-digit IDs and live profile search work?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Every Binary Messenger profile gets a permanent 10-digit code and optional @username. Anyone can search your code or handle to see your real profile and send a message or chat request.
              </p>
            </article>

            <article className="rounded-2xl border border-[#111B21]/10 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#202C33]">
              <h3 className="font-display text-base font-semibold text-[#111B21] dark:text-white">
                Does Binary Messenger support HD audio and video calls?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Yes. Binary Messenger includes peer-to-peer WebRTC voice and video calling with TURN support, ringback tones, and selectable or custom call ringtones.
              </p>
            </article>

            <article className="rounded-2xl border border-[#111B21]/10 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#202C33]">
              <h3 className="font-display text-base font-semibold text-[#111B21] dark:text-white">
                Can I use Binary Messenger as a business messenger?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Yes. You can switch on Business Mode in Settings to configure business hours, greeting and away auto-replies, quick reply shortcuts, chat labels, and a product catalog.
              </p>
            </article>
          </div>
        </section>

        {/* Compact Footer */}
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[#111B21]/10 pt-8 text-xs text-slate-600 dark:border-white/10 dark:text-slate-400">
          <div className="flex items-center gap-2 font-semibold text-[#111B21] dark:text-white">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full">
              <img
                src="/pwa-192x192.png"
                alt="Binary Messenger logo"
                className="h-full w-full scale-[1.06] rounded-full object-cover"
              />
            </span>
            <span>Binary Messenger · Free Private Chat, Status &amp; Calls</span>
          </div>
          <p>Protected 10-digit codes · Real-time presence · WebRTC HD calls</p>
        </footer>
      </main>
    </div>
  );
}
