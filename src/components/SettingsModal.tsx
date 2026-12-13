import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Bell,
  Briefcase,
  Check,
  Copy,
  Globe,
  Loader2,
  Lock,
  LogOut,
  Music,
  Palette,
  PhoneCall,
  Play,
  Plus,
  QrCode,
  Shield,
  Square,
  Store,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AccentColor,
  BlockRecord,
  BusinessAutomationSettings,
  BusinessCatalogItem,
  BusinessProfile,
  BusinessQuickReply,
  ChatWallpaper,
  FontSizeChoice,
  RingtoneSetting,
  ThemeChoice,
  UserProfile,
  UserSettings,
  VisibilityScope,
} from '../types/chat';
import { AVATAR_PRESETS } from '../data/demoSeed';
import { PWAInstallButton } from './PWAInstallButton';
import {
  BUSINESS_CATEGORIES,
  defaultBusinessAutomation,
  defaultBusinessProfile,
} from '../utils/businessLogic';
import {
  formatCodeSpaced,
  isValidUniqueCode,
  normalizeUsername,
  PrivacyMode,
  validateNickname,
  validateUsername,
} from '../utils/chatLogic';
import { checkCodeAvailability } from '../services/relayApi';
import { uploadMediaWithProgress } from '../services/mediaStorage';
import { requestDesktopNotificationPermission } from '../services/notifications';
import {
  BUILTIN_RINGTONES,
  DEFAULT_RINGTONE,
  playOutgoingRingbackTone,
  previewRingtone,
  stopCallAudio,
} from '../services/callAudio';
import { Avatar } from './Avatar';

interface SettingsModalProps {
  open: boolean;
  profile: UserProfile;
  email: string;
  settings: UserSettings;
  blocks: BlockRecord[];
  peers: Record<string, UserProfile>;
  activeSessions: { id: string; label: string; lastActiveAt: string }[];
  isDemoMode: boolean;
  onClose: () => void;
  onOpenQr: () => void;
  onSaveAll: (params: {
    nickname: string;
    username?: string;
    uniqueCode?: string;
    avatarUrl: string;
    privacy: PrivacyMode;
    bio: string;
    businessProfile?: BusinessProfile;
    settings: UserSettings;
  }) => Promise<void>;
  onUnblock: (targetUid: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

type SettingsTab = 'profile' | 'business' | 'appearance' | 'notifications' | 'privacy' | 'account';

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

export function SettingsModal({
  open,
  profile,
  email,
  settings,
  blocks,
  peers,
  activeSessions,
  isDemoMode,
  onClose,
  onOpenQr,
  onSaveAll,
  onUnblock,
  onSignOut,
  onDeleteAccount,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [nickname, setNickname] = useState(profile.nickname);
  const [username, setUsername] = useState(profile.username || '');
  const [uniqueCode, setUniqueCode] = useState(profile.uniqueCode);
  const [codeCheckStatus, setCodeCheckStatus] = useState<
    'unchanged' | 'incomplete' | 'checking' | 'available' | 'taken' | 'error'
  >('unchanged');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [privacy, setPrivacy] = useState<PrivacyMode>(profile.privacy);
  const [bio, setBio] = useState(profile.bio || '');
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(() => ({
    ...defaultBusinessProfile(),
    ...(profile.businessProfile || {}),
  }));
  const [localSettings, setLocalSettings] = useState<UserSettings>(() => ({
    ...settings,
    businessTools: {
      ...defaultBusinessAutomation(),
      ...(settings.businessTools || {}),
    },
  }));
  const [copiedCode, setCopiedCode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingRingtone, setUploadingRingtone] = useState(false);
  const [uploadingCatalogImg, setUploadingCatalogImg] = useState(false);
  const [previewingAudioId, setPreviewingAudioId] = useState<string | null>(null);
  const [newCatTitle, setNewCatTitle] = useState('');
  const [newCatPrice, setNewCatPrice] = useState('');
  const [newCatCurrency, setNewCatCurrency] = useState('INR');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatImgUrl, setNewCatImgUrl] = useState('');
  const [newQrShortcut, setNewQrShortcut] = useState('');
  const [newQrMessage, setNewQrMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      stopCallAudio();
      setPreviewingAudioId(null);
      return;
    }
    setNickname(profile.nickname);
    setUsername(profile.username || '');
    setUniqueCode(profile.uniqueCode);
    setCodeCheckStatus('unchanged');
    setAvatarUrl(profile.avatarUrl);
    setPrivacy(profile.privacy);
    setBio(profile.bio || '');
    setBusinessProfile({
      ...defaultBusinessProfile(),
      ...(profile.businessProfile || {}),
    });
    setLocalSettings({
      ...settings,
      businessTools: {
        ...defaultBusinessAutomation(),
        ...(settings.businessTools || {}),
      },
    });
    setError(null);
    setConfirmDelete(false);
  }, [open, profile, settings]);

