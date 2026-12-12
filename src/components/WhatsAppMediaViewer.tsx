import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Download,
  FileCode2,
  FileText,
  Film,
  Forward,
  Loader2,
  Music,
  Paperclip,
  Reply,
  RotateCw,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { categorizeFile, formatBytes } from '../utils/chatLogic';
import { Avatar } from './Avatar';

export interface MediaViewerItem {
  id: string;
  messageId?: string;
  fileName: string;
  fileSize?: number;
  fileMime?: string;
  fileUrl: string;
  caption?: string;
  senderName?: string;
  senderAvatar?: string;
  timestamp?: string;
}

interface WhatsAppMediaViewerProps {
  items: MediaViewerItem[];
  activeIndex: number | null;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
  onReply?: (item: MediaViewerItem) => void;
  onForward?: (item: MediaViewerItem) => void;
  onToggleStar?: (item: MediaViewerItem) => void;
  isStarred?: (item: MediaViewerItem) => boolean;
}

function isPreviewableTextFile(mime: string, fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (mime.startsWith('text/')) return true;
  if (mime.includes('json') || mime.includes('xml') || mime.includes('javascript')) return true;
  return /\.(txt|md|json|csv|ts|tsx|js|jsx|py|html|css|yml|yaml|sql|log|env|sh)$/i.test(lower);
}

