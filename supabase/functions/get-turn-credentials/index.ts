import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const METERED_STUN_URL = 'stun:stun.relay.metered.ca:80';
const METERED_TURN_URLS = [
  'turn:global.relay.metered.ca:80',
  'turn:global.relay.metered.ca:80?transport=tcp',
  'turn:global.relay.metered.ca:443',
  'turns:global.relay.metered.ca:443?transport=tcp',
];

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const jsonHeaders: Record<string, string> = {
  ...corsHeaders,
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

interface EphemeralCacheEntry {
  username: string;
  credential: string;
  expiresAtMs: number;
}

// Warm-isolate cache for short-lived Metered API credentials (avoids re-minting inside propagation window)
let ephemeralCache: EphemeralCacheEntry | null = null;

function parseTurnUrlList(raw: string | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  let items: string[] = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        items = parsed.filter((v): v is string => typeof v === 'string');
      }
    } catch {
      items = [];
    }
  }
  if (items.length === 0) {
    items = trimmed.split(/[\s,]+/);
  }

  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const clean = item.trim().replace(/^['"]|['"]$/g, '');
    if (!clean || !/^(stuns?|turns?):/i.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

function formatMeteredIceServers(username: string, credential: string): IceServerEntry[] {
  const overrideUrls = parseTurnUrlList(Deno.env.get('TURN_URLS'));
  if (overrideUrls.length > 0) {
    const stuns = overrideUrls.filter((u) => /^stuns?:/i.test(u));
    const turns = overrideUrls.filter((u) => /^turns?:/i.test(u));
    const entries: IceServerEntry[] = stuns.map((u) => ({ urls: u }));
    if (turns.length > 0) {
      entries.push({ urls: turns, username, credential });
    }
    return entries;
  }

  return [
    { urls: METERED_STUN_URL },
    {
      urls: METERED_TURN_URLS,
      username,
      credential,
    },
  ];
}

async function resolveShortLivedMeteredCredentials(
  userId: string,
): Promise<{ username: string; credential: string; ttl: number; mode: 'ephemeral' } | null> {
  const appName = (Deno.env.get('METERED_APP_NAME') || '').trim();
  const secretKey = (Deno.env.get('METERED_SECRET_KEY') || '').trim();
  if (!appName || !secretKey) return null;

  const now = Date.now();
  if (ephemeralCache && ephemeralCache.expiresAtMs > now + 120_000) {
    return {
      username: ephemeralCache.username,
      credential: ephemeralCache.credential,
      ttl: Math.max(60, Math.floor((ephemeralCache.expiresAtMs - now) / 1000)),
      mode: 'ephemeral',
    };
  }

  const expiryInSeconds = 7200;
  const endpoint = `https://${encodeURIComponent(appName)}.metered.live/api/v1/turn/credential?secretKey=${encodeURIComponent(secretKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      expiryInSeconds,
      label: `relay-${userId.slice(0, 16)}`,
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    username?: string;
    password?: string;
    expiryInSeconds?: number;
  };
  if (!data?.username || !data?.password) return null;

  const ttlSec = typeof data.expiryInSeconds === 'number' ? data.expiryInSeconds : expiryInSeconds;
  ephemeralCache = {
    username: data.username,
    credential: data.password,
    expiresAtMs: now + ttlSec * 1000,
  };

  return {
    username: data.username,
    credential: data.password,
    ttl: Math.min(ttlSec, 3600),
    mode: 'ephemeral',
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: jsonHeaders,
    });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Unauthorized: missing Bearer token' }), {
        status: 401,
        headers: jsonHeaders,
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !anonKey) {
      return new Response(JSON.stringify({ error: 'Supabase environment is incomplete.' }), {
        status: 500,
        headers: jsonHeaders,
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: invalid session' }), {
        status: 401,
        headers: jsonHeaders,
      });
    }

    // Prefer short-lived Metered REST API credentials if METERED_APP_NAME & METERED_SECRET_KEY are set;
    // otherwise read TURN_USERNAME and TURN_CREDENTIAL from Supabase Edge Function Secrets.
    const ephemeral = await resolveShortLivedMeteredCredentials(user.id).catch(() => null);
    if (ephemeral) {
      return new Response(
        JSON.stringify({
          iceServers: formatMeteredIceServers(ephemeral.username, ephemeral.credential),
          ttl: ephemeral.ttl,
          credentialMode: ephemeral.mode,
        }),
        { status: 200, headers: jsonHeaders },
      );
    }

    const username = (Deno.env.get('TURN_USERNAME') || '').trim();
    const credential = (Deno.env.get('TURN_CREDENTIAL') || '').trim();
    if (!username || !credential) {
      return new Response(
        JSON.stringify({
          error:
            'Missing TURN_USERNAME or TURN_CREDENTIAL (or METERED_APP_NAME + METERED_SECRET_KEY) in Supabase Edge Function Secrets.',
        }),
        { status: 500, headers: jsonHeaders },
      );
    }

    return new Response(
      JSON.stringify({
        iceServers: formatMeteredIceServers(username, credential),
        ttl: 300,
        credentialMode: 'secret',
      }),
      { status: 200, headers: jsonHeaders },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load TURN credentials';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: jsonHeaders,
    });
  }
});
