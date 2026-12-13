export const DEFAULT_PUBLIC_SITE_URL = 'https://messanger-uzo4.onrender.com';

export interface ResolveBaseUrlInput {
  appUrl?: string | null;
  forwardedProto?: string | null;
  forwardedHost?: string | null;
  host?: string | null;
  fallbackUrl?: string;
}

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '');
}

export function resolvePublicBaseUrl(input: ResolveBaseUrlInput = {}): string {
  const fallback = stripTrailingSlashes(input.fallbackUrl || DEFAULT_PUBLIC_SITE_URL);
  const rawAppUrl = String(input.appUrl || '').trim();
  if (rawAppUrl) {
    try {
      const parsed = new URL(rawAppUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return stripTrailingSlashes(`${parsed.protocol}//${parsed.host}`);
      }
    } catch {
      // Ignore malformed APP_URL and fall back to request headers
    }
  }

  const candidateHostRaw = String(input.forwardedHost || input.host || '')
    .split(',')[0]
    .trim();

  if (candidateHostRaw && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(candidateHostRaw)) {
    const rawProto = String(input.forwardedProto || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const isLocalHost =
      candidateHostRaw.startsWith('localhost') ||
      candidateHostRaw.startsWith('127.0.0.1') ||
      candidateHostRaw.startsWith('0.0.0.0');
    const proto =
      rawProto === 'http' || rawProto === 'https'
        ? rawProto
        : isLocalHost
          ? 'http'
          : 'https';
    return `${proto}://${candidateHostRaw}`;
  }

  return fallback;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRobotsTxt(baseUrl: string): string {
  const normalizedBase = stripTrailingSlashes(baseUrl || DEFAULT_PUBLIC_SITE_URL);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /auth/',
    '',
    `Sitemap: ${normalizedBase}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(baseUrl: string, lastModIso?: string): string {
  const normalizedBase = stripTrailingSlashes(baseUrl || DEFAULT_PUBLIC_SITE_URL);
  const lastMod = (lastModIso || new Date().toISOString().slice(0, 10)).trim();
  const rootLoc = escapeXml(`${normalizedBase}/`);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${rootLoc}</loc>`,
    `    <lastmod>${escapeXml(lastMod)}</lastmod>`,
    '    <changefreq>daily</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
}

export function buildCanonicalUrl(origin: string, pathname = '/'): string {
  const cleanOrigin = stripTrailingSlashes((origin || DEFAULT_PUBLIC_SITE_URL).trim());
  const cleanPath = pathname && pathname !== '/' ? `/${pathname.replace(/^\/+/, '')}` : '/';
  return `${cleanOrigin}${cleanPath}`;
}
