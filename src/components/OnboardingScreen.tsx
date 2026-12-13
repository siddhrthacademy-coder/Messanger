import React, { useEffect, useState } from 'react';
import { AlertCircle, Briefcase, Check, ChevronDown, ChevronUp, Globe, Lock, ShieldCheck, Upload } from 'lucide-react';
import type { BusinessProfile, UserProfile } from '../types/chat';
import { AVATAR_PRESETS } from '../data/demoSeed';
import { BUSINESS_CATEGORIES, defaultBusinessProfile } from '../utils/businessLogic';
import {
  formatCodeSpaced,
  generateUniqueCode,
  isValidUniqueCode,
  normalizeUsername,
  PrivacyMode,
  validateNickname,
  validateUsername,
} from '../utils/chatLogic';
import { generateServerUniqueCode } from '../services/relayApi';
import { uploadMediaWithProgress } from '../services/mediaStorage';
import { Avatar } from './Avatar';

interface OnboardingScreenProps {
  uid: string;
  email: string;
  defaultNickname: string;
  defaultAvatarUrl: string;
  isDemoMode: boolean;
  onComplete: (data: {
    nickname: string;
    username?: string;
    avatarUrl: string;
    uniqueCode: string;
    privacy: PrivacyMode;
    bio: string;
    businessProfile?: BusinessProfile;
  }) => Promise<UserProfile>;
  onSignOut: () => void;
}

async function normalizeAvatarImageFile(file: File): Promise<File> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.88,
      );
    };
    img.src = objectUrl;
  });
}

