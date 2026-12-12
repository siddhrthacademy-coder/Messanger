export interface MeteredIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface MeteredIceInput {
  username?: string | null;
  credential?: string | null;
  turnUrls?: string | null;
  turnHostname?: string | null;
}

export interface ParsedIceCandidateInfo {
  type: 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';
  protocol: 'udp' | 'tcp' | 'unknown';
  address?: string;
  port?: number;
  raw: string;
}

/**
 * Authoritative Metered ICE server URLs configured for Relay:
 * - STUN: stun:stun.relay.metered.ca:80
 * - TURN UDP: turn:global.relay.metered.ca:80 & :443
 * - TURN TCP fallback: turn:global.relay.metered.ca:80?transport=tcp
 * - TURN TLS fallback: turns:global.relay.metered.ca:443?transport=tcp
 */
export const METERED_STUN_URLS: readonly string[] = [
  'stun:stun.relay.metered.ca:80',
];

export const METERED_TURN_URLS: readonly string[] = [
  'turn:global.relay.metered.ca:80',
  'turn:global.relay.metered.ca:80?transport=tcp',
  'turn:global.relay.metered.ca:443',
  'turns:global.relay.metered.ca:443?transport=tcp',
];

export const METERED_ALL_ICE_URLS: readonly string[] = [
  ...METERED_STUN_URLS,
  ...METERED_TURN_URLS,
];

export const DEFAULT_STUN_SERVERS: MeteredIceServer[] = [
  { urls: 'stun:stun.relay.metered.ca:80' },
  { urls: 'stun:stun.l.google.com:19302' },
];

const ICE_SCHEME_REGEX = /^(stuns?|turns?):/i;

export function parseTurnUrlList(raw?: string | null): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  let candidates: string[] = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        candidates = parsed.filter((v): v is string => typeof v === 'string');
      }
    } catch {
      candidates = [];
    }
  }

  if (candidates.length === 0) {
    candidates = trimmed.split(/[\s,]+/);
  }

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const clean = item.trim().replace(/^['"]|['"]$/g, '');
    if (!clean || !ICE_SCHEME_REGEX.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    normalized.push(clean);
  }
  return normalized;
}

export function normalizeTurnHostname(raw?: string | null): string {
  if (!raw) return '';
  let host = raw.trim();
  if (!host) return '';
  host = host.replace(/^https?:\/\//i, '');
  host = host.replace(/^(stuns?|turns?):\/\//i, '');
  host = host.replace(/^(stuns?|turns?):/i, '');
  host = host.split('/')[0] || '';
  host = host.split('?')[0] || '';
  host = host.replace(/:\d+$/, '');
  host = host.trim();

  if (!host || !/^[a-z0-9.-]+$/i.test(host) || !host.includes('.')) {
    return '';
  }
  return host;
}

export function buildMeteredIceServers(input: MeteredIceInput): MeteredIceServer[] {
  const username = (input.username || '').trim();
  const credential = (input.credential || '').trim();
  if (!username || !credential) {
    throw new Error('Missing TURN_USERNAME or TURN_CREDENTIAL secret.');
  }

  const explicitUrls = parseTurnUrlList(input.turnUrls);
  let stunUrls: string[] = [];
  let turnUrls: string[] = [];

  if (explicitUrls.length > 0) {
    stunUrls = explicitUrls.filter((u) => /^stuns?:/i.test(u));
    turnUrls = explicitUrls.filter((u) => /^turns?:/i.test(u));
  } else if (input.turnHostname && normalizeTurnHostname(input.turnHostname)) {
    const hostname = normalizeTurnHostname(input.turnHostname);
    stunUrls = [...METERED_STUN_URLS];
    turnUrls = [
      `turn:${hostname}:80`,
      `turn:${hostname}:80?transport=tcp`,
      `turn:${hostname}:443`,
      `turns:${hostname}:443?transport=tcp`,
    ];
  } else {
    stunUrls = [...METERED_STUN_URLS];
    turnUrls = [...METERED_TURN_URLS];
  }

  if (turnUrls.length === 0) {
    throw new Error('TURN_URLS must contain at least one turn: or turns: URL.');
  }

  const iceServers: MeteredIceServer[] = [];
  for (const stun of stunUrls) {
    iceServers.push({ urls: stun });
  }
  iceServers.push({
    urls: turnUrls,
    username,
    credential,
  });

  return iceServers;
}

export function parseIceCandidateInfo(candidateStr: string): ParsedIceCandidateInfo {
  const raw = candidateStr || '';
  const typeMatch = raw.match(/\btyp\s+(host|srflx|prflx|relay)\b/i);
  const candidateType = (typeMatch?.[1]?.toLowerCase() || 'unknown') as ParsedIceCandidateInfo['type'];

  const parts = raw.replace(/^candidate:/i, '').trim().split(/\s+/);
  const protocolRaw = parts[2]?.toLowerCase();
  const protocol: ParsedIceCandidateInfo['protocol'] =
    protocolRaw === 'udp' || protocolRaw === 'tcp' ? protocolRaw : 'unknown';
  const address = parts[4];
  const portNum = parts[5] ? Number.parseInt(parts[5], 10) : Number.NaN;

  return {
    type: candidateType,
    protocol,
    ...(address ? { address } : {}),
    ...(Number.isFinite(portNum) ? { port: portNum } : {}),
    raw,
  };
}
