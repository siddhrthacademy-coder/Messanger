import React, { useState } from 'react';
import { Download, Images, Maximize2, X } from 'lucide-react';
import type { MessageAttachmentItem } from '../types/chat';
import { formatBytes, getAlbumGridLayout } from '../utils/chatLogic';

interface ImageAlbumCardProps {
  attachments: MessageAttachmentItem[];
  isOwn: boolean;
  onOpenAlbum: () => void;
}

export function ImageAlbumCard({ attachments, isOwn, onOpenAlbum }: ImageAlbumCardProps) {
  const { visibleCount, overflowCount } = getAlbumGridLayout(attachments.length);
  const visibleItems = attachments.slice(0, visibleCount);
  const totalBytes = attachments.reduce((sum, item) => sum + (item.fileSize || 0), 0);

  return (
    <div className="w-[260px] max-w-full sm:w-[292px]">
      <button
        type="button"
        onClick={onOpenAlbum}
        aria-label={`Open ${attachments.length} photos album`}
        className="group relative block w-full overflow-hidden rounded-xl bg-black/5 text-left focus:outline-none focus:ring-2 focus:ring-[#008069]"
      >
        <div
          className={`grid gap-0.5 ${
            attachments.length === 2
              ? 'grid-cols-2'
              : attachments.length === 3
                ? 'grid-cols-2 grid-rows-2'
                : 'grid-cols-2 grid-rows-2'
          }`}
        >
          {visibleItems.map((item, idx) => {
            const isFourthOverflow = overflowCount > 0 && idx === 3;
            const spanLeftTall = attachments.length === 3 && idx === 0;

            return (
              <div
                key={`${item.fileUrl}_${idx}`}
                className={`relative overflow-hidden bg-slate-200 dark:bg-slate-800 ${
                  spanLeftTall
                    ? 'row-span-2 h-[226px]'
                    : attachments.length === 2
                      ? 'h-[156px]'
                      : 'h-[112px]'
                }`}
              >
                <img
                  src={item.fileUrl}
                  alt={item.fileName || `Photo ${idx + 1}`}
                  loading="lazy"
                  className={`h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03] ${
                    isFourthOverflow ? 'brightness-50' : ''
                  }`}
                />
                {isFourthOverflow && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
                    <span className="font-display text-2xl font-bold tracking-tight text-white drop-shadow-sm tabular-nums">
                      +{overflowCount}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div
          className={`mt-1.5 flex items-center justify-between gap-2 px-0.5 text-[11px] ${
            isOwn
              ? 'text-slate-600 dark:text-emerald-100/80'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-medium">
            <Images className="h-3.5 w-3.5 text-[#008069] dark:text-[#25d366]" />
            <span>{attachments.length} photos</span>
          </span>
          {totalBytes > 0 && <span className="font-mono tabular-nums">{formatBytes(totalBytes)}</span>}
        </div>
      </button>
    </div>
  );
}

interface AlbumGalleryModalProps {
  open: boolean;
  attachments: MessageAttachmentItem[];
  senderName: string;
  timestamp: string;
  caption?: string;
  onClose: () => void;
  onExpandImage: (index: number) => void;
}

export function AlbumGalleryModal({
  open,
  attachments,
  senderName,
  timestamp,
  caption,
  onClose,
  onExpandImage,
}: AlbumGalleryModalProps) {
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});

  if (!open || attachments.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo album (${attachments.length} photos)`}
      className="fixed inset-0 z-50 flex flex-col bg-[#0b141a]/95 text-white backdrop-blur-sm"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#111b21]/95 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">
            {senderName} · {attachments.length} Photos
          </p>
          {timestamp && (
            <p className="text-[11px] text-slate-400">{timestamp} · Tap any photo to expand</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close album gallery"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {/* Line-Wise Vertical Stacked Photo List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6">
        <div className="mx-auto max-w-xl space-y-4">
          {caption && (
            <div className="rounded-xl border border-white/10 bg-[#202c33] px-4 py-3 text-sm text-slate-100">
              {caption}
            </div>
          )}

          {attachments.map((item, idx) => (
            <div
              key={`${item.fileUrl}_${idx}`}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#182229] shadow-lg"
            >
              <button
                type="button"
                onClick={() => onExpandImage(idx)}
                aria-label={`Expand photo ${idx + 1} of ${attachments.length}`}
                className="group relative block w-full bg-black text-left focus:outline-none focus:ring-2 focus:ring-[#25d366]"
              >
                {failedIndices[idx] ? (
                  <div className="flex h-56 items-center justify-center text-xs text-slate-400">
                    Image preview unavailable
                  </div>
                ) : (
                  <img
                    src={item.fileUrl}
                    alt={item.fileName || `Photo ${idx + 1}`}
                    loading="lazy"
                    onError={() => setFailedIndices((prev) => ({ ...prev, [idx]: true }))}
                    className="max-h-[65vh] w-full object-contain transition-opacity group-hover:opacity-95"
                  />
                )}
                <span className="absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-white tabular-nums">
                  {idx + 1} / {attachments.length}
                </span>
                <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white opacity-90 group-hover:bg-[#008069]">
                  <Maximize2 className="h-3 w-3" />
                  <span>Expand</span>
                </span>
              </button>

              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-slate-300">
                <span className="truncate font-medium">
                  {item.fileName || `Photo ${idx + 1}`}
                </span>
                <div className="flex shrink-0 items-center gap-3">
                  {typeof item.fileSize === 'number' && item.fileSize > 0 && (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatBytes(item.fileSize)}
                    </span>
                  )}
                  <a
                    href={item.fileUrl}
                    download={item.fileName || `photo-${idx + 1}`}
                    aria-label={`Download photo ${idx + 1}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