export function OnboardingScreen({
  uid,
  email,
  defaultNickname,
  defaultAvatarUrl,
  isDemoMode,
  onComplete,
  onSignOut,
}: OnboardingScreenProps) {
  const [nickname, setNickname] = useState(defaultNickname.slice(0, 32));
  const [username, setUsername] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(defaultAvatarUrl || AVATAR_PRESETS[0].url);
  const [uniqueCode, setUniqueCode] = useState(() =>
    isDemoMode ? generateUniqueCode() : '',
  );
  const [loadingCode, setLoadingCode] = useState(!isDemoMode);
  const [privacy, setPrivacy] = useState<PrivacyMode>('public');
  const [bio, setBio] = useState('');
  const [businessExpanded, setBusinessExpanded] = useState(false);
  const [businessEnabled, setBusinessEnabled] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [businessCategory, setBusinessCategory] = useState<string>(BUSINESS_CATEGORIES[0]);
  const [businessDescription, setBusinessDescription] = useState('');
  const [businessHours, setBusinessHours] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode) return;
    let cancelled = false;
    setLoadingCode(true);
    generateServerUniqueCode()
      .then((code) => {
        if (!cancelled) setUniqueCode(code);
      })
      .catch(() => {
        if (!cancelled) setUniqueCode(generateUniqueCode());
      })
      .finally(() => {
        if (!cancelled) setLoadingCode(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, isDemoMode]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file for your profile picture.');
      return;
    }
    setError(null);
    setUploadingAvatar(true);
    try {
      const normalized = await normalizeAvatarImageFile(file);
      const uploaded = await uploadMediaWithProgress(normalized, {
        folder: 'avatars',
        isDemoMode,
      });
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload profile image.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nicknameErr = validateNickname(nickname);
    if (nicknameErr) {
      setError(nicknameErr);
      return;
    }
    const uErr = validateUsername(username);
    if (uErr) {
      setError(uErr);
      return;
    }
    if (!isValidUniqueCode(uniqueCode)) {
      setError('Wait for your server-assigned 10-digit code to finish generating.');
      return;
    }

    if (businessEnabled && !businessName.trim()) {
      setError('Enter a business name or turn off Business Account setup.');
      setBusinessExpanded(true);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const businessProfile: BusinessProfile | undefined = businessEnabled
        ? {
            ...defaultBusinessProfile(),
            enabled: true,
            businessName: businessName.trim().slice(0, 64),
            category: businessCategory,
            description: businessDescription.trim().slice(0, 400),
            hours: businessHours.trim().slice(0, 120),
          }
        : undefined;
      await onComplete({
        nickname: nickname.trim(),
        ...(username ? { username } : {}),
        avatarUrl,
        uniqueCode,
        privacy,
        bio: bio.trim(),
        ...(businessProfile ? { businessProfile } : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete onboarding.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
              Account Setup · {email}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Configure your Binary Messenger identity
            </h1>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Sign Out
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Profile Image */}
          <div>
            <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
              Profile Image
            </span>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <Avatar src={avatarUrl} name={nickname || 'User'} size="xl" />
              <div className="flex flex-col gap-2.5">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0">
                  <Upload className="h-4 w-4" />
                  <span>{uploadingAvatar ? 'Uploading...' : 'Upload Custom Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    disabled={uploadingAvatar}
                    className="hidden"
                  />
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Presets:</span>
                  {AVATAR_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAvatarUrl(preset.url)}
                      aria-label={`Choose ${preset.label} avatar`}
                      className={`overflow-hidden rounded-full border-2 transition-transform hover:scale-105 ${
                        avatarUrl === preset.url
                          ? 'border-teal-600'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="h-8 w-8 object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="onboarding-nickname"
                className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Nickname
              </label>
              <input
                id="onboarding-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={32}
                required
                placeholder="Enter your display nickname"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none transition-colors focus:border-teal-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="onboarding-username"
                className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Username (Optional)
              </label>
              <input
                id="onboarding-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                maxLength={24}
                placeholder="e.g. aarav_dev"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 font-mono text-sm text-slate-900 outline-none transition-colors focus:border-teal-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Permanent Server-Assigned 10-Digit Unique Code */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>Your Permanent 10-Digit ID</span>
              </div>
              <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                {loadingCode ? 'Allocating...' : 'Reserved & Immutable'}
              </span>
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tracking-widest text-slate-900 tabular-nums dark:text-slate-100">
              {loadingCode ? '----------' : formatCodeSpaced(uniqueCode)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Generated securely by the server with leading-zero preservation. Once your profile is created, this ID never changes.
            </p>
          </div>

          {/* Public vs Private Privacy Mode */}
          <div>
            <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
              ID Visibility &amp; Chat Access
            </span>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPrivacy('public')}
                aria-pressed={privacy === 'public'}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                  privacy === 'public'
                    ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Globe className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    <span>Public ID</span>
                  </div>
                  {privacy === 'public' && (
                    <Check className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Anyone with your 10-digit code can open a direct chat immediately.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPrivacy('private')}
                aria-pressed={privacy === 'private'}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                  privacy === 'private'
                    ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Lock className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    <span>Private ID</span>
                  </div>
                  {privacy === 'private' && (
                    <Check className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Incoming chats send a request first; messaging unlocks once you accept.
                </p>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="onboarding-bio"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Bio / Status Note (Optional)
            </label>
            <input
              id="onboarding-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={160}
              placeholder="e.g. Available for design reviews and audio calls"
              className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none transition-colors focus:border-teal-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Optional Opt-In Business Account Setup */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() => setBusinessExpanded((v) => !v)}
              aria-expanded={businessExpanded}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
            >
              <div className="flex items-center gap-2.5">
                <Briefcase className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Set up as a Business Account (Optional)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Add catalog items, quick replies, and automated greeting or away messages anytime.
                  </p>
                </div>
              </div>
              {businessExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>

            {businessExpanded && (
              <div className="space-y-3 border-t border-slate-200 px-4 py-3.5 dark:border-slate-800">
                <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Enable Binary Messenger Business Profile
                  </span>
                  <input
                    type="checkbox"
                    checked={businessEnabled}
                    onChange={(e) => {
                      setBusinessEnabled(e.target.checked);
                      if (e.target.checked && !businessName.trim() && nickname.trim()) {
                        setBusinessName(nickname.trim());
                      }
                    }}
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>

                {businessEnabled && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="onboarding-biz-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Business Name
                      </label>
                      <input
                        id="onboarding-biz-name"
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        maxLength={64}
                        placeholder="e.g. Siddharth Studio"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboarding-biz-cat"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Category
                      </label>
                      <select
                        id="onboarding-biz-cat"
                        value={businessCategory}
                        onChange={(e) => setBusinessCategory(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {BUSINESS_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="onboarding-biz-hours"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Business Hours (Optional)
                      </label>
                      <input
                        id="onboarding-biz-hours"
                        type="text"
                        value={businessHours}
                        onChange={(e) => setBusinessHours(e.target.value)}
                        maxLength={120}
                        placeholder="Mon-Sat 9:00 AM - 7:00 PM"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboarding-biz-desc"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Short Description (Optional)
                      </label>
                      <input
                        id="onboarding-biz-desc"
                        type="text"
                        value={businessDescription}
                        onChange={(e) => setBusinessDescription(e.target.value)}
                        maxLength={400}
                        placeholder="What do you offer?"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Optional Opt-In Business Account Setup */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() => setBusinessExpanded((v) => !v)}
              aria-expanded={businessExpanded}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
            >
              <div className="flex items-center gap-2.5">
                <Briefcase className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Set up as a Business Account (Optional)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Add catalog items, quick replies, and automated greeting or away messages anytime.
                  </p>
                </div>
              </div>
              {businessExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>

            {businessExpanded && (
              <div className="space-y-3 border-t border-slate-200 px-4 py-3.5 dark:border-slate-800">
                <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Enable Binary Messenger Business Profile
                  </span>
                  <input
                    type="checkbox"
                    checked={businessEnabled}
                    onChange={(e) => {
                      setBusinessEnabled(e.target.checked);
                      if (e.target.checked && !businessName.trim() && nickname.trim()) {
                        setBusinessName(nickname.trim());
                      }
                    }}
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>

                {businessEnabled && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="onboarding-biz-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Business Name
                      </label>
                      <input
                        id="onboarding-biz-name"
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        maxLength={64}
                        placeholder="e.g. Siddharth Studio"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboarding-biz-cat"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Category
                      </label>
                      <select
                        id="onboarding-biz-cat"
                        value={businessCategory}
                        onChange={(e) => setBusinessCategory(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {BUSINESS_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="onboarding-biz-hours"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Business Hours (Optional)
                      </label>
                      <input
                        id="onboarding-biz-hours"
                        type="text"
                        value={businessHours}
                        onChange={(e) => setBusinessHours(e.target.value)}
                        maxLength={120}
                        placeholder="Mon-Sat 9:00 AM - 7:00 PM"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="onboarding-biz-desc"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Short Description (Optional)
                      </label>
                      <input
                        id="onboarding-biz-desc"
                        type="text"
                        value={businessDescription}
                        onChange={(e) => setBusinessDescription(e.target.value)}
                        maxLength={400}
                        placeholder="What do you offer?"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting || uploadingAvatar || loadingCode}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-teal-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? 'Creating Profile...' : 'Continue to Binary Messenger'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
