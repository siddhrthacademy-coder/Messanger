import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  try {
    const payload = (await req.json()) as {
      record?: {
        id: string;
        conversation_id: string;
        sender_id: string;
        type: string;
        text?: string;
      };
    };

    const record = payload?.record;
    if (!record) {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: conv } = await adminClient
      .from('conversations')
      .select('participant_ids, muted_by, is_group, group_name')
      .eq('conversation_id', record.conversation_id)
      .maybeSingle();

    if (!conv) {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const mutedSet = new Set<string>(conv.muted_by || []);
    const recipients = ((conv.participant_ids || []) as string[]).filter(
      (uid) => uid !== record.sender_id && !mutedSet.has(uid),
    );

    if (recipients.length === 0) {
      return new Response(JSON.stringify({ ok: true, notified: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: privates } = await adminClient
      .from('users_private')
      .select('uid, push_subscriptions')
      .in('uid', recipients);

    const subscriptionCount = (privates || []).reduce(
      (acc, row) => acc + (Array.isArray(row.push_subscriptions) ? row.push_subscriptions.length : 0),
      0,
    );

    return new Response(
      JSON.stringify({
        ok: true,
        recipients: recipients.length,
        subscriptionsFound: subscriptionCount,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Push dispatch error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
});
