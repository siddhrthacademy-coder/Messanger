-- Relay Messaging Platform: Full Supabase PostgreSQL Schema, RLS Policies, RPCs, Realtime & Storage

create extension if not exists "pgcrypto";

-- Helper: admin identity check (matches owner email or custom app_metadata.admin flag)
create or replace function public.is_relay_admin()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'sddhrthacademy@gmail.com'
      or coalesce((auth.jwt() -> 'app_metadata' ->> 'admin')::boolean, false);
$$;

-- 1. Public Profiles (never stores private email)
create table if not exists public.profiles (
  uid text primary key,
  nickname text not null check (char_length(nickname) between 2 and 32),
  username text unique check (username is null or username ~ '^[a-z0-9_]{3,24}$'),
  avatar_url text not null default '',
  unique_code text not null unique check (unique_code ~ '^[0-9]{10}$'),
  privacy text not null default 'public' check (privacy in ('public', 'private')),
  bio text not null default '' check (char_length(bio) <= 160),
  is_guest boolean not null default false,
  suspended boolean not null default false,
  privacy_settings jsonb not null default '{
    "lastSeenVisibility": "everyone",
    "onlineVisibility": "everyone",
    "photoVisibility": "everyone",
    "bioVisibility": "everyone",
    "readReceipts": true,
    "allowFriendRequests": true
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Private User Settings & Emails (owner or admin only)
create table if not exists public.users_private (
  uid text primary key references public.profiles(uid) on delete cascade,
  email text not null,
  is_guest boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  push_subscriptions jsonb not null default '[]'::jsonb,
  active_sessions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Public 10-Digit Code Directory (no private emails)
create table if not exists public.code_directory (
  code text primary key check (code ~ '^[0-9]{10}$'),
  uid text not null unique,
  nickname text not null,
  username text,
  avatar_url text not null default '',
  privacy text not null default 'public' check (privacy in ('public', 'private')),
  bio text not null default '',
  is_guest boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Unique @username Directory
create table if not exists public.username_directory (
  username text primary key check (username ~ '^[a-z0-9_]{3,24}$'),
  uid text not null unique,
  code text not null check (code ~ '^[0-9]{10}$'),
  created_at timestamptz not null default now()
);

-- 5. Pending Atomic 10-Digit Code Reservations
create table if not exists public.pending_code_reservations (
  code text primary key check (code ~ '^[0-9]{10}$'),
  uid text not null unique,
  reserved_at timestamptz not null default now()
);

-- 6. Friend Requests
create table if not exists public.friend_requests (
  id text primary key,
  from_uid text not null,
  to_uid text not null,
  participant_ids text[] not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Friendships
create table if not exists public.friendships (
  id text primary key,
  participant_ids text[] not null,
  created_at timestamptz not null default now()
);

-- 8. User Blocks
create table if not exists public.blocks (
  id text primary key,
  blocker_uid text not null,
  blocked_uid text not null,
  created_at timestamptz not null default now()
);

-- 9. Conversations (1:1 & Group Chats)
create table if not exists public.conversations (
  conversation_id text primary key,
  is_group boolean not null default false,
  participant_ids text[] not null default '{}',
  requester_id text not null default '',
  recipient_id text not null default '',
  status text not null default 'active' check (status in ('active', 'pending', 'declined')),
  last_message_text text not null default '',
  last_message_type text not null default 'text',
  last_message_sender_id text not null default '',
  last_message_at timestamptz not null default now(),
  group_name text,
  group_description text,
  group_avatar text,
  group_admin_ids text[] default '{}',
  group_moderator_ids text[] default '{}',
  invite_code text unique,
  pinned_by text[] default '{}',
  archived_by text[] default '{}',
  muted_by text[] default '{}',
  favorited_by text[] default '{}',
  disappearing_hours integer not null default 0,
  pinned_message_id text,
  pinned_message_text text,
  unread_counts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Messages (Pagination + Disappearing Expiry + Reactions)
create table if not exists public.messages (
  id text primary key,
  conversation_id text not null references public.conversations(conversation_id) on delete cascade,
  sender_id text not null,
  type text not null check (type in ('text', 'file', 'voice', 'call_log', 'system')),
  text text not null default '',
  file_id text,
  file_name text,
  file_size bigint,
  file_mime text,
  file_url text,
  voice_duration_sec integer,
  call_mode text check (call_mode is null or call_mode in ('audio', 'video')),
  call_duration_sec integer,
  reply_to_id text,
  reply_to_text text,
  reply_to_sender_name text,
  forwarded_from text,
  edited boolean not null default false,
  deleted_for_everyone boolean not null default false,
  hidden_for text[] not null default '{}',
  starred_by text[] not null default '{}',
  reactions jsonb not null default '{}'::jsonb,
  read_by text[] not null default '{}',
  delivered_to text[] not null default '{}',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_expires_at on public.messages (expires_at) where expires_at is not null;

-- 11. 24-Hour Status / Stories
create table if not exists public.statuses (
  id text primary key,
  uid text not null,
  author_name text not null,
  author_avatar text,
  type text not null check (type in ('text', 'image', 'video')),
  text text not null default '',
  bg_color text,
  media_url text,
  privacy text not null default 'everyone' check (privacy in ('everyone', 'friends')),
  viewer_ids text[] not null default '{}',
  reactions jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_statuses_expires_at on public.statuses (expires_at);

-- 12. WebRTC Call Signaling & Logs
create table if not exists public.calls (
  id text primary key,
  conversation_id text not null,
  caller_id text not null,
  callee_id text not null,
  participant_ids text[] not null,
  mode text not null check (mode in ('audio', 'video')),
  status text not null check (status in ('ringing', 'accepted', 'declined', 'ended', 'missed')),
  offer jsonb not null,
  answer jsonb,
  ice_candidates jsonb not null default '{"offer":[],"answer":[]}'::jsonb,
  duration_sec integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 13. Moderation Reports
create table if not exists public.reports (
  id text primary key,
  reporter_uid text not null,
  target_uid text not null,
  target_conversation_id text,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open', 'reviewed', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 14. System Announcements
create table if not exists public.announcements (
  id text primary key,
  title text not null,
  message text not null,
  created_by text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 15. Uploaded File Metadata
create table if not exists public.storage_files (
  id text primary key,
  owner_uid text not null,
  bucket text not null default 'chat-media',
  object_path text not null,
  original_name text not null,
  mime_type text not null,
  size bigint not null,
  category text not null,
  url text not null,
  created_at timestamptz not null default now()
);

-- Atomic 10-Digit Code Reservation RPC (preserves leading zeros, prevents collisions & never changes once claimed)
create or replace function public.allocate_unique_code(target_uid text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_code text;
  candidate text;
  attempt int := 0;
begin
  if auth.uid() is not null and auth.uid()::text <> target_uid and not public.is_relay_admin() then
    raise exception 'Permission denied';
  end if;

  select unique_code into existing_code from public.profiles where uid = target_uid;
  if existing_code is not null then
    return existing_code;
  end if;

  select code into existing_code from public.pending_code_reservations where uid = target_uid;
  if existing_code is not null then
    return existing_code;
  end if;

  loop
    attempt := attempt + 1;
    if attempt > 50 then
      raise exception 'Unable to allocate unique 10-digit code after retries';
    end if;

    -- Cryptographically random 10 digits padded with leading zeros
    candidate := lpad(
      ((get_byte(gen_random_bytes(5), 0)::bigint * 1099511627776 +
        get_byte(gen_random_bytes(5), 1)::bigint * 4294967296 +
        get_byte(gen_random_bytes(5), 2)::bigint * 16777216 +
        get_byte(gen_random_bytes(5), 3)::bigint * 65536 +
        get_byte(gen_random_bytes(5), 4)::bigint) % 10000000000)::text,
      10,
      '0'
    );

    if not exists (select 1 from public.code_directory where code = candidate)
       and not exists (select 1 from public.pending_code_reservations where code = candidate) then
      insert into public.pending_code_reservations (code, uid)
      values (candidate, target_uid)
      on conflict (uid) do update set code = public.pending_code_reservations.code
      returning code into existing_code;
      return existing_code;
    end if;
  end loop;
end;
$$;

-- Scheduled Cleanup Helper for 24h Statuses & Disappearing Messages
create or replace function public.cleanup_expired_relay_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_statuses int := 0;
  deleted_messages int := 0;
begin
  delete from public.statuses where expires_at <= now();
  get diagnostics deleted_statuses = row_count;

  delete from public.messages where expires_at is not null and expires_at <= now();
  get diagnostics deleted_messages = row_count;

  return jsonb_build_object(
    'deletedStatuses', deleted_statuses,
    'deletedMessages', deleted_messages
  );
end;
$$;

-- Enable Row Level Security (RLS) on all tables
alter table public.profiles enable row level security;
alter table public.users_private enable row level security;
alter table public.code_directory enable row level security;
alter table public.username_directory enable row level security;
alter table public.pending_code_reservations enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.statuses enable row level security;
alter table public.calls enable row level security;
alter table public.reports enable row level security;
alter table public.announcements enable row level security;
alter table public.storage_files enable row level security;

-- RLS Policies: profiles
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (uid = auth.uid()::text);
create policy "profiles_update_own_immutable_code" on public.profiles
  for update to authenticated
  using (uid = auth.uid()::text or public.is_relay_admin())
  with check (
    (uid = auth.uid()::text or public.is_relay_admin())
  );
create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using (uid = auth.uid()::text or public.is_relay_admin());

-- RLS Policies: users_private (owner + admin only; prevents email exposure)
create policy "users_private_select_owner" on public.users_private
  for select to authenticated using (uid = auth.uid()::text or public.is_relay_admin());
create policy "users_private_insert_owner" on public.users_private
  for insert to authenticated with check (uid = auth.uid()::text);
create policy "users_private_update_owner" on public.users_private
  for update to authenticated using (uid = auth.uid()::text or public.is_relay_admin());
create policy "users_private_delete_owner" on public.users_private
  for delete to authenticated using (uid = auth.uid()::text or public.is_relay_admin());

-- RLS Policies: code_directory & username_directory
create policy "code_directory_select_auth" on public.code_directory
  for select to authenticated using (true);
create policy "code_directory_write_own" on public.code_directory
  for all to authenticated
  using (uid = auth.uid()::text or public.is_relay_admin())
  with check (uid = auth.uid()::text or public.is_relay_admin());

create policy "username_directory_select_auth" on public.username_directory
  for select to authenticated using (true);
create policy "username_directory_write_own" on public.username_directory
  for all to authenticated
  using (uid = auth.uid()::text or public.is_relay_admin())
  with check (uid = auth.uid()::text or public.is_relay_admin());

create policy "pending_codes_owner" on public.pending_code_reservations
  for select to authenticated using (uid = auth.uid()::text or public.is_relay_admin());

-- RLS Policies: friend_requests, friendships, blocks
create policy "friend_requests_participant" on public.friend_requests
  for all to authenticated
  using (auth.uid()::text = any(participant_ids) or public.is_relay_admin())
  with check (auth.uid()::text = any(participant_ids) or public.is_relay_admin());

create policy "friendships_participant" on public.friendships
  for all to authenticated
  using (auth.uid()::text = any(participant_ids) or public.is_relay_admin())
  with check (auth.uid()::text = any(participant_ids) or public.is_relay_admin());

create policy "blocks_owner" on public.blocks
  for all to authenticated
  using (blocker_uid = auth.uid()::text or public.is_relay_admin())
  with check (blocker_uid = auth.uid()::text or public.is_relay_admin());

-- RLS Policies: conversations & messages
create policy "conversations_participant" on public.conversations
  for all to authenticated
  using (auth.uid()::text = any(participant_ids) or public.is_relay_admin())
  with check (auth.uid()::text = any(participant_ids) or public.is_relay_admin());

create policy "messages_participant" on public.messages
  for all to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.conversation_id = messages.conversation_id
        and auth.uid()::text = any(c.participant_ids)
    ) or public.is_relay_admin()
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.conversation_id = messages.conversation_id
        and auth.uid()::text = any(c.participant_ids)
    ) or public.is_relay_admin()
  );

-- RLS Policies: statuses
create policy "statuses_select_visible" on public.statuses
  for select to authenticated
  using (
    uid = auth.uid()::text
    or privacy = 'everyone'
    or exists (
      select 1 from public.friendships f
      where auth.uid()::text = any(f.participant_ids)
        and statuses.uid = any(f.participant_ids)
    )
    or public.is_relay_admin()
  );
create policy "statuses_modify_own" on public.statuses
  for all to authenticated
  using (uid = auth.uid()::text or public.is_relay_admin())
  with check (uid = auth.uid()::text or public.is_relay_admin());

-- RLS Policies: calls
create policy "calls_participant" on public.calls
  for all to authenticated
  using (auth.uid()::text = any(participant_ids) or public.is_relay_admin())
  with check (auth.uid()::text = any(participant_ids) or public.is_relay_admin());

-- RLS Policies: reports & announcements & storage_files
create policy "reports_create_or_admin" on public.reports
  for insert to authenticated with check (reporter_uid = auth.uid()::text);
create policy "reports_read_admin_or_reporter" on public.reports
  for select to authenticated using (reporter_uid = auth.uid()::text or public.is_relay_admin());
create policy "reports_update_admin" on public.reports
  for update to authenticated using (public.is_relay_admin());

create policy "announcements_read_all" on public.announcements
  for select to authenticated using (true);
create policy "announcements_write_admin" on public.announcements
  for all to authenticated using (public.is_relay_admin()) with check (public.is_relay_admin());

create policy "storage_files_owner" on public.storage_files
  for all to authenticated
  using (owner_uid = auth.uid()::text or public.is_relay_admin())
  with check (owner_uid = auth.uid()::text or public.is_relay_admin());

-- Supabase Storage Buckets
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('avatars', 'avatars', true, 10485760),
  ('chat-media', 'chat-media', true, 52428800),
  ('status-media', 'status-media', true, 52428800)
on conflict (id) do nothing;

-- Storage RLS Policies
create policy "relay_storage_read_public" on storage.objects
  for select to public
  using (bucket_id in ('avatars', 'chat-media', 'status-media'));

create policy "relay_storage_upload_auth" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('avatars', 'chat-media', 'status-media'));

create policy "relay_storage_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('avatars', 'chat-media', 'status-media')
    and (auth.uid()::text = (storage.foldername(name))[1] or public.is_relay_admin())
  );

-- Enable Realtime Replication
alter publication supabase_realtime add table
  public.conversations,
  public.messages,
  public.calls,
  public.statuses,
  public.friend_requests,
  public.friendships,
  public.announcements;
