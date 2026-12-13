import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCanonicalUrl,
  buildRobotsTxt,
  buildSitemapXml,
  DEFAULT_PUBLIC_SITE_URL,
  resolvePublicBaseUrl,
} from './seoLogic.ts';

test('resolvePublicBaseUrl prioritizes valid APP_URL over headers', () => {
  const url = resolvePublicBaseUrl({
    appUrl: 'https://messanger-uzo4.onrender.com/',
    forwardedProto: 'http',
    forwardedHost: 'internal.local:3000',
  });
  assert.equal(url, 'https://messanger-uzo4.onrender.com');
});

test('resolvePublicBaseUrl resolves reverse proxy forwarded host and proto', () => {
  const url = resolvePublicBaseUrl({
    forwardedProto: 'https, http',
    forwardedHost: 'messanger-uzo4.onrender.com, proxy.internal',
    host: '127.0.0.1:3000',
  });
  assert.equal(url, 'https://messanger-uzo4.onrender.com');
});

test('resolvePublicBaseUrl uses http for localhost when proto is missing', () => {
  const url = resolvePublicBaseUrl({
    host: 'localhost:3000',
  });
  assert.equal(url, 'http://localhost:3000');
});

test('resolvePublicBaseUrl falls back safely when headers are invalid', () => {
  const url = resolvePublicBaseUrl({
    appUrl: 'not-a-valid-url',
    host: 'bad host with spaces',
  });
  assert.equal(url, DEFAULT_PUBLIC_SITE_URL);
});

test('buildRobotsTxt includes Allow, private Disallow rules, and Sitemap URL', () => {
  const robots = buildRobotsTxt('https://messanger-uzo4.onrender.com/');
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Sitemap: https:\/\/messanger-uzo4\.onrender\.com\/sitemap\.xml/);
});

test('buildSitemapXml generates valid XML urlset with escaped canonical URL', () => {
  const xml = buildSitemapXml('https://messanger-uzo4.onrender.com/', '2026-12-12');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /<loc>https:\/\/messanger-uzo4\.onrender\.com\/<\/loc>/);
  assert.match(xml, /<lastmod>2026-12-12<\/lastmod>/);
  assert.match(xml, /<priority>1\.0<\/priority>/);
});

test('buildCanonicalUrl strips trailing origin slashes and preserves root slash', () => {
  assert.equal(buildCanonicalUrl('https://messanger-uzo4.onrender.com/', '/'), 'https://messanger-uzo4.onrender.com/');
  assert.equal(buildCanonicalUrl('https://messanger-uzo4.onrender.com', ''), 'https://messanger-uzo4.onrender.com/');
  assert.equal(buildCanonicalUrl('http://localhost:3000', '/chat'), 'http://localhost:3000/chat');
});
