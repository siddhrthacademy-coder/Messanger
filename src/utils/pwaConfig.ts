export interface PwaManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: 'any' | 'maskable';
}

export interface BinaryMessengerManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  theme_color: string;
  background_color: string;
  display: 'standalone';
  start_url: string;
  scope: string;
  icons: PwaManifestIcon[];
}

export const BINARY_MESSENGER_MANIFEST: BinaryMessengerManifest = {
  id: '/',
  name: 'Binary Messenger',
  short_name: 'Binary Chat',
  description:
    'Message privately on Binary Messenger — a fast WhatsApp-style web messenger for instant chat, 24h statuses, cloud file sharing, and HD audio/video calls.',
  theme_color: '#008069',
  background_color: '#FCF5EB',
  display: 'standalone',
  start_url: '/',
  scope: '/',
  icons: [
    {
      src: '/pwa-192x192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/pwa-maskable-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};

export function isIosUserAgent(userAgent: string): boolean {
  const ua = String(userAgent || '').toLowerCase();
  return /iphone|ipad|ipod/.test(ua);
}
