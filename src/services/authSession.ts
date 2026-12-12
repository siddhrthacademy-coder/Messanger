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

let inMemoryGuestSession: GuestSessionState | null = null;
let inMemoryEmailSession: EmailSessionState | null = null;

export function loadGuestSession(): GuestSessionState | null {
  if (inMemoryGuestSession) return inMemoryGuestSession;
  try {
    const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestSessionState;
    if (parsed?.token && parsed?.profile?.uid) {
      inMemoryGuestSession = parsed;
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
    } else {
      sessionStorage.removeItem(GUEST_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadEmailSession(): EmailSessionState | null {
  if (inMemoryEmailSession) return inMemoryEmailSession;
  try {
    const raw = localStorage.getItem(EMAIL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EmailSessionState;
    if (parsed?.token && parsed?.uid) {
      inMemoryEmailSession = parsed;
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setEmailSession(session: EmailSessionState | null): void {
  inMemoryEmailSession = session;
  try {
    if (session) {
      localStorage.setItem(EMAIL_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(EMAIL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function getActiveBearerToken(): Promise<string> {
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      return data.session.access_token;
    }
  }
  const emailSess = loadEmailSession();
  if (emailSess?.token) {
    return emailSess.token;
  }
  const guest = loadGuestSession();
  if (guest?.token) {
    return guest.token;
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