export function WhatsAppMediaViewer({
  items,
  activeIndex,
  onChangeIndex,
  onClose,
  onReply,
  onForward,
  onToggleStar,
  isStarred,
}: WhatsAppMediaViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [mediaLoaded, setMediaLoaded] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const isOpen = activeIndex !== null && activeIndex >= 0 && activeIndex < items.length;
  const current = isOpen ? items[activeIndex] : null;
  const category = current
    ? categorizeFile(current.fileMime || '', current.fileName)
    : 'other';

  const isPdf = Boolean(
    current &&
      (category === 'pdf' ||
        current.fileMime === 'application/pdf' ||
        current.fileName.toLowerCase().endsWith('.pdf')),
  );
  const isTextPreview = Boolean(
    current &&
      !isPdf &&
      (category === 'code' || isPreviewableTextFile(current.fileMime || '', current.fileName)),
  );

  // Reset per-item transform state when active item changes
  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setMediaLoaded(false);
    setMediaError(false);
    setTextContent(null);
    setCopiedText(false);
  }, [current?.id, current?.fileUrl]);

  // Fetch text/code file preview when opened
  useEffect(() => {
    if (!isOpen || !current || !isTextPreview || current.fileUrl.startsWith('#')) return;
    let cancelled = false;
    setTextLoading(true);
    fetch(current.fileUrl)
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load file preview');
        return res.text();
      })
      .then((txt) => {
        if (!cancelled) setTextContent(txt.slice(0, 120_000));
      })
      .catch(() => {
        if (!cancelled) setTextContent(null);
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, current, isTextPreview]);

  // Keyboard navigation (Escape, Left, Right, +/-)
  useEffect(() => {
    if (!isOpen || activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && activeIndex > 0) {
        e.preventDefault();
        onChangeIndex(activeIndex - 1);
      } else if (e.key === 'ArrowRight' && activeIndex < items.length - 1) {
        e.preventDefault();
        onChangeIndex(activeIndex + 1);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, activeIndex, items.length, onChangeIndex, onClose]);

  const downloadHref = useMemo(() => {
    if (!current || current.fileUrl.startsWith('#')) return undefined;
    if (current.fileUrl.startsWith('data:') || current.fileUrl.startsWith('blob:')) {
      return current.fileUrl;
    }
    return `${current.fileUrl}${current.fileUrl.includes('?') ? '&' : '?'}download=1`;
  }, [current]);

  if (!isOpen || !current || activeIndex === null) return null;

  const starred = isStarred ? isStarred(current) : false;
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < items.length - 1;

  const renderDocIcon = () => {
    switch (category) {
      case 'video':
        return <Film className="h-10 w-10 text-[#25d366]" />;
      case 'audio':
        return <Music className="h-10 w-10 text-[#25d366]" />;
      case 'code':
        return <FileCode2 className="h-10 w-10 text-[#25d366]" />;
      case 'archive':
        return <Archive className="h-10 w-10 text-[#25d366]" />;
      case 'pdf':
      case 'document':
        return <FileText className="h-10 w-10 text-[#25d366]" />;
      default:
        return <Paperclip className="h-10 w-10 text-[#25d366]" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Media viewer: ${current.fileName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col bg-[#0b141a]/95 text-white backdrop-blur-md select-none"
    >
      {/* WhatsApp Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#111b21]/85 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          {current.senderName ? (
            <Avatar
              src={current.senderAvatar}
              name={current.senderName}
              size="sm"
            />
          ) : null}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold text-white">
                {current.senderName || current.fileName}
              </p>
              {items.length > 1 && (
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                  {activeIndex + 1} / {items.length}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-300">
              {current.senderName ? `${current.fileName} · ` : ''}
              {formatBytes(current.fileSize || 0)}
              {current.timestamp ? ` · ${current.timestamp}` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {category === 'image' && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="Zoom out"
                title="Zoom out"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10"
              >
                <ZoomOut className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                }}
                aria-label="Reset zoom"
                title="Reset zoom"
                className="hidden h-8 items-center rounded-full bg-white/10 px-2 font-mono text-[11px] text-slate-200 hover:bg-white/20 sm:inline-flex"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoom in"
                title="Zoom in"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10"
              >
                <ZoomIn className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                aria-label="Rotate image"
                title="Rotate 90°"
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </>
          )}

          {isTextPreview && textContent !== null && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(textContent).catch(() => {});
                setCopiedText(true);
                setTimeout(() => setCopiedText(false), 1600);
              }}
              aria-label="Copy file content"
              title="Copy content"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10"
            >
              {copiedText ? <Check className="h-4.5 w-4.5 text-[#25d366]" /> : <Copy className="h-4 w-4" />}
            </button>
          )}

          {onReply && (
            <button
              type="button"
              onClick={() => {
                onReply(current);
                onClose();
              }}
              aria-label="Reply to attachment"
              title="Reply"
              className="hidden h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 sm:flex"
            >
              <Reply className="h-4.5 w-4.5" />
            </button>
          )}

          {onToggleStar && (
            <button
              type="button"
              onClick={() => onToggleStar(current)}
              aria-label={starred ? 'Unstar attachment' : 'Star attachment'}
              title={starred ? 'Unstar' : 'Star'}
              className="hidden h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 sm:flex"
            >
              <Star className={`h-4.5 w-4.5 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>
          )}

          {onForward && (
            <button
              type="button"
              onClick={() => {
                onForward(current);
                onClose();
              }}
              aria-label="Forward attachment"
              title="Forward"
              className="hidden h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 sm:flex"
            >
              <Forward className="h-4.5 w-4.5" />
            </button>
          )}

          {downloadHref && (
            <a
              href={downloadHref}
              download={current.fileName}
              aria-label={`Download ${current.fileName}`}
              title="Download"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <Download className="h-4.5 w-4.5" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close media viewer"
            title="Close (Esc)"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Center Stage with WhatsApp Prev/Next Arrows */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden px-3 py-4 sm:px-14"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {hasPrev && (
          <button
            type="button"
            onClick={() => onChangeIndex(activeIndex - 1)}
            aria-label="Previous media"
            className="absolute top-1/2 left-2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80 sm:left-4"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {hasNext && (
          <button
            type="button"
            onClick={() => onChangeIndex(activeIndex + 1)}
            aria-label="Next media"
            className="absolute top-1/2 right-2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80 sm:right-4"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}

        {category === 'image' && (
          <div className="relative flex max-h-full max-w-full items-center justify-center overflow-auto">
            {!mediaLoaded && !mediaError && (
              <div className="flex h-64 w-64 items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-[#25d366]" />
              </div>
            )}
            {mediaError ? (
              <div className="rounded-2xl border border-white/10 bg-[#202c33] px-6 py-8 text-center">
                <p className="text-sm font-medium text-slate-200">Unable to display image preview</p>
                {downloadHref && (
                  <a
                    href={downloadHref}
                    download={current.fileName}
                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#00a884] px-4 py-2 text-xs font-semibold text-[#0b141a]"
                  >
                    <Download className="h-4 w-4" />
                    Download Image
                  </a>
                )}
              </div>
            ) : (
              <img
                key={current.id}
                src={current.fileUrl}
                alt={current.fileName}
                referrerPolicy="no-referrer"
                onLoad={() => setMediaLoaded(true)}
                onError={() => {
                  setMediaLoaded(true);
                  setMediaError(true);
                }}
                onDoubleClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transition: 'transform 160ms ease-out',
                }}
                className={`max-h-[72vh] max-w-full cursor-zoom-in rounded-lg object-contain shadow-2xl ${
                  mediaLoaded ? 'opacity-100' : 'h-0 opacity-0'
                }`}
              />
            )}
          </div>
        )}

        {category === 'video' && (
          <div className="relative flex max-h-full w-full max-w-4xl items-center justify-center">
            {!mediaLoaded && !mediaError && (
              <div className="flex h-64 w-80 items-center justify-center rounded-xl bg-black/60">
                <Loader2 className="h-8 w-8 animate-spin text-[#25d366]" />
              </div>
            )}
            <video
              key={current.id}
              src={current.fileUrl}
              controls
              autoPlay
              playsInline
              onLoadedData={() => setMediaLoaded(true)}
              onCanPlay={() => setMediaLoaded(true)}
              onError={() => {
                setMediaLoaded(true);
                setMediaError(true);
              }}
              className={`max-h-[74vh] w-full max-w-4xl rounded-xl bg-black shadow-2xl ${
                mediaLoaded ? 'block' : 'hidden'
              }`}
            />
          </div>
        )}

        {category === 'audio' && (
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#202c33] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#00a884]/15">
              <Music className="h-10 w-10 text-[#25d366]" />
            </div>
            <p className="mt-4 truncate text-sm font-semibold text-white">{current.fileName}</p>
            <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
              {formatBytes(current.fileSize || 0)}
            </p>
            <audio
              key={current.id}
              src={current.fileUrl}
              controls
              autoPlay
              className="mt-5 w-full"
            />
          </div>
        )}

        {isPdf && (
          <div className="flex h-[74vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/15 bg-white shadow-2xl">
            <iframe
              key={current.id}
              src={current.fileUrl}
              title={current.fileName}
              className="h-full w-full flex-1 border-0"
            />
          </div>
        )}

        {isTextPreview && (
          <div className="flex max-h-[74vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#111b21] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#202c33] px-4 py-2 text-xs text-slate-300">
              <span className="truncate font-mono">{current.fileName}</span>
              <span className="tabular-nums">{formatBytes(current.fileSize || 0)}</span>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {textLoading ? (
                <div className="flex h-40 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[#25d366]" />
                </div>
              ) : textContent !== null ? (
                <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-slate-100 select-text">
                  {textContent}
                </pre>
              ) : (
                <div className="py-10 text-center text-xs text-slate-400">
                  Preview unavailable for this file. Use Download above to inspect locally.
                </div>
              )}
            </div>
          </div>
        )}

        {category !== 'image' &&
          category !== 'video' &&
          category !== 'audio' &&
          !isPdf &&
          !isTextPreview && (
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#202c33] p-6 text-center shadow-2xl">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-[#00a884]/15">
                {renderDocIcon()}
              </div>
              <p className="mt-4 break-all text-base font-semibold text-white">
                {current.fileName}
              </p>
              <p className="mt-1 text-xs text-slate-300 tabular-nums">
                {(current.fileName.split('.').pop() || category).toUpperCase()} ·{' '}
                {formatBytes(current.fileSize || 0)}
              </p>
              {downloadHref && (
                <a
                  href={downloadHref}
                  download={current.fileName}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#25d366] px-6 py-2.5 text-xs font-semibold text-[#111b21] hover:bg-[#1fc35b]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download File</span>
                </a>
              )}
            </div>
          )}
      </div>

      {/* Caption & Bottom Filmstrip */}
      {(current.caption || items.length > 1) && (
        <footer className="border-t border-white/10 bg-[#111b21]/90 px-4 py-2.5">
          {current.caption && (
            <p className="mx-auto mb-2 max-w-2xl text-center text-sm text-slate-100">
              {current.caption}
            </p>
          )}
          {items.length > 1 && (
            <div className="mx-auto flex max-w-4xl items-center justify-center gap-2 overflow-x-auto py-1">
              {items.map((item, idx) => {
                const itemCat = categorizeFile(item.fileMime || '', item.fileName);
                const selected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeIndex(idx)}
                    aria-label={`View ${item.fileName}`}
                    className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                      selected
                        ? 'scale-105 border-[#25d366] ring-2 ring-[#25d366]/40'
                        : 'border-white/15 opacity-60 hover:opacity-100'
                    }`}
                  >
                    {itemCat === 'image' ? (
                      <img
                        src={item.fileUrl}
                        alt={item.fileName}
                        className="h-full w-full object-cover"
                      />
                    ) : itemCat === 'video' ? (
                      <div className="relative flex h-full w-full items-center justify-center bg-slate-900">
                        <Film className="h-5 w-5 text-[#25d366]" />
                      </div>
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[#202c33] text-slate-200">
                        <FileText className="h-5 w-5" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}
