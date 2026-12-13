import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingScreen } from './components/OnboardingScreen';
import { SignInScreen } from './components/SignInScreen';
import { WhatsAppSplashScreen } from './components/WhatsAppSplashScreen';
import {
  AVATAR_PRESETS,
  DEFAULT_USER_SETTINGS,
  DEMO_CURRENT_PROFILE,
} from './data/demoSeed';
import {
  isSupabaseConfigured,
  signInWithEmailPassword,
  signInWithGooglePopup,
  signUpWithEmailPassword,
  supabase,
} from './lib/supabase';
import {
  ADMIN_OWNER_EMAIL,
  createGuestSession,
  getTabSessionOwner,
  loadEmailSession,
  loadGuestSession,
  refreshEmailFallbackSession,
  setCachedSupabaseToken,
  setEmailSession,
  setGuestSession,
  setTabSessionOwner,
  signInEmailFallback,
  signUpEmailFallback,
  type EmailSessionState,
} from './services/authSession';
import { completeOnboardingProfile, fetchUserProfile } from './services/chatSupabase';
import {
  fetchRelayBootstrap,
  sendPresenceHeartbeat,
  syncProfileToDirectory,
} from './services/relayApi';
import type { RelayBootstrapData } from './services/relayApi';
import type { UserProfile, UserSettings } from './types/chat';
import { buildCanonicalUrl } from './utils/seoLogic';

