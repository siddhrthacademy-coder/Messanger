import { supabase } from '../lib/supabase';
import type { UserProfile, UserSettings } from '../types/chat';

export const ADMIN_OWNER_EMAIL = 'sddhrthacademy@gmail.com';

export interface GuestSessionState {
  token: string;
  email: string;
  profile: UserProfile;
  settings: UserSettings;
}

export interface EmailSessionState {
  token: string;
  uid: string;
  email: string;
  isAdmin?: boolean;
  openAdminPanel?: boolean;
  defaultNickname?: string;
  profile: UserProfile | null;
  settings?: UserSettings;
}

const GUEST_STORAGE_KEY = 'relay_guest_session_v1';
const EMAIL_STORAGE_KEY = 'relay_email_session_v1';
const EMAIL_TAB_STORAGE_KEY = 'relay_email_tab_session_v1';
const TAB_OWNER_STORAGE_KEY = 'relay_tab_auth_owner_v1';
const TAB_CLIENT_ID_KEY = 'relay_tab_client_id_v1';

export interface TabSessionOwner {
  mode: 'guest' | 'email' | 'supabase';
  uid: string;
}

let inMemoryGuestSession: GuestSessionState | null = null;
let inMemoryEmailSession: EmailSessionState | null = null;
let inMemoryTabOwner: TabSessionOwner | null = null;
let cachedSupabaseToken: { uid: string; token: string } | null = null;

export function getTabClientId(): string {
  try {
    const existing = sessionStorage.getItem(TAB_CLIENT_ID_KEY);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(TAB_CLIENT_ID_KEY, created);
    return created;
  } catch {
    return 'default';
  }
}