  useEffect(() => {
    return () => {
      stopCallAudio();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const clean = uniqueCode.replace(/\D/g, '');
    if (clean === profile.uniqueCode) {
      setCodeCheckStatus('unchanged');
      return;
    }
    if (!isValidUniqueCode(clean)) {
      setCodeCheckStatus('incomplete');
      return;
    }
    if (isDemoMode) {
      setCodeCheckStatus('available');
      return;
    }

    let cancelled = false;
    setCodeCheckStatus('checking');
    const timer = setTimeout(() => {
      checkCodeAvailability(clean)
        .then((res) => {
          if (cancelled) return;
          setCodeCheckStatus(res.available ? 'available' : 'taken');
        })
        .catch(() => {
          if (!cancelled) setCodeCheckStatus('error');
        });
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, uniqueCode, profile.uniqueCode, isDemoMode]);

  if (!open) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Select an image file for your avatar.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const normalized = await normalizeAvatarImageFile(file);
      const stored = await uploadMediaWithProgress(normalized, {
        folder: 'avatars',
        isDemoMode,
      });
      setAvatarUrl(stored.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nickErr = validateNickname(nickname);
    if (nickErr) {
      setError(nickErr);
      setTab('profile');
      return;
    }
    const uErr = validateUsername(username);
    if (uErr) {
      setError(uErr);
      setTab('profile');
      return;
    }
    if (!isValidUniqueCode(uniqueCode)) {
      setError('10-digit unique code must contain exactly 10 digits (leading zeros are preserved).');
      setTab('profile');
      return;
    }
    if (codeCheckStatus === 'taken') {
      setError('That 10-digit unique code is already used by another account.');
      setTab('profile');
      return;
    }

    if (businessProfile.enabled && !businessProfile.businessName.trim()) {
      setError('Enter a Business Name or disable the Business Account profile.');
      setTab('business');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSaveAll({
        nickname: nickname.trim(),
        ...(username ? { username } : {}),
        ...(uniqueCode !== profile.uniqueCode ? { uniqueCode } : {}),
        avatarUrl,
        privacy,
        bio: bio.trim(),
        businessProfile: {
          ...businessProfile,
          businessName: (businessProfile.businessName || '').trim(),
          description: (businessProfile.description || '').trim(),
          address: (businessProfile.address || '').trim(),
          website: (businessProfile.website || '').trim(),
          businessEmail: (businessProfile.businessEmail || '').trim(),
          hours: (businessProfile.hours || '').trim(),
        },
        settings: localSettings,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const updatePrivacySetting = <K extends keyof UserSettings['privacy']>(
    key: K,
    val: UserSettings['privacy'][K],
  ) => {
    setLocalSettings((prev) => ({
      ...prev,
      privacy: {
        ...prev.privacy,
        [key]: val,
      },
    }));
  };

  const handleEnableDesktopNotif = async () => {
    const perm = await requestDesktopNotificationPermission();
    setLocalSettings((prev) => ({
      ...prev,
      desktopNotifications: perm === 'granted',
    }));
  };

  const activeRingtone: RingtoneSetting = localSettings.ringtone || DEFAULT_RINGTONE;

  const handleSelectRingtonePreset = (preset: (typeof BUILTIN_RINGTONES)[number]) => {
    setLocalSettings((prev) => ({
      ...prev,
      ringtone: {
        id: preset.id,
        presetId: preset.presetId,
        title: preset.title,
      },
    }));
  };

  const handleTogglePreviewRingtone = (ringtone: RingtoneSetting, previewKey: string) => {
    if (previewingAudioId === previewKey) {
      stopCallAudio();
      setPreviewingAudioId(null);
      return;
    }
    setPreviewingAudioId(previewKey);
    previewRingtone(ringtone, () => {
      setPreviewingAudioId((cur) => (cur === previewKey ? null : cur));
    });
  };

  const handleTogglePreviewGhanti = () => {
    if (previewingAudioId === '__ghanti__') {
      stopCallAudio();
      setPreviewingAudioId(null);
      return;
    }
    setPreviewingAudioId('__ghanti__');
    playOutgoingRingbackTone();
    setTimeout(() => {
      setPreviewingAudioId((cur) => {
        if (cur === '__ghanti__') {
          stopCallAudio();
          return null;
        }
        return cur;
      });
    }, 3400);
  };

  const handleUploadCustomRingtone = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|webm|flac)$/i.test(file.name)) {
      setError('Please select a valid audio file (MP3, WAV, M4A, OGG, AAC).');
      return;
    }
    setUploadingRingtone(true);
    setError(null);
    try {
      const stored = await uploadMediaWithProgress(file, {
        folder: 'ringtones',
        isDemoMode,
      });
      const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'Custom Ringtone';
      const customRing: RingtoneSetting = {
        id: `custom_${stored.id}`,
        title: cleanTitle,
        audioUrl: stored.url,
        fileName: stored.originalName,
      };
      setLocalSettings((prev) => ({
        ...prev,
        ringtone: customRing,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload custom ringtone.');
    } finally {
      setUploadingRingtone(false);
    }
  };

  const businessTools: BusinessAutomationSettings =
    localSettings.businessTools || defaultBusinessAutomation();

  const updateBusinessTools = (patch: Partial<BusinessAutomationSettings>) => {
    setLocalSettings((prev) => ({
      ...prev,
      businessTools: {
        ...defaultBusinessAutomation(),
        ...(prev.businessTools || {}),
        ...patch,
      },
    }));
  };

  const handleCatalogImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file for the catalog item.');
      return;
    }
    setUploadingCatalogImg(true);
    setError(null);
    try {
      const stored = await uploadMediaWithProgress(file, {
        folder: 'avatars',
        isDemoMode,
      });
      setNewCatImgUrl(stored.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload product image.');
    } finally {
      setUploadingCatalogImg(false);
    }
  };

  const handleAddCatalogItem = () => {
    const title = newCatTitle.trim();
    if (!title) {
      setError('Enter a product or service title before adding to catalog.');
      return;
    }
    setError(null);
    const item: BusinessCatalogItem = {
      id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 80),
      price: newCatPrice.trim().slice(0, 24) || '0',
      currency: newCatCurrency.trim().slice(0, 8) || 'INR',
      description: newCatDesc.trim().slice(0, 300),
      ...(newCatImgUrl ? { imageUrl: newCatImgUrl } : {}),
      inStock: true,
      createdAt: new Date().toISOString(),
    };
    setBusinessProfile((prev) => ({
      ...prev,
      catalog: [item, ...prev.catalog].slice(0, 30),
    }));
    setNewCatTitle('');
    setNewCatPrice('');
    setNewCatDesc('');
    setNewCatImgUrl('');
  };

  const handleAddQuickReply = () => {
    const shortcut = newQrShortcut
      .trim()
      .replace(/^\/+/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .toLowerCase();
    const message = newQrMessage.trim();
    if (!shortcut || !message) {
      setError('Enter both a /shortcut keyword and a reply message.');
      return;
    }
    setError(null);
    const nextQr: BusinessQuickReply = {
      id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      shortcut: shortcut.slice(0, 32),
      message: message.slice(0, 800),
    };
    const filtered = businessTools.quickReplies.filter((q) => q.shortcut !== nextQr.shortcut);
    updateBusinessTools({
      quickReplies: [nextQr, ...filtered].slice(0, 30),
    });
    setNewQrShortcut('');
    setNewQrMessage('');
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'profile', label: 'Profile', icon: <User className="h-4 w-4" /> },
    { id: 'business', label: 'Business', icon: <Store className="h-4 w-4" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="h-4 w-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
    { id: 'privacy', label: 'Privacy', icon: <Shield className="h-4 w-4" /> },
    { id: 'account', label: 'Account', icon: <Lock className="h-4 w-4" /> },
  ];

  const myBlocks = blocks.filter((b) => b.blockerUid === profile.uid);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Binary Messenger settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {email} {profile.isGuest ? '· Guest Account' : '· Binary Messenger Account'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-950">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto p-6">
          {tab === 'profile' && (
            <>
              <div className="flex flex-wrap items-center gap-4">
                <Avatar src={avatarUrl} name={nickname} size="lg" />
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    {AVATAR_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setAvatarUrl(p.url)}
                        aria-label={`Select ${p.label}`}
                        className={`overflow-hidden rounded-full border-2 ${
                          avatarUrl === p.url ? 'border-teal-600' : 'border-transparent opacity-75'
                        }`}
                      >
                        <img src={p.url} alt={p.label} className="h-7 w-7 object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="settings-nickname"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Display Name / Nickname
                  </label>
                  <input
                    id="settings-nickname"
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    maxLength={32}
                    required
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="settings-username"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Username (@handle)
                  </label>
                  <input
                    id="settings-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                    maxLength={24}
                    placeholder="e.g. aarav_dev"
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Editable 10-Digit Unique Code */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="settings-unique-code"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      10-Digit Unique Code (Editable if available)
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id="settings-unique-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        value={uniqueCode}
                        onChange={(e) =>
                          setUniqueCode(e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder="0123456789"
                        className="h-9 w-44 rounded-lg border border-slate-200 bg-white px-3 font-mono text-base font-bold tracking-wider text-slate-900 tabular-nums outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {isValidUniqueCode(uniqueCode) ? formatCodeSpaced(uniqueCode) : `${uniqueCode.length}/10`}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(uniqueCode).catch(() => {});
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1800);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {copiedCode ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenQr();
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>QR Code</span>
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium">
                  {codeCheckStatus === 'unchanged' && (
                    <span className="text-slate-500 dark:text-slate-400">
                      Current 10-digit ID · Leading zeros preserved
                    </span>
                  )}
                  {codeCheckStatus === 'incomplete' && (
                    <span className="text-amber-600 dark:text-amber-400">
                      Enter all 10 digits ({uniqueCode.length}/10) to check availability
                    </span>
                  )}
                  {codeCheckStatus === 'checking' && (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Checking availability...
                    </span>
                  )}
                  {codeCheckStatus === 'available' && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      Available — save changes to claim this 10-digit ID
                    </span>
                  )}
                  {codeCheckStatus === 'taken' && (
                    <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Already taken by another user
                    </span>
                  )}
                  {codeCheckStatus === 'error' && (
                    <span className="text-amber-600 dark:text-amber-400">
                      Could not verify availability right now — server will validate on save.
                    </span>
                  )}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ID Visibility
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPrivacy('public')}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                      privacy === 'public'
                        ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                        : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5" />
                      Public ID
                    </span>
                    {privacy === 'public' && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrivacy('private')}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                      privacy === 'private'
                        ? 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                        : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" />
                      Private ID
                    </span>
                    {privacy === 'private' && <Check className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settings-bio"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Bio / Status Note
                </label>
                <input
                  id="settings-bio"
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={160}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </>
          )}

          {tab === 'business' && (
            <div className="space-y-5">
              {/* Opt-in Business Toggle & Verification Status */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-400">
                    <Briefcase className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Binary Messenger Business Account
                      </p>
                      {businessProfile.verified && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          <BadgeCheck className="h-3.5 w-3.5" />
                          Verified Business
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Turn on catalog showcase, automated greeting/away replies, and `/` quick replies.
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    aria-label="Enable Business Account Profile"
                    checked={businessProfile.enabled}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      setBusinessProfile((prev) => ({
                        ...prev,
                        enabled: nextEnabled,
                        businessName:
                          nextEnabled && !prev.businessName.trim()
                            ? nickname.trim() || 'My Business'
                            : prev.businessName,
                      }));
                    }}
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span>{businessProfile.enabled ? 'Active' : 'Off'}</span>
                </label>
              </div>

              {businessProfile.enabled && (
                <>
                  {/* Business Profile Details */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                      Business Profile Details
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="biz-name"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Business Name
                        </label>
                        <input
                          id="biz-name"
                          type="text"
                          maxLength={64}
                          value={businessProfile.businessName}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({
                              ...prev,
                              businessName: e.target.value,
                            }))
                          }
                          placeholder="e.g. Siddharth Academy"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-category"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Category
                        </label>
                        <select
                          id="biz-category"
                          value={businessProfile.category}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({
                              ...prev,
                              category: e.target.value,
                            }))
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          {BUSINESS_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="biz-hours"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Opening Hours
                        </label>
                        <input
                          id="biz-hours"
                          type="text"
                          maxLength={120}
                          value={businessProfile.hours}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({ ...prev, hours: e.target.value }))
                          }
                          placeholder="Mon-Sat 9 AM - 7 PM"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-website"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Website (https://)
                        </label>
                        <input
                          id="biz-website"
                          type="text"
                          maxLength={240}
                          value={businessProfile.website}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({ ...prev, website: e.target.value }))
                          }
                          placeholder="https://example.com"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-email"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Support Email
                        </label>
                        <input
                          id="biz-email"
                          type="email"
                          maxLength={120}
                          value={businessProfile.businessEmail}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({
                              ...prev,
                              businessEmail: e.target.value,
                            }))
                          }
                          placeholder="support@example.com"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-address"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Address / Location
                        </label>
                        <input
                          id="biz-address"
                          type="text"
                          maxLength={200}
                          value={businessProfile.address}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({ ...prev, address: e.target.value }))
                          }
                          placeholder="City, Street or Online Worldwide"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="biz-desc"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Business Description
                      </label>
                      <textarea
                        id="biz-desc"
                        rows={2}
                        maxLength={400}
                        value={businessProfile.description}
                        onChange={(e) =>
                          setBusinessProfile((prev) => ({
                            ...prev,
                            description: e.target.value,
                          }))
                        }
                        placeholder="Tell customers about your products, courses, or services..."
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Product / Service Catalog */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                        Product &amp; Service Catalog ({businessProfile.catalog.length}/30)
                      </h3>
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-950/60">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <input
                          type="text"
                          maxLength={80}
                          value={newCatTitle}
                          onChange={(e) => setNewCatTitle(e.target.value)}
                          placeholder="Product / course name"
                          aria-label="New catalog item title"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-teal-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="text"
                          maxLength={24}
                          value={newCatPrice}
                          onChange={(e) => setNewCatPrice(e.target.value)}
                          placeholder="Price (e.g. 999)"
                          aria-label="New catalog item price"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <select
                          aria-label="Catalog currency"
                          value={newCatCurrency}
                          onChange={(e) => setNewCatCurrency(e.target.value)}
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="INR">INR (₹)</option>
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={300}
                          value={newCatDesc}
                          onChange={(e) => setNewCatDesc(e.target.value)}
                          placeholder="Short description (optional)"
                          aria-label="New catalog item description"
                          className="h-9 min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {uploadingCatalogImg
                              ? 'Uploading...'
                              : newCatImgUrl
                                ? 'Photo Ready'
                                : 'Photo'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingCatalogImg}
                            onChange={handleCatalogImageUpload}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handleAddCatalogItem}
                          className="inline-flex h-9 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Item</span>
                        </button>
                      </div>
                    </div>

                    {businessProfile.catalog.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No catalog items added yet. Customers will be able to browse and inquire on chat.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {businessProfile.catalog.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
                                  <Store className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {item.title} ·{' '}
                                  <span className="font-mono text-teal-700 dark:text-teal-400">
                                    {item.currency} {item.price}
                                  </span>
                                </p>
                                {item.description && (
                                  <p className="truncate text-[11px] text-slate-500">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBusinessProfile((prev) => ({
                                    ...prev,
                                    catalog: prev.catalog.map((c) =>
                                      c.id === item.id ? { ...c, inStock: !c.inStock } : c,
                                    ),
                                  }))
                                }
                                className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                                  item.inStock !== false
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                                }`}
                              >
                                {item.inStock !== false ? 'In Stock' : 'Out'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${item.title}`}
                                onClick={() =>
                                  setBusinessProfile((prev) => ({
                                    ...prev,
                                    catalog: prev.catalog.filter((c) => c.id !== item.id),
                                  }))
                                }
                                className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Automated Greeting & Away Messages */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                      Automated Business Replies
                    </h3>

                    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <label className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Greeting Message (First Customer Contact)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Automatically greets new customers on their first message.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={businessTools.greetingEnabled}
                          onChange={(e) =>
                            updateBusinessTools({ greetingEnabled: e.target.checked })
                          }
                          className="h-4 w-4 accent-teal-700"
                        />
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={businessTools.greetingMessage}
                        onChange={(e) =>
                          updateBusinessTools({ greetingMessage: e.target.value })
                        }
                        aria-label="Greeting auto-reply message"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>

                    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <label className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Away Mode &amp; Auto-Reply
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Replies automatically when you are unavailable (10 min cooldown per chat).
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(businessProfile.awayMode || businessTools.awayEnabled)}
                          onChange={(e) => {
                            const active = e.target.checked;
                            setBusinessProfile((prev) => ({ ...prev, awayMode: active }));
                            updateBusinessTools({ awayEnabled: active });
                          }}
                          className="h-4 w-4 accent-teal-700"
                        />
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={businessTools.awayMessage}
                        onChange={(e) => updateBusinessTools({ awayMessage: e.target.value })}
                        aria-label="Away auto-reply message"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Quick Replies (/shortcuts) — available for business & power users */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                      Quick Replies (/shortcuts)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Type <span className="font-mono">/</span> in any chat composer to insert saved replies instantly.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    maxLength={32}
                    value={newQrShortcut}
                    onChange={(e) => setNewQrShortcut(e.target.value)}
                    placeholder="/fees or /address"
                    aria-label="Quick reply shortcut"
                    className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    maxLength={800}
                    value={newQrMessage}
                    onChange={(e) => setNewQrMessage(e.target.value)}
                    placeholder="Saved reply text..."
                    aria-label="Quick reply message"
                    className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs outline-none focus:border-teal-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddQuickReply}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Quick Reply</span>
                  </button>
                </div>

