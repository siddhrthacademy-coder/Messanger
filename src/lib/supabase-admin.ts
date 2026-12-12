import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const ADMIN_OWNER_EMAIL = 'sddhrthacademy@gmail.com';

const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

export const isSupabaseServerConfigured = Boolean(
  supabaseUrl &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('YOUR_PROJECT_REF') &&
    (serviceRoleKey || anonKey),
);

export const hasSupabaseServiceRole = Boolean(isSupabaseServerConfigured && serviceRoleKey);

export const supabaseAdmin: SupabaseClient | null = isSupabaseServerConfigured
  ? createClient(supabaseUrl, serviceRoleKey || anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  : null;

export async function verifySupabaseJwt(token: string): Promise<{
  uid: string;
  email: string;
  isAdmin: boolean;
} | null> {
  if (!supabaseAdmin || !token) return null;
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) return null;
    const identityEmail = Array.isArray(data.user.identities)
      ? data.user.identities
          .map((id) => (id?.identity_data && typeof id.identity_data.email === 'string' ? id.identity_data.email : ''))
          .find(Boolean) || ''
      : '';
    const metaEmail =
      typeof data.user.user_metadata?.email === 'string' ? data.user.user_metadata.email : '';
    const email = (data.user.email || metaEmail || identityEmail || '').trim().toLowerCase();
    const isAdmin =
      email === ADMIN_OWNER_EMAIL.toLowerCase() ||
      data.user.app_metadata?.admin === true;
    return {
      uid: data.user.id,
      email,
      isAdmin,
    };
  } catch {
    return null;
  }
}
