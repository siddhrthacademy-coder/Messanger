import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export interface SupabaseRealtimeCallbacks {
  onDatabaseSync: () => void;
  onPresenceChange?: (onlineUids: string[]) => void;
}

export function subscribeSupabaseRealtime(
  currentUid: string,
  callbacks: SupabaseRealtimeCallbacks,
): () => void {
  if (!supabase) {
    return () => {};
  }

  const client = supabase;
  let active = true;
  const channel: RealtimeChannel = client
    .channel(`relay-workspace-${currentUid}`, {
      config: {
        presence: { key: currentUid },
      },
    })
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages' },
      () => {
        if (active) callbacks.onDatabaseSync();
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'conversations' },
      () => {
        if (active) callbacks.onDatabaseSync();
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'calls' },
      () => {
        if (active) callbacks.onDatabaseSync();
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'statuses' },
      () => {
        if (active) callbacks.onDatabaseSync();
      },
    )
    .on('presence', { event: 'sync' }, () => {
      if (!active || !callbacks.onPresenceChange) return;
      const state = channel.presenceState();
      callbacks.onPresenceChange(Object.keys(state));
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({
          uid: currentUid,
          onlineAt: new Date().toISOString(),
        }).catch(() => {});
      }
    });

  return () => {
    active = false;
    client.removeChannel(channel).catch(() => {});
  };
}
