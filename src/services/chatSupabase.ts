import { supabase } from '../lib/supabase';
import type { BusinessProfile, CodeDirectoryEntry, UserProfile } from '../types/chat';
import {
  clampPayloadString,
  isValidUniqueCode,
  normalizeUsername,
  PrivacyMode,
  sanitizeAvatarUrl,
} from '../utils/chatLogic';
import { lookupDirectoryExact, syncProfileToDirectory } from './relayApi';

interface SupabaseProfileRow {
  uid: string;
  nickname: string;
  username: string | null;
  avatar_url: string;
  unique_code: string;
  privacy: PrivacyMode;
  bio: string;
  is_guest?: boolean;
  suspended?: boolean;
  privacy_settings?: UserProfile['privacySettings'];
  created_at?: string;
  updated_at?: string;
}

function mapProfileRow(row: SupabaseProfileRow): UserProfile {
  return {
    uid: row.uid,
    nickname: row.nickname,
    ...(row.username ? { username: row.username } : {}),
    avatarUrl: row.avatar_url || '',
    uniqueCode: row.unique_code,
    privacy: row.privacy,
    bio: row.bio || '',
    isGuest: Boolean(row.is_guest),
    suspended: Boolean(row.suspended),
    privacySettings: row.privacy_settings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session?.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('uid', uid)
    .maybeSingle<SupabaseProfileRow>();
  if (error) {
    throw new Error(error.message);
  }
  return data ? mapProfileRow(data) : null;
}

export async function lookupUserByCode(code: string): Promise<CodeDirectoryEntry | null> {
  if (!isValidUniqueCode(code)) {
    throw new Error('Please enter a valid 10-digit unique code.');
  }

  // Unified directory covers both Supabase Google users and Guest accounts
  try {
    const shared = await lookupDirectoryExact({ code });
    if (shared) return shared;
  } catch {
    // Fallback directly to Supabase code_directory when signed in via Supabase Auth
  }

  if (!supabase) return null;
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session?.user) return null;

  const { data, error } = await supabase
    .from('code_directory')
    .select('code, uid, nickname, username, avatar_url, privacy, bio, is_guest')
    .eq('code', code)
    .maybeSingle<{
      code: string;
      uid: string;
      nickname: string;
      username: string | null;
      avatar_url: string;
      privacy: PrivacyMode;
      bio: string | null;
      is_guest: boolean | null;
    }>();

  if (!error && data) {
    return {
      code: data.code,
      uid: data.uid,
      nickname: data.nickname,
      ...(data.username ? { username: data.username } : {}),
      avatarUrl: data.avatar_url || '',
      privacy: data.privacy,
      bio: data.bio || '',
      isGuest: Boolean(data.is_guest),
    };
  }

  const { data: profData, error: profErr } = await supabase
    .from('profiles')
    .select('unique_code, uid, nickname, username, avatar_url, privacy, bio, is_guest')
    .eq('unique_code', code)
    .maybeSingle<{
      unique_code: string;
      uid: string;
      nickname: string;
      username: string | null;
      avatar_url: string;
      privacy: PrivacyMode;
      bio: string | null;
      is_guest: boolean | null;
    }>();

  if (profErr || !profData) return null;
  return {
    code: profData.unique_code,
    uid: profData.uid,
    nickname: profData.nickname,
    ...(profData.username ? { username: profData.username } : {}),
    avatarUrl: profData.avatar_url || '',
    privacy: profData.privacy,
    bio: profData.bio || '',
    isGuest: Boolean(profData.is_guest),
  };
}

export async function allocateSupabaseUniqueCode(uid: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('allocate_unique_code', { target_uid: uid });
  if (!error && typeof data === 'string' && isValidUniqueCode(data)) {
    return data;
  }
  return null;
}

export async function completeOnboardingProfile(params: {
  uid: string;
  email: string;
  nickname: string;
  username?: string;
  avatarUrl: string;
  uniqueCode: string;
  privacy: PrivacyMode;
  bio: string;
  businessProfile?: BusinessProfile;
}): Promise<UserProfile> {
  const cleanNickname = clampPayloadString(params.nickname, 32);
  const cleanUsername = params.username ? normalizeUsername(params.username) : '';
  const cleanAvatar = sanitizeAvatarUrl(params.avatarUrl) || params.avatarUrl.trim();
  const cleanBio = clampPayloadString(params.bio, 160);
  const code = params.uniqueCode.trim();

  if (cleanNickname.length < 2) {
    throw new Error('Nickname must be at least 2 characters.');
  }
  if (!isValidUniqueCode(code)) {
    throw new Error('Unique code must be exactly 10 digits.');
  }
  if (cleanUsername && cleanUsername.length < 3) {
    throw new Error('Username must be 3–24 lowercase alphanumeric characters or underscores.');
  }

  if (supabase) {
    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('uid')
      .eq('uid', params.uid)
      .maybeSingle();

    if (existingProfile) {
      throw new Error('Profile already exists.');
    }

    const { data: existingCode } = await supabase
      .from('code_directory')
      .select('uid')
      .eq('code', code)
      .maybeSingle();

    if (existingCode && existingCode.uid !== params.uid) {
      throw new Error('That 10-digit code is already claimed.');
    }

    if (cleanUsername) {
      const { data: existingUser } = await supabase
        .from('username_directory')
        .select('uid')
        .eq('username', cleanUsername)
        .maybeSingle();

      if (existingUser && existingUser.uid !== params.uid) {
        throw new Error('That @username is already taken.');
      }
    }

    const now = new Date().toISOString();
    const { error: profErr } = await supabase.from('profiles').insert({
      uid: params.uid,
      nickname: cleanNickname,
      username: cleanUsername || null,
      avatar_url: cleanAvatar,
      unique_code: code,
      privacy: params.privacy,
      bio: cleanBio,
      is_guest: false,
      created_at: now,
      updated_at: now,
    });
    if (profErr) {
      throw new Error(profErr.message);
    }

    const { error: dirErr } = await supabase.from('code_directory').insert({
      code,
      uid: params.uid,
      nickname: cleanNickname,
      username: cleanUsername || null,
      avatar_url: cleanAvatar,
      privacy: params.privacy,
      bio: cleanBio,
      is_guest: false,
      created_at: now,
      updated_at: now,
    });
    if (dirErr) {
      throw new Error(dirErr.message);
    }

    if (cleanUsername) {
      await supabase.from('username_directory').insert({
        username: cleanUsername,
        uid: params.uid,
        code,
        created_at: now,
      });
    }

    await supabase.from('users_private').upsert({
      uid: params.uid,
      email: clampPayloadString(params.email, 254),
      is_guest: false,
      created_at: now,
      updated_at: now,
    });
  }

  const synced = await syncProfileToDirectory({
    nickname: cleanNickname,
    ...(cleanUsername ? { username: cleanUsername } : {}),
    avatarUrl: cleanAvatar,
    uniqueCode: code,
    privacy: params.privacy,
    bio: cleanBio,
    ...(params.businessProfile ? { businessProfile: params.businessProfile } : {}),
  }).catch(() => null);

  return (
    synced?.profile || {
      uid: params.uid,
      nickname: cleanNickname,
      ...(cleanUsername ? { username: cleanUsername } : {}),
      avatarUrl: cleanAvatar,
      uniqueCode: code,
      privacy: params.privacy,
      bio: cleanBio,
      ...(params.businessProfile ? { businessProfile: params.businessProfile } : {}),
    }
  );
}

