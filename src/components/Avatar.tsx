import { useEffect, useState } from 'react';
import { AVATAR_PRESETS } from '../data/demoSeed';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

export function getFallbackAvatarUrl(seed: string): string {
  const clean = (seed || 'Binary Messenger').trim();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PRESETS[hash % AVATAR_PRESETS.length].url;
}

export function Avatar({ src, name, size = 'md', className = '' }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeCls = SIZE_CLASSES[size];
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const isUnbundledDevPreset = cleanSrc.startsWith('/src/assets/images/avatar_preset_');
  const effectiveSrc =
    !cleanSrc || isUnbundledDevPreset || failed
      ? getFallbackAvatarUrl(name || 'User')
      : cleanSrc;

  return (
    <img
      src={effectiveSrc}
      alt={name || 'Profile picture'}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed) setFailed(true);
      }}
      className={`shrink-0 rounded-full border border-slate-200 object-cover bg-slate-100 dark:border-slate-700 dark:bg-slate-800 ${sizeCls} ${className}`}
    />
  );
}