function RelayAppContent() {
  const params = new URLSearchParams(window.location.search);
  const autostartParam = params.get('autostart');
  const inviteParam = params.get('invite') || '';
  const isDemoChat = autostartParam === '1';
  const isDemoOnboarding = autostartParam === 'onboarding';
  const isDemoSplash = autostartParam === 'splash';
  const isDemoMode = isDemoChat || isDemoOnboarding || isDemoSplash;

  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const savedTheme = localStorage.getItem('relay_theme');
      return {
        ...DEFAULT_USER_SETTINGS,
        theme: savedTheme === 'dark' ? 'dark' : 'light',
      };
    } catch {
      return DEFAULT_USER_SETTINGS;
    }
  });

  const [authReady, setAuthReady] = useState(isDemoMode);
  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [emailSessionState, setEmailSessionState] = useState<EmailSessionState | null>(null);
  const [guestEmail, setGuestEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(
    isDemoChat ? DEMO_CURRENT_PROFILE : null,
  );
  const [initialBootstrap, setInitialBootstrap] = useState<RelayBootstrapData | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(!isDemoMode);
  const [bootstrappingChats, setBootstrappingChats] = useState(false);
  const [splashProgress, setSplashProgress] = useState(18);
  const [splashStage, setSplashStage] = useState('Connecting to Binary Messenger...');
  const [authError, setAuthError] = useState<string | null>(null);
  const [autoOpenAdminPanel, setAutoOpenAdminPanel] = useState<boolean>(() =>
    Boolean(loadEmailSession()?.openAdminPanel),
  );

  const darkMode =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('relay_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const canonicalUrl = buildCanonicalUrl(window.location.origin, window.location.pathname);
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    const ogUrlMeta = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrlMeta) {
      ogUrlMeta.setAttribute('content', canonicalUrl);
    }
  }, []);

  useEffect(() => {
    if (isDemoMode) return;
    let active = true;

    const preloadWorkspaceData = async () => {
      if (!active) return null;
      setBootstrappingChats(true);
      setSplashProgress(65);
      setSplashStage('Loading your chats & profiles...');
      try {
        const boot = await fetchRelayBootstrap();
        if (!active) return null;
        setSplashProgress(94);
        setSplashStage('Syncing stories & messages...');
        setInitialBootstrap(boot);
        if (boot.profile) {
          setProfile(boot.profile);
        }
        if (boot.settings) {
          setSettings({
            ...DEFAULT_USER_SETTINGS,
            ...boot.settings,
            privacy: {
              ...DEFAULT_USER_SETTINGS.privacy,
              ...(boot.settings.privacy || {}),
            },
            businessTools: {
              ...DEFAULT_USER_SETTINGS.businessTools!,
              ...(boot.settings.businessTools || {}),
            },
          });
        }
        return boot;
      } catch {
        return null;
      } finally {
        if (active) {
          setSplashProgress(100);
          setBootstrappingChats(false);
        }
      }
    };

    const hydrateFromUser = async (user: User | null, fromAuthEvent = false) => {
      if (!active) return;
      setSplashProgress(28);
      setSplashStage('Checking your session...');
      const existingGuest = loadGuestSession();
      const existingEmail = loadEmailSession();
      const tabOwner = getTabSessionOwner();

      // Never let a cross-tab Supabase session change overwrite an active Guest or Email tab session
      if (
        (tabOwner?.mode === 'guest' && existingGuest) ||
        (tabOwner?.mode === 'email' && existingEmail) ||
        (!user && (existingGuest || existingEmail)) ||
        (fromAuthEvent && (existingGuest || existingEmail))
      ) {
        setSupabaseUser(null);
        if (existingEmail && tabOwner?.mode !== 'guest') {
          setSplashProgress(42);
          setSplashStage('Signing into your email account...');
          const refreshed = await refreshEmailFallbackSession().catch(() => null);
          if (!active) return;
          if (refreshed) {
            setEmailSessionState(refreshed);
            setGuestEmail(null);
            setProfile(refreshed.profile);
            setSettings(refreshed.settings || DEFAULT_USER_SETTINGS);
            await preloadWorkspaceData();
          } else {
            setEmailSession(null);
            setEmailSessionState(null);
            setProfile(null);
            setInitialBootstrap(null);
          }
        } else if (existingGuest) {
          setSplashProgress(48);
          setSplashStage('Signing into your account...');
          setProfile(existingGuest.profile);
          setGuestEmail(existingGuest.email);
          setSettings(existingGuest.settings || DEFAULT_USER_SETTINGS);
          await preloadWorkspaceData();
        } else {
          setProfile(null);
          setGuestEmail(null);
          setEmailSessionState(null);
          setInitialBootstrap(null);
        }
        if (active) {
          setLoadingProfile(false);
          setAuthReady(true);
        }
        return;
      }

      setSupabaseUser(user);

      if (!user) {
        if (tabOwner?.mode === 'supabase') {
          setTabSessionOwner(null);
        }
        setCachedSupabaseToken('', '');
        setProfile(null);
        setGuestEmail(null);
        setEmailSessionState(null);
        setInitialBootstrap(null);
        if (active) {
          setLoadingProfile(false);
          setAuthReady(true);
        }
        return;
      }

      // Authenticated Supabase user in a clean tab
      setGuestSession(null);
      setEmailSession(null);
      setTabSessionOwner({ mode: 'supabase', uid: user.id });
      if (supabase) {
        supabase.auth.getSession().then(({ data }) => {
          if (data.session?.access_token && data.session.user?.id === user.id) {
            setCachedSupabaseToken(user.id, data.session.access_token);
          }
        });
      }
      setGuestEmail(null);
      setEmailSessionState(null);
      setLoadingProfile(true);
      setSplashProgress(42);
      setSplashStage('Signing into your account...');
      try {
        const existingProfile = await fetchUserProfile(user.id);
        if (!active) return;
        setProfile(existingProfile);
        if (existingProfile) {
          setSplashProgress(56);
          setSplashStage('Syncing your profile & 10-digit ID...');
          const synced = await syncProfileToDirectory({
            nickname: existingProfile.nickname,
            ...(existingProfile.username ? { username: existingProfile.username } : {}),
            avatarUrl: existingProfile.avatarUrl || AVATAR_PRESETS[0].url,
            uniqueCode: existingProfile.uniqueCode,
            privacy: existingProfile.privacy,
            bio: existingProfile.bio,
          }).catch(() => null);
          if (synced && active) {
            setProfile(synced.profile);
            setSettings({
              ...DEFAULT_USER_SETTINGS,
              ...synced.settings,
              privacy: {
                ...DEFAULT_USER_SETTINGS.privacy,
                ...(synced.settings.privacy || {}),
              },
              businessTools: {
                ...DEFAULT_USER_SETTINGS.businessTools!,
                ...(synced.settings.businessTools || {}),
              },
            });
          }
          const boot = await preloadWorkspaceData();
          if (boot?.profile && active) {
            setProfile(boot.profile);
          }
        }
      } catch (err) {
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Failed to load profile.');
        }
      } finally {
        if (active) {
          setLoadingProfile(false);
          setAuthReady(true);
        }
      }
    };

    if (!supabase) {
      hydrateFromUser(null);
      return () => {
        active = false;
      };
    }

    supabase.auth.getSession().then(({ data }) => {
      hydrateFromUser(data.session?.user ?? null, false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      const curOwner = getTabSessionOwner();
      // Ignore cross-tab Supabase broadcasts when this tab owns a different active session
      if (curOwner && (curOwner.mode === 'guest' || curOwner.mode === 'email')) {
        return;
      }
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') {
        if (session?.access_token && nextUser?.id) {
          setCachedSupabaseToken(nextUser.id, session.access_token);
        }
        hydrateFromUser(nextUser, true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [isDemoMode]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
    }
  };

  const handleEmailAuth = async (authParams: {
    mode: 'login' | 'signup';
    email: string;
    password: string;
    nickname?: string;
  }) => {
    setAuthError(null);
    const normalizedEmail = authParams.email.trim().toLowerCase();
    const isAdminLoginAttempt =
      authParams.mode === 'login' &&
      normalizedEmail === ADMIN_OWNER_EMAIL.toLowerCase();

    if (isSupabaseConfigured && supabase && !isAdminLoginAttempt) {
      if (authParams.mode === 'signup') {
        const res = await signUpWithEmailPassword(
          authParams.email,
          authParams.password,
          authParams.nickname,
        );
        if (!res.session) {
          return {
            needsVerification: true,
            message:
              'Confirmation link sent! Please verify your email inbox, then switch to Log In.',
          };
        }
        return;
      }
      await signInWithEmailPassword(authParams.email, authParams.password);
      return;
    }

    setBootstrappingChats(true);
    setSplashProgress(35);
    setSplashStage(
      authParams.mode === 'signup'
        ? 'Creating your email account...'
        : 'Logging into Binary Messenger...',
    );
    try {
      const session =
        authParams.mode === 'signup'
          ? await signUpEmailFallback(authParams)
          : await signInEmailFallback(authParams);
      setGuestSession(null);
      setGuestEmail(null);
      setSplashProgress(68);
      setSplashStage('Loading your chats & profiles...');
      const boot = await fetchRelayBootstrap().catch(() => null);
      setSplashProgress(96);
      setSplashStage('Syncing status updates & messages...');
      if (boot) {
        setInitialBootstrap(boot);
        setSettings(boot.settings);
      } else {
        setSettings(session.settings || DEFAULT_USER_SETTINGS);
      }
      setEmailSessionState(session);
      if (session.openAdminPanel) {
        setAutoOpenAdminPanel(true);
      }
      setProfile(session.profile);
      setSplashProgress(100);
    } finally {
      setBootstrappingChats(false);
    }
  };

  const handleGuestSignIn = async (guestParams: {
    email: string;
    nickname: string;
    username?: string;
    avatarUrl: string;
    avatarExplicit?: boolean;
    privacy: 'public' | 'private';
  }) => {
    setAuthError(null);
    setBootstrappingChats(true);
    setSplashProgress(32);
    setSplashStage('Signing into your account...');
    try {
      setEmailSession(null);
      setEmailSessionState(null);
      const session = await createGuestSession(guestParams);
      setSplashProgress(64);
      setSplashStage('Loading your chats & profiles...');
      const boot = await fetchRelayBootstrap().catch(() => null);
      setSplashProgress(96);
      setSplashStage('Syncing stories & messages...');
      if (boot) {
        setInitialBootstrap(boot);
        if (boot.settings) setSettings(boot.settings);
        if (boot.profile) setProfile(boot.profile);
        else setProfile(session.profile);
      } else {
        setSettings(session.settings);
        setProfile(session.profile);
      }
      setGuestEmail(session.email);
      setSplashProgress(100);
    } catch (err) {
      setBootstrappingChats(false);
      throw err;
    } finally {
      setBootstrappingChats(false);
    }
  };

  const handleSignOut = async () => {
    if (isDemoMode) {
      window.location.href = '/';
      return;
    }
    const wasSupabase = getTabSessionOwner()?.mode === 'supabase' || Boolean(supabaseUser);
    await sendPresenceHeartbeat(false).catch(() => {});
    setGuestSession(null);
    setEmailSession(null);
    setTabSessionOwner(null);
    setCachedSupabaseToken('', '');
    setGuestEmail(null);
    setEmailSessionState(null);
    setAutoOpenAdminPanel(false);
    setInitialBootstrap(null);
    setSettings(DEFAULT_USER_SETTINGS);
    if (supabase && wasSupabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSupabaseUser(null);
    setProfile(null);
  };

  const handleProfileUpdated = (next: UserProfile) => {
    setProfile(next);
    const activeGuest = loadGuestSession();
    if (activeGuest && activeGuest.profile.uid === next.uid) {
      setGuestSession({ ...activeGuest, profile: next, settings });
    }
    const activeEmail = loadEmailSession();
    if (activeEmail && activeEmail.uid === next.uid) {
      const updatedEmailSess = { ...activeEmail, profile: next, settings };
      setEmailSession(updatedEmailSess);
      setEmailSessionState(updatedEmailSess);
    }
  };

  const handleSettingsUpdated = (nextSettings: UserSettings) => {
    setSettings(nextSettings);
    const activeGuest = loadGuestSession();
    if (activeGuest) {
      setGuestSession({ ...activeGuest, settings: nextSettings });
    }
    const activeEmail = loadEmailSession();
    if (activeEmail) {
      const updatedEmailSess = { ...activeEmail, settings: nextSettings };
      setEmailSession(updatedEmailSess);
      setEmailSessionState(updatedEmailSess);
    }
  };

  if (isDemoSplash) {
    return (
      <WhatsAppSplashScreen
        progressPct={72}
        stageText="Loading your chats & profiles..."
      />
    );
  }

  if (!authReady || loadingProfile || bootstrappingChats) {
    return (
      <WhatsAppSplashScreen
        progressPct={splashProgress}
        stageText={splashStage}
      />
    );
  }

  if (isDemoOnboarding && !profile) {
    return (
      <OnboardingScreen
        uid="demo_user_01"
        email="rohan.verma@gmail.com"
        defaultNickname="Rohan Verma"
        defaultAvatarUrl={AVATAR_PRESETS[0].url}
        isDemoMode={true}
        onComplete={async (data) => {
          const created: UserProfile = {
            uid: 'demo_user_01',
            nickname: data.nickname,
            ...(data.username ? { username: data.username } : {}),
            avatarUrl: data.avatarUrl,
            uniqueCode: data.uniqueCode,
            privacy: data.privacy,
            bio: data.bio,
            ...(data.businessProfile ? { businessProfile: data.businessProfile } : {}),
          };
          setProfile(created);
          return created;
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!isDemoMode && !supabaseUser && !guestEmail && !emailSessionState) {
    return (
      <SignInScreen
        onGoogleSignIn={handleGoogleSignIn}
        onEmailAuth={handleEmailAuth}
        onGuestSignIn={handleGuestSignIn}
        error={authError}
        darkMode={darkMode}
        onToggleDarkMode={() =>
          setSettings((prev) => ({
            ...prev,
            theme: darkMode ? 'light' : 'dark',
          }))
        }
      />
    );
  }

  if (!profile && supabaseUser) {
    const meta = supabaseUser.user_metadata as Record<string, string | undefined>;
    return (
      <OnboardingScreen
        uid={supabaseUser.id}
        email={supabaseUser.email || ''}
        defaultNickname={meta?.full_name || meta?.name || ''}
        defaultAvatarUrl={meta?.avatar_url || meta?.picture || AVATAR_PRESETS[0].url}
        isDemoMode={false}
        onComplete={async (data) => {
          setBootstrappingChats(true);
          setSplashProgress(55);
          setSplashStage('Saving profile & loading chats...');
          try {
            const created = await completeOnboardingProfile({
              uid: supabaseUser.id,
              email: supabaseUser.email || '',
              nickname: data.nickname,
              ...(data.username ? { username: data.username } : {}),
              avatarUrl: data.avatarUrl,
              uniqueCode: data.uniqueCode,
              privacy: data.privacy,
              bio: data.bio,
              ...(data.businessProfile ? { businessProfile: data.businessProfile } : {}),
            });
            setSplashProgress(85);
            const boot = await fetchRelayBootstrap().catch(() => null);
            if (boot) {
              setInitialBootstrap(boot);
              setSettings(boot.settings);
              setProfile(boot.profile || created);
            } else {
              setProfile(created);
            }
            setSplashProgress(100);
            return created;
          } finally {
            setBootstrappingChats(false);
          }
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!profile) return null;

  const activeEmail = isDemoMode
    ? 'rohan.verma@gmail.com'
    : supabaseUser?.email || emailSessionState?.email || guestEmail || '';

  return (
    <ChatWorkspace
      key={profile.uid}
      profile={profile}
      email={activeEmail}
      settings={settings}
      isDemoMode={isDemoMode}
      initialInviteCode={inviteParam}
      initialBootstrap={initialBootstrap}
      initialOpenAdminPanel={autoOpenAdminPanel}
      onAdminPanelConsumed={() => {
        setAutoOpenAdminPanel(false);
        const curEmail = loadEmailSession();
        if (curEmail?.openAdminPanel) {
          const cleared = { ...curEmail, openAdminPanel: false };
          setEmailSession(cleared);
          setEmailSessionState(cleared);
        }
      }}
      darkMode={darkMode}
      onToggleDarkMode={() =>
        handleSettingsUpdated({
          ...settings,
          theme: darkMode ? 'light' : 'dark',
        })
      }
      onSettingsUpdated={handleSettingsUpdated}
      onProfileUpdated={handleProfileUpdated}
      onSignOut={handleSignOut}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RelayAppContent />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