export async function updateSupabaseProfileKeepingCode(params: {
  uid: string;
  permanentCode: string;
  newUniqueCode?: string;
  oldUsername?: string;
  newUsername?: string;
  nickname: string;
  avatarUrl: string;
  privacy: PrivacyMode;
  bio: string;
}): Promise<void> {
  if (!supabase) return;
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) return;

  const cleanNickname = clampPayloadString(params.nickname, 32);
  const cleanAvatar = sanitizeAvatarUrl(params.avatarUrl) || params.avatarUrl.trim();
  const cleanBio = clampPayloadString(params.bio, 160);
  const nextUsername = params.newUsername ? normalizeUsername(params.newUsername) : '';
  const activeCode =
    params.newUniqueCode && isValidUniqueCode(params.newUniqueCode)
      ? params.newUniqueCode.trim()
      : params.permanentCode;
  const codeChanged = activeCode !== params.permanentCode;
  const now = new Date().toISOString();

  if (codeChanged) {
    const { data: cSnap } = await supabase
      .from('code_directory')
      .select('uid')
      .eq('code', activeCode)
      .maybeSingle();
    if (cSnap && cSnap.uid !== params.uid) {
      throw new Error('That 10-digit code is already claimed.');
    }
  }

  if (nextUsername && nextUsername !== params.oldUsername) {
    const { data: uSnap } = await supabase
      .from('username_directory')
      .select('uid')
      .eq('username', nextUsername)
      .maybeSingle();
    if (uSnap && uSnap.uid !== params.uid) {
      throw new Error('That @username is already taken.');
    }
    await supabase.from('username_directory').upsert({
      username: nextUsername,
      uid: params.uid,
      code: activeCode,
      created_at: now,
    });
  } else if (codeChanged && nextUsername) {
    await supabase
      .from('username_directory')
      .update({ code: activeCode })
      .eq('username', nextUsername)
      .eq('uid', params.uid);
  }

  if (params.oldUsername && params.oldUsername !== nextUsername) {
    await supabase
      .from('username_directory')
      .delete()
      .eq('username', params.oldUsername)
      .eq('uid', params.uid);
  }

  if (codeChanged) {
    await supabase
      .from('code_directory')
      .delete()
      .eq('code', params.permanentCode)
      .eq('uid', params.uid);
    await supabase.from('code_directory').upsert({
      code: activeCode,
      uid: params.uid,
      nickname: cleanNickname,
      username: nextUsername || null,
      avatar_url: cleanAvatar,
      privacy: params.privacy,
      bio: cleanBio,
      is_guest: false,
      created_at: now,
      updated_at: now,
    });
  } else {
    await supabase
      .from('code_directory')
      .update({
        nickname: cleanNickname,
        username: nextUsername || null,
        avatar_url: cleanAvatar,
        privacy: params.privacy,
        bio: cleanBio,
        updated_at: now,
      })
      .eq('code', activeCode)
      .eq('uid', params.uid);
  }

  await supabase
    .from('profiles')
    .update({
      nickname: cleanNickname,
      username: nextUsername || null,
      avatar_url: cleanAvatar,
      unique_code: activeCode,
      privacy: params.privacy,
      bio: cleanBio,
      updated_at: now,
    })
    .eq('uid', params.uid);
}

export async function deleteSupabaseAccountCleanup(
  uid: string,
  profile: UserProfile,
): Promise<void> {
  if (!supabase) return;
  await supabase.from('code_directory').delete().eq('code', profile.uniqueCode).eq('uid', uid);
  if (profile.username) {
    await supabase
      .from('username_directory')
      .delete()
      .eq('username', profile.username)
      .eq('uid', uid);
  }
  await supabase.from('users_private').delete().eq('uid', uid);
  await supabase.from('profiles').delete().eq('uid', uid);
}
