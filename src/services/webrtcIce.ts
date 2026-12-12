import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getActiveBearerToken } from './authSession';
import {
  DEFAULT_STUN_SERVERS,
  parseIceCandidateInfo,
  type ParsedIceCandidateInfo,
} from '../utils/iceConfig';

export interface IceConfigResponse {
  rtcConfig: RTCConfiguration;
  turnConfigured: boolean;
  source: 'supabase-edge' | 'server-proxy' | 'stun-fallback';
  credentialMode?: 'ephemeral' | 'secret' | 'stun-only';
  warning?: string;
}

interface CachedIceEntry {
  iceServers: RTCIceServer[];
  expiresAt: number;
  turnConfigured: boolean;
  source: 'supabase-edge' | 'server-proxy' | 'stun-fallback';
  credentialMode?: 'ephemeral' | 'secret' | 'stun-only';
}

let cachedEntry: CachedIceEntry | null = null;
let inflightPromise: Promise<IceConfigResponse> | null = null;

export function clearIceConfigCache(): void {
  cachedEntry = null;
  inflightPromise = null;
}

function isValidIceServerArray(val: unknown): val is RTCIceServer[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every(
      (item) =>
        item &&
        typeof item === 'object' &&
        'urls' in item &&
        (typeof (item as RTCIceServer).urls === 'string' ||
          Array.isArray((item as RTCIceServer).urls)),
    )
  );
}

async function fetchFromSupabaseEdgeFunction(): Promise<{
  iceServers: RTCIceServer[];
  ttl?: number;
  credentialMode?: 'ephemeral' | 'secret';
} | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) return null;

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const response = await fetch(`${supabaseUrl}/functions/v1/get-turn-credentials`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: supabaseAnonKey,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || `TURN edge function returned ${response.status}`);
  }

  const body = (await response.json()) as {
    iceServers?: unknown;
    ttl?: number;
    credentialMode?: 'ephemeral' | 'secret';
  };
  if (!isValidIceServerArray(body.iceServers)) {
    throw new Error('TURN edge function returned an invalid iceServers configuration.');
  }
  return {
    iceServers: body.iceServers,
    ttl: body.ttl,
    credentialMode: body.credentialMode,
  };
}

async function fetchFromServerProxy(): Promise<{
  iceServers: RTCIceServer[];
  turnConfigured?: boolean;
  credentialMode?: 'ephemeral' | 'secret' | 'stun-only';
  ttl?: number;
} | null> {
  const token = await getActiveBearerToken().catch(() => null);
  if (!token) return null;

  const response = await fetch('/api/webrtc/turn-credentials', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || `TURN proxy returned ${response.status}`);
  }

  const body = (await response.json()) as {
    iceServers?: unknown;
    turnConfigured?: boolean;
    credentialMode?: 'ephemeral' | 'secret' | 'stun-only';
    ttl?: number;
  };
  if (!isValidIceServerArray(body.iceServers)) {
    throw new Error('TURN proxy returned an invalid iceServers configuration.');
  }
  return {
    iceServers: body.iceServers,
    turnConfigured: body.turnConfigured,
    credentialMode: body.credentialMode,
    ttl: body.ttl,
  };
}

export async function fetchIceConfigurationDetails(options?: {
  forceRefresh?: boolean;
}): Promise<IceConfigResponse> {
  const now = Date.now();
  if (!options?.forceRefresh && cachedEntry && cachedEntry.expiresAt > now) {
    return {
      rtcConfig: {
        iceServers: cachedEntry.iceServers,
        iceCandidatePoolSize: 2,
      },
      turnConfigured: cachedEntry.turnConfigured,
      source: cachedEntry.source,
      credentialMode: cachedEntry.credentialMode,
    };
  }

  if (!options?.forceRefresh && inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = (async (): Promise<IceConfigResponse> => {
    let lastErrorMessage: string | undefined;

    try {
      if (isSupabaseConfigured && supabase) {
        try {
          const edgeResult = await fetchFromSupabaseEdgeFunction();
          if (edgeResult) {
            const ttlMs = Math.max(30, Math.min(edgeResult.ttl ?? 300, 3600)) * 1000;
            cachedEntry = {
              iceServers: edgeResult.iceServers,
              expiresAt: Date.now() + ttlMs - 15_000,
              turnConfigured: true,
              source: 'supabase-edge',
              credentialMode: edgeResult.credentialMode || 'secret',
            };
            return {
              rtcConfig: {
                iceServers: edgeResult.iceServers,
                iceCandidatePoolSize: 2,
              },
              turnConfigured: true,
              source: 'supabase-edge',
              credentialMode: edgeResult.credentialMode || 'secret',
            };
          }
        } catch (err) {
          lastErrorMessage = err instanceof Error ? err.message : 'Unable to fetch TURN credentials.';
        }
      }

      try {
        const proxyResult = await fetchFromServerProxy();
        if (proxyResult) {
          const ttlMs = Math.max(30, Math.min(proxyResult.ttl ?? 300, 3600)) * 1000;
          const configured = Boolean(proxyResult.turnConfigured);
          cachedEntry = {
            iceServers: proxyResult.iceServers,
            expiresAt: Date.now() + ttlMs - 15_000,
            turnConfigured: configured,
            source: configured ? 'server-proxy' : 'stun-fallback',
            credentialMode: proxyResult.credentialMode,
          };
          return {
            rtcConfig: {
              iceServers: proxyResult.iceServers,
              iceCandidatePoolSize: 2,
            },
            turnConfigured: configured,
            source: configured ? 'server-proxy' : 'stun-fallback',
            credentialMode: proxyResult.credentialMode,
            ...(lastErrorMessage ? { warning: lastErrorMessage } : {}),
          };
        }
      } catch (err) {
        lastErrorMessage = err instanceof Error ? err.message : lastErrorMessage;
      }
    } finally {
      inflightPromise = null;
    }

    return {
      rtcConfig: {
        iceServers: DEFAULT_STUN_SERVERS as RTCIceServer[],
      },
      turnConfigured: false,
      source: 'stun-fallback',
      credentialMode: 'stun-only',
      ...(lastErrorMessage ? { warning: lastErrorMessage } : {}),
    };
  })();

  return inflightPromise;
}

export async function fetchRtcConfiguration(options?: {
  forceRefresh?: boolean;
}): Promise<RTCConfiguration> {
  const details = await fetchIceConfigurationDetails(options);
  return details.rtcConfig;
}

export interface IceGatherProbeResult {
  candidates: ParsedIceCandidateInfo[];
  hasHost: boolean;
  hasSrflx: boolean;
  hasRelay: boolean;
  iceGatheringState: RTCIceGatheringState;
}

export async function probeIceCandidateGathering(
  rtcConfig: RTCConfiguration,
  timeoutMs = 5000,
): Promise<IceGatherProbeResult> {
  const pc = new RTCPeerConnection(rtcConfig);
  const candidates: ParsedIceCandidateInfo[] = [];

  try {
    pc.createDataChannel('ice-probe');

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      const finish = () => {
        clearTimeout(timer);
        resolve();
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate) {
          finish();
          return;
        }
        if (event.candidate.candidate) {
          candidates.push(parseIceCandidateInfo(event.candidate.candidate));
        }
      };

      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          finish();
        }
      };

      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .catch(finish);
    });

    return {
      candidates,
      hasHost: candidates.some((c) => c.type === 'host'),
      hasSrflx: candidates.some((c) => c.type === 'srflx'),
      hasRelay: candidates.some((c) => c.type === 'relay'),
      iceGatheringState: pc.iceGatheringState,
    };
  } finally {
    pc.close();
  }
}
