import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('YOUR_PROJECT_REF') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY'),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;

export async function signInWithGooglePopup(): Promise<Session | null> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment secrets, or use Continue as Guest below.',
    );
  }

  // Pre-check whether Google provider is enabled in Supabase Auth to avoid opening a raw 400 JSON popup
  try {
    const settingsRes = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
    });
    if (settingsRes.ok) {
      const settingsJson = (await settingsRes.json()) as {
        external?: Record<string, boolean>;
      };
      if (settingsJson.external && settingsJson.external.google === false) {
        throw new Error(
          'Google Sign-In is not enabled in your Supabase project yet. Enable Google under Supabase Dashboard → Authentication → Providers → Google, or use Continue as Guest below.',
        );
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('not enabled in your Supabase project')) {
      throw err;
    }
    // Ignore transient network errors on pre-check and continue normal OAuth flow
  }

  const redirectTo = `${window.location.origin}/auth/callback`;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  });

  if (error || !data?.url) {
    throw new Error(error?.message || 'Could not start Google Sign-In with Supabase.');
  }

  const popup = window.open(
    data.url,
    'relay_google_oauth',
    'width=540,height=680,menubar=no,toolbar=no',
  );

  if (!popup) {
    if (window.self === window.top) {
      window.location.assign(data.url);
      return null;
    }
    throw new Error('Popup was blocked by the browser. Please allow popups and try again.');
  }

  return new Promise<Session | null>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      clearInterval(closedTimer);
      clearTimeout(timeoutTimer);
    };

    const onMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost')
      ) {
        return;
      }

      if (event.data?.type !== 'SUPABASE_OAUTH_CALLBACK') return;
      settled = true;
      cleanup();

      try {
        const searchParams = new URLSearchParams(event.data.search || '');
        const hashParams = new URLSearchParams(
          String(event.data.hash || '').replace(/^#/, ''),
        );

        const errDesc =
          searchParams.get('error_description') ||
          hashParams.get('error_description') ||
          searchParams.get('error') ||
          hashParams.get('error');
        if (errDesc) {
          reject(new Error(errDesc));
          return;
        }

        const code = searchParams.get('code');
        if (code) {
          const { data: exData, error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exErr) {
            reject(new Error(exErr.message));
            return;
          }
          resolve(exData.session);
          return;
        }

        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data: setData, error: setErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (setErr) {
            reject(new Error(setErr.message));
            return;
          }
          resolve(setData.session);
          return;
        }

        const { data: current } = await supabase.auth.getSession();
        resolve(current.session);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('OAuth callback failed.'));
      }
    };

    window.addEventListener('message', onMessage);

    const closedTimer = setInterval(() => {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        supabase.auth.getSession().then(({ data: s }) => resolve(s.session)).catch(() => resolve(null));
      }
    }, 450);

    const timeoutTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Google sign-in timed out.'));
      }
    }, 120_000);
  });
}

export async function signUpWithEmailPassword(
  email: string,
  password: string,
  nickname?: string,
): Promise<{ session: Session | null; needsEmailConfirmation: boolean }> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
      data: nickname?.trim() ? { full_name: nickname.trim() } : undefined,
    },
  });
  if (error) {
    throw new Error(error.message || 'Could not create account.');
  }
  return {
    session: data.session ?? null,
    needsEmailConfirmation: Boolean(data.user && !data.session),
  };
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<Session | null> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    throw new Error(error.message || 'Invalid email or password.');
  }
  return data.session ?? null;
}