                {businessTools.quickReplies.length > 0 && (
                  <div className="space-y-1.5">
                    {businessTools.quickReplies.map((qr) => (
                      <div
                        key={qr.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                            /{qr.shortcut}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {qr.message}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete /${qr.shortcut} quick reply`}
                          onClick={() =>
                            updateBusinessTools({
                              quickReplies: businessTools.quickReplies.filter(
                                (x) => x.id !== qr.id,
                              ),
                            })
                          }
                          className="shrink-0 text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'business' && (
            <div className="space-y-5">
              {/* Opt-in Business Toggle & Verification Status */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-400">
                    <Briefcase className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Binary Messenger Business Account
                      </p>
                      {businessProfile.verified && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          <BadgeCheck className="h-3.5 w-3.5" />
                          Verified Business
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Turn on catalog showcase, automated greeting/away replies, and `/` quick replies.
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    aria-label="Enable Business Account Profile"
                    checked={businessProfile.enabled}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      setBusinessProfile((prev) => ({
                        ...prev,
                        enabled: nextEnabled,
                        businessName:
                          nextEnabled && !prev.businessName.trim()
                            ? nickname.trim() || 'My Business'
                            : prev.businessName,
                      }));
                    }}
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span>{businessProfile.enabled ? 'Active' : 'Off'}</span>
                </label>
              </div>

              {businessProfile.enabled && (
                <>
                  {/* Business Profile Details */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                      Business Profile Details
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="biz-name"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Business Name
                        </label>
                        <input
                          id="biz-name"
                          type="text"
                          maxLength={64}
                          value={businessProfile.businessName}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({
                              ...prev,
                              businessName: e.target.value,
                            }))
                          }
                          placeholder="e.g. Siddharth Academy"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-category"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Category
                        </label>
                        <select
                          id="biz-category"
                          value={businessProfile.category}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({
                              ...prev,
                              category: e.target.value,
                            }))
                          }
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          {BUSINESS_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="biz-hours"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Opening Hours
                        </label>
                        <input
                          id="biz-hours"
                          type="text"
                          maxLength={120}
                          value={businessProfile.hours}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({ ...prev, hours: e.target.value }))
                          }
                          placeholder="Mon-Sat 9 AM - 7 PM"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-website"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Website (https://)
                        </label>
                        <input
                          id="biz-website"
                          type="text"
                          maxLength={240}
                          value={businessProfile.website}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({ ...prev, website: e.target.value }))
                          }
                          placeholder="https://example.com"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-email"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Support Email
                        </label>
                        <input
                          id="biz-email"
                          type="email"
                          maxLength={120}
                          value={businessProfile.businessEmail}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({
                              ...prev,
                              businessEmail: e.target.value,
                            }))
                          }
                          placeholder="support@example.com"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="biz-address"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Address / Location
                        </label>
                        <input
                          id="biz-address"
                          type="text"
                          maxLength={200}
                          value={businessProfile.address}
                          onChange={(e) =>
                            setBusinessProfile((prev) => ({ ...prev, address: e.target.value }))
                          }
                          placeholder="City, Street or Online Worldwide"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="biz-desc"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Business Description
                      </label>
                      <textarea
                        id="biz-desc"
                        rows={2}
                        maxLength={400}
                        value={businessProfile.description}
                        onChange={(e) =>
                          setBusinessProfile((prev) => ({
                            ...prev,
                            description: e.target.value,
                          }))
                        }
                        placeholder="Tell customers about your products, courses, or services..."
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Product / Service Catalog */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                        Product &amp; Service Catalog ({businessProfile.catalog.length}/30)
                      </h3>
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-950/60">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <input
                          type="text"
                          maxLength={80}
                          value={newCatTitle}
                          onChange={(e) => setNewCatTitle(e.target.value)}
                          placeholder="Product / course name"
                          aria-label="New catalog item title"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-teal-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="text"
                          maxLength={24}
                          value={newCatPrice}
                          onChange={(e) => setNewCatPrice(e.target.value)}
                          placeholder="Price (e.g. 999)"
                          aria-label="New catalog item price"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <select
                          aria-label="Catalog currency"
                          value={newCatCurrency}
                          onChange={(e) => setNewCatCurrency(e.target.value)}
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="INR">INR (₹)</option>
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={300}
                          value={newCatDesc}
                          onChange={(e) => setNewCatDesc(e.target.value)}
                          placeholder="Short description (optional)"
                          aria-label="New catalog item description"
                          className="h-9 min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {uploadingCatalogImg
                              ? 'Uploading...'
                              : newCatImgUrl
                                ? 'Photo Ready'
                                : 'Photo'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingCatalogImg}
                            onChange={handleCatalogImageUpload}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handleAddCatalogItem}
                          className="inline-flex h-9 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Item</span>
                        </button>
                      </div>
                    </div>

                    {businessProfile.catalog.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No catalog items added yet. Customers will be able to browse and inquire on chat.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {businessProfile.catalog.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
                                  <Store className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {item.title} ·{' '}
                                  <span className="font-mono text-teal-700 dark:text-teal-400">
                                    {item.currency} {item.price}
                                  </span>
                                </p>
                                {item.description && (
                                  <p className="truncate text-[11px] text-slate-500">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBusinessProfile((prev) => ({
                                    ...prev,
                                    catalog: prev.catalog.map((c) =>
                                      c.id === item.id ? { ...c, inStock: !c.inStock } : c,
                                    ),
                                  }))
                                }
                                className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                                  item.inStock !== false
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                                }`}
                              >
                                {item.inStock !== false ? 'In Stock' : 'Out'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${item.title}`}
                                onClick={() =>
                                  setBusinessProfile((prev) => ({
                                    ...prev,
                                    catalog: prev.catalog.filter((c) => c.id !== item.id),
                                  }))
                                }
                                className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Automated Greeting & Away Messages */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                      Automated Business Replies
                    </h3>

                    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <label className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Greeting Message (First Customer Contact)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Automatically greets new customers on their first message.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={businessTools.greetingEnabled}
                          onChange={(e) =>
                            updateBusinessTools({ greetingEnabled: e.target.checked })
                          }
                          className="h-4 w-4 accent-teal-700"
                        />
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={businessTools.greetingMessage}
                        onChange={(e) =>
                          updateBusinessTools({ greetingMessage: e.target.value })
                        }
                        aria-label="Greeting auto-reply message"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>

                    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <label className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Away Mode &amp; Auto-Reply
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Replies automatically when you are unavailable (10 min cooldown per chat).
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(businessProfile.awayMode || businessTools.awayEnabled)}
                          onChange={(e) => {
                            const active = e.target.checked;
                            setBusinessProfile((prev) => ({ ...prev, awayMode: active }));
                            updateBusinessTools({ awayEnabled: active });
                          }}
                          className="h-4 w-4 accent-teal-700"
                        />
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={businessTools.awayMessage}
                        onChange={(e) => updateBusinessTools({ awayMessage: e.target.value })}
                        aria-label="Away auto-reply message"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Quick Replies (/shortcuts) — available for business & power users */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                      Quick Replies (/shortcuts)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Type <span className="font-mono">/</span> in any chat composer to insert saved replies instantly.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    maxLength={32}
                    value={newQrShortcut}
                    onChange={(e) => setNewQrShortcut(e.target.value)}
                    placeholder="/fees or /address"
                    aria-label="Quick reply shortcut"
                    className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    maxLength={800}
                    value={newQrMessage}
                    onChange={(e) => setNewQrMessage(e.target.value)}
                    placeholder="Saved reply text..."
                    aria-label="Quick reply message"
                    className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs outline-none focus:border-teal-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddQuickReply}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Quick Reply</span>
                  </button>
                </div>

                {businessTools.quickReplies.length > 0 && (
                  <div className="space-y-1.5">
                    {businessTools.quickReplies.map((qr) => (
                      <div
                        key={qr.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                            /{qr.shortcut}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {qr.message}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete /${qr.shortcut} quick reply`}
                          onClick={() =>
                            updateBusinessTools({
                              quickReplies: businessTools.quickReplies.filter(
                                (x) => x.id !== qr.id,
                              ),
                            })
                          }
                          className="shrink-0 text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-5">
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Theme Mode
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(['light', 'dark', 'system'] as ThemeChoice[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setLocalSettings((prev) => ({ ...prev, theme: t }))}
                      className={`rounded-xl border py-2.5 text-xs font-semibold capitalize ${
                        localSettings.theme === t
                          ? 'border-teal-600 bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                          : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Accent Color
                </span>
                <div className="mt-2 flex flex-wrap gap-2.5">
                  {(
                    [
                      ['teal', '#0f766e'],
                      ['indigo', '#4338ca'],
                      ['rose', '#be123c'],
                      ['amber', '#b45309'],
                      ['emerald', '#047857'],
                    ] as [AccentColor, string][]
                  ).map(([color, hex]) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setLocalSettings((prev) => ({ ...prev, accentColor: color }))}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium capitalize ${
                        localSettings.accentColor === color
                          ? 'border-slate-900 dark:border-white'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: hex }} />
                      <span>{color}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Chat Wallpaper
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(['clean', 'grid', 'warm', 'slate'] as ChatWallpaper[]).map((wp) => (
                    <button
                      key={wp}
                      type="button"
                      onClick={() => setLocalSettings((prev) => ({ ...prev, chatWallpaper: wp }))}
                      className={`rounded-xl border py-2.5 text-xs font-semibold capitalize ${
                        localSettings.chatWallpaper === wp
                          ? 'border-teal-600 bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                          : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {wp}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Message Font Size
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(
                    [
                      ['sm', 'Compact'],
                      ['md', 'Standard'],
                      ['lg', 'Large'],
                    ] as [FontSizeChoice, string][]
                  ).map(([size, label]) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setLocalSettings((prev) => ({ ...prev, fontSize: size }))}
                      className={`rounded-xl border py-2 text-xs font-semibold ${
                        localSettings.fontSize === size
                          ? 'border-teal-600 bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-200'
                          : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <PWAInstallButton variant="card" />
            </div>
          )}

          {tab === 'notifications' && (
            <div className="space-y-4">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    In-App Notifications
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Highlight unread messages and incoming call alerts.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={localSettings.notificationsEnabled}
                  onChange={(e) =>
                    setLocalSettings((prev) => ({
                      ...prev,
                      notificationsEnabled: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-teal-700"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Message Sound Chime
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Play a subtle chime when new messages arrive in unmuted chats.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={localSettings.notificationSound}
                  onChange={(e) =>
                    setLocalSettings((prev) => ({
                      ...prev,
                      notificationSound: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-teal-700"
                />
              </label>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Desktop Browser Notifications
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Show native OS alerts when Binary Messenger is in the background.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleEnableDesktopNotif}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                >
                  {localSettings.desktopNotifications ? 'Enabled' : 'Enable Permission'}
                </button>
              </div>

              {/* Call Ringtone & Outgoing Ghanti */}
              <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PhoneCall className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Call Ringtone &amp; Ghanti
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Active ringtone: <span className="font-semibold">{activeRingtone.title}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleTogglePreviewGhanti}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {previewingAudioId === '__ghanti__' ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current text-rose-600" />
                        <span>Stop Ghanti</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        <span>Test Ghanti</span>
                      </>
                    )}
                  </button>
                </div>

                <label className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Outgoing Call Ringback (Ghanti)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Play ringing bell tone while waiting for the user to answer your call.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={localSettings.callRingbackEnabled !== false}
                    onChange={(e) =>
                      setLocalSettings((prev) => ({
                        ...prev,
                        callRingbackEnabled: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Incoming Call Ringtone
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-600/30 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-700/50 dark:bg-teal-950/40 dark:text-teal-200">
                      {uploadingRingtone ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>{uploadingRingtone ? 'Uploading...' : 'Upload Custom Ringtone'}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        disabled={uploadingRingtone}
                        onChange={handleUploadCustomRingtone}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {activeRingtone.audioUrl && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-600 bg-teal-50/70 px-3 py-2.5 dark:border-teal-500 dark:bg-teal-950/30">
                      <div className="flex min-w-0 items-center gap-2">
                        <Music className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-teal-950 dark:text-teal-100">
                            Custom: {activeRingtone.title}
                          </p>
                          <p className="truncate text-[11px] text-teal-700/80 dark:text-teal-300/80">
                            {activeRingtone.fileName || 'Uploaded audio track'}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePreviewRingtone(activeRingtone, '__custom__')}
                          aria-label={
                            previewingAudioId === '__custom__'
                              ? 'Stop custom ringtone preview'
                              : 'Preview custom ringtone'
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-teal-600/30 bg-white px-2.5 text-xs font-medium text-teal-800 hover:bg-teal-100 dark:bg-slate-900 dark:text-teal-200"
                        >
                          {previewingAudioId === '__custom__' ? (
                            <Square className="h-3 w-3 fill-current" />
                          ) : (
                            <Play className="h-3 w-3 fill-current" />
                          )}
                          <span>{previewingAudioId === '__custom__' ? 'Stop' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            stopCallAudio();
                            setPreviewingAudioId(null);
                            handleSelectRingtonePreset(BUILTIN_RINGTONES[0]);
                          }}
                          aria-label="Reset custom ringtone to default"
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {BUILTIN_RINGTONES.map((preset) => {
                      const isSelected =
                        !activeRingtone.audioUrl &&
                        (activeRingtone.presetId === preset.presetId ||
                          activeRingtone.id === preset.id);
                      const isPlaying = previewingAudioId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                            isSelected
                              ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/35'
                              : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectRingtonePreset(preset)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              {isSelected && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                              )}
                              <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {preset.title}
                              </span>
                            </div>
                            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {preset.description}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePreviewRingtone(preset, preset.id)}
                            aria-label={
                              isPlaying
                                ? `Stop ${preset.title}`
                                : `Preview ${preset.title}`
                            }
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {isPlaying ? (
                              <Square className="h-3 w-3 fill-current text-rose-600" />
                            ) : (
                              <Play className="h-3 w-3 fill-current text-teal-700 dark:text-teal-400" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-4">
              {(
                [
                  ['lastSeenVisibility', 'Last Seen Visibility'],
                  ['onlineVisibility', 'Online Status Visibility'],
                  ['photoVisibility', 'Profile Photo Visibility'],
                  ['bioVisibility', 'Bio Visibility'],
                ] as const
              ).map(([key, label]) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {label}
                  </span>
                  <select
                    value={localSettings.privacy[key]}
                    onChange={(e) =>
                      updatePrivacySetting(key, e.target.value as VisibilityScope)
                    }
                    className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <option value="everyone">Everyone</option>
                    <option value="friends">Friends Only</option>
                    <option value="nobody">Nobody</option>
                  </select>
                </div>
              ))}

              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Send Read Receipts
                </span>
                <input
                  type="checkbox"
                  checked={localSettings.privacy.readReceipts}
                  onChange={(e) => updatePrivacySetting('readReceipts', e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Allow Incoming Friend Requests
                </span>
                <input
                  type="checkbox"
                  checked={localSettings.privacy.allowFriendRequests}
                  onChange={(e) =>
                    updatePrivacySetting('allowFriendRequests', e.target.checked)
                  }
                  className="h-4 w-4 accent-teal-700"
                />
              </label>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Blocked Users ({myBlocks.length})
                </h3>
                {myBlocks.length === 0 ? (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    No blocked users.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {myBlocks.map((b) => (
                      <div key={b.id} className="flex items-center justify-between text-xs">
                        <span>{peers[b.blockedUid]?.nickname || b.blockedUid}</span>
                        <button
                          type="button"
                          onClick={() => onUnblock(b.blockedUid)}
                          className="font-semibold text-teal-700 hover:underline dark:text-teal-400"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'account' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Active Sessions ({activeSessions.length || 1})
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  {(activeSessions.length > 0
                    ? activeSessions
                    : [{ id: 'current', label: 'Current Browser Session', lastActiveAt: new Date().toISOString() }]
                  ).map((s) => (
                    <li key={s.id} className="flex items-center justify-between">
                      <span>{s.label}</span>
                      <span className="font-mono text-[11px]">
                        {new Date(s.lastActiveAt).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Sign Out
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sign out of this device while keeping your account &amp; 10-digit code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
                <p className="text-sm font-semibold text-rose-800 dark:text-rose-300">
                  Delete Account Permanently
                </p>
                <p className="mt-1 text-xs text-rose-700/80 dark:text-rose-400">
                  Removes your profile, 10-digit code directory entry, friends, statuses, and uploaded files.
                </p>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Account</span>
                  </button>
                ) : (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={async () => {
                        setDeleting(true);
                        try {
                          await onDeleteAccount();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Account deletion failed.');
                          setDeleting(false);
                        }
                      }}
                      className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                    >
                      {deleting ? 'Deleting...' : 'Confirm Permanent Deletion'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving || uploading || uploadingRingtone || uploadingCatalogImg}
              className="h-10 rounded-xl bg-teal-700 px-5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