export function getTabSessionOwner(): TabSessionOwner | null {
  if (inMemoryTabOwner) return inMemoryTabOwner;
  try {
    const raw = sessionStorage.getItem(TAB_OWNER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TabSessionOwner;
    if (
      parsed &&
      (parsed.mode === 'guest' || parsed.mode === 'email' || parsed.mode === 'supabase') &&
      parsed.uid
    ) {
      inMemoryTabOwner = parsed;
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setTabSessionOwner(owner: TabSessionOwner | null): void {
  inMemoryTabOwner = owner;
  try {
    if (owner) {
      sessionStorage.setItem(TAB_OWNER_STORAGE_KEY, JSON.stringify(owner));
    } else {
      sessionStorage.removeItem(TAB_OWNER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function setCachedSupabaseToken(uid: string, token: string): void {
  if (uid && token) {
    cachedSupabaseToken = { uid, token };
  } else {
    cachedSupabaseToken = null;
  }
}

export function loadGuestSession(): GuestSessionState | null {
  if (inMemoryGuestSession) return inMemoryGuestSession;
  try {
    const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestSessionState;
    if (parsed?.token && parsed?.profile?.uid) {
      inMemoryGuestSession = parsed;
      if (!getTabSessionOwner()) {
        setTabSessionOwner({ mode: 'guest', uid: parsed.profile.uid });
      }
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setGuestSession(session: GuestSessionState | null): void {
  inMemoryGuestSession = session;
  try {
    if (session) {
      sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(session));
      setTabSessionOwner({ mode: 'guest', uid: session.profile.uid });
    } else {
      sessionStorage.removeItem(GUEST_STORAGE_KEY);
      if (getTabSessionOwner()?.mode === 'guest') {
        setTabSessionOwner(null);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadEmailSession(): EmailSessionState | null {
  if (inMemoryEmailSession) return inMemoryEmailSession;
  const owner = getTabSessionOwner();
  if (owner && owner.mode !== 'email') {
    return null;
  }
  try {
    // Prefer tab-local sessionStorage first so multi-tab accounts never collide
    const tabRaw = sessionStorage.getItem(EMAIL_TAB_STORAGE_KEY);
    if (tabRaw) {
      const parsed = JSON.parse(tabRaw) as EmailSessionState;
      if (parsed?.token && parsed?.uid) {
        inMemoryEmailSession = parsed;
        if (!owner) {
          setTabSessionOwner({ mode: 'email', uid: parsed.uid });
        }
        return parsed;
      }
    }
    // Only inherit from localStorage in a brand-new tab with no existing guest/tab owner
    if (!sessionStorage.getItem(GUEST_STORAGE_KEY)) {
      const raw = localStorage.getItem(EMAIL_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as EmailSessionState;
      if (parsed?.token && parsed?.uid) {
        inMemoryEmailSession = parsed;
        sessionStorage.setItem(EMAIL_TAB_STORAGE_KEY, raw);
        setTabSessionOwner({ mode: 'email', uid: parsed.uid });
        return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function setEmailSession(session: EmailSessionState | null): void {
  const prevUid = inMemoryEmailSession?.uid || getTabSessionOwner()?.uid || '';
  inMemoryEmailSession = session;
  try {
    if (session) {
      const serialized = JSON.stringify(session);
      sessionStorage.setItem(EMAIL_TAB_STORAGE_KEY, serialized);
      localStorage.setItem(EMAIL_STORAGE_KEY, serialized);
      setTabSessionOwner({ mode: 'email', uid: session.uid });
    } else {
      sessionStorage.removeItem(EMAIL_TAB_STORAGE_KEY);
      if (getTabSessionOwner()?.mode === 'email') {
        setTabSessionOwner(null);
      }
      const rawLocal = localStorage.getItem(EMAIL_STORAGE_KEY);
      if (rawLocal) {
        try {
          const parsedLocal = JSON.parse(rawLocal) as Partial<EmailSessionState>;
          if (!prevUid || parsedLocal.uid === prevUid) {
            localStorage.removeItem(EMAIL_STORAGE_KEY);
          }
        } catch {
          localStorage.removeItem(EMAIL_STORAGE_KEY);
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function getCachedBearerTokenSync(): string | null {
  const owner = getTabSessionOwner();
  if (owner?.mode === 'guest') {
    return loadGuestSession()?.token || null;
  }
  if (owner?.mode === 'email') {
    return loadEmailSession()?.token || null;
  }
  if (owner?.mode === 'supabase') {
    if (cachedSupabaseToken && cachedSupabaseToken.uid === owner.uid) {
      return cachedSupabaseToken.token;
    }
    return null;
  }
  return loadGuestSession()?.token || loadEmailSession()?.token || cachedSupabaseToken?.token || null;
}

export async function getActiveBearerToken(expectedUid?: string): Promise<string> {
  const owner = getTabSessionOwner();
  const targetUid = expectedUid || owner?.uid;

  if (owner?.mode === 'guest') {
    const guest = loadGuestSession();
    if (guest?.token && (!targetUid || guest.profile.uid === targetUid)) {
      return guest.token;
    }
    throw new Error('Guest session expired or switched. Please sign in again.');
  }

  if (owner?.mode === 'email') {
    const emailSess = loadEmailSession();
    if (emailSess?.token && (!targetUid || emailSess.uid === targetUid)) {
      return emailSess.token;
    }
    throw new Error('Email session expired or switched. Please sign in again.');
  }

  if (owner?.mode === 'supabase') {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const s = data.session;
      if (s?.access_token && (!targetUid || s.user?.id === targetUid)) {
        setCachedSupabaseToken(s.user.id, s.access_token);
        return s.access_token;
      }
    }
    throw new Error('Session changed in another tab. Please reload or sign in again.');
  }

  const guest = loadGuestSession();
  if (guest?.token && (!targetUid || guest.profile.uid === targetUid)) {
    return guest.token;
  }
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const s = data.session;
    if (s?.access_token && (!targetUid || s.user?.id === targetUid)) {
      setCachedSupabaseToken(s.user.id, s.access_token);
      return s.access_token;
    }
  }
  const emailSess = loadEmailSession();
  if (emailSess?.token && (!targetUid || emailSess.uid === targetUid)) {
    return emailSess.token;
  }
  throw new Error('Authentication required. Sign in with Google, Email, or Guest Mode.');
}

export async function signUpEmailFallback(params: {
  email: string;
  password: string;
  nickname?: string;
}): Promise<EmailSessionState> {
  const response = await fetch('/api/auth/email/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const body = (await response.json().catch(() => ({}))) as EmailSessionState & { error?: string };
  if (!response.ok || !body.token || !body.uid) {
    throw new Error(body.error || 'Could not create email account.');
  }
  const sess: EmailSessionState = {
    token: body.token,
    uid: body.uid,
    email: body.email,
    defaultNickname: body.defaultNickname,
    profile: body.profile || null,
    settings: body.settings,
  };
  setEmailSession(sess);
  return sess;
}

export async function signInEmailFallback(params: {
  email: string;
  password: string;
}): Promise<EmailSessionState> {
  const response = await fetch('/api/auth/email/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const body = (await response.json().catch(() => ({}))) as EmailSessionState & { error?: string };
  if (!response.ok || !body.token || !body.uid) {
    throw new Error(body.error || 'Invalid email or password.');
  }
  const sess: EmailSessionState = {
    token: body.token,
    uid: body.uid,
    email: body.email,
    isAdmin: Boolean(body.isAdmin),
    openAdminPanel: Boolean(body.openAdminPanel),
    profile: body.profile || null,
    settings: body.settings,
  };
  setEmailSession(sess);
  return sess;
}

export async function refreshEmailFallbackSession(): Promise<EmailSessionState | null> {
  const cur = loadEmailSession();
  if (!cur?.token) return null;
  const response = await fetch('/api/auth/email/me', {
    headers: { Authorization: `Bearer ${cur.token}` },
  });
  if (!response.ok) {
    setEmailSession(null);
    return null;
  }
  const body = (await response.json().catch(() => ({}))) as {
    uid: string;
    email: string;
    isAdmin?: boolean;
    profile: UserProfile | null;
    settings?: UserSettings;
  };
  const next: EmailSessionState = {
    ...cur,
    uid: body.uid,
    email: body.email,
    isAdmin: Boolean(body.isAdmin),
    profile: body.profile || null,
    settings: body.settings,
  };
  setEmailSession(next);
  return next;
}

export async function createGuestSession(params: {
  email: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  avatarExplicit?: boolean;
  privacy: 'public' | 'private';
  bio?: string;
}): Promise<GuestSessionState> {
  const response = await fetch('/api/guest/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    email?: string;
    profile?: UserProfile;
    settings?: UserSettings;
  };
  if (!response.ok || !body.token || !body.profile || !body.settings) {
    throw new Error(body.error || 'Could not start guest session.');
  }
  const session: GuestSessionState = {
    token: body.token,
    email: body.email || params.email,
    profile: body.profile,
    settings: body.settings,
  };
  setGuestSession(session);
  return session;
}

export function isUserAdmin(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === ADMIN_OWNER_EMAIL.toLowerCase();
}

