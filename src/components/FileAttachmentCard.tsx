import { useState } from 'react';
import {
  Archive,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Music,
  Paperclip,
  Play,
} from 'lucide-react';
import { categorizeFile, formatBytes } from '../utils/chatLogic';
import { WhatsAppMediaViewer, type MediaViewerItem } from './WhatsAppMediaViewer';

interface FileAttachmentCardProps {
  fileName: string;
  fileSize?: number;
  fileMime?: string;
  fileUrl: string;
  isOwn: boolean;
  caption?: string;
  senderName?: string;
  senderAvatar?: string;
  timestamp?: string;
  onOpenViewer?: () => void;
}

export function FileAttachmentCard({
  fileName,
  fileSize = 0,
  fileMime = 'application/octet-stream',
  fileUrl,
  isOwn,
  caption,
  senderName,
  senderAvatar,
  timestamp,
  onOpenViewer,
}: FileAttachmentCardProps) {
  const [standaloneOpen, setStandaloneOpen] = useState(false);
  const [mediaLoaded, setMediaLoaded] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const category = categorizeFile(fileMime, fileName);
  const isStoredPlaceholder = fileUrl.startsWith('#');

  const downloadHref = isStoredPlaceholder
    ? undefined
    : fileUrl.startsWith('data:') || fileUrl.startsWith('blob:')
      ? fileUrl
      : `${fileUrl}${fileUrl.includes('?') ? '&' : '?'}download=1`;

  const triggerOpen = () => {
    if (isStoredPlaceholder) return;
    if (onOpenViewer) {
      onOpenViewer();
    } else {
      setStandaloneOpen(true);
    }
  };

  const renderIcon = () => {
    switch (category) {
      case 'image':
        return <ImageIcon className="h-5 w-5" />;
      case 'video':
        return <Film className="h-5 w-5" />;
      case 'audio':
        return <Music className="h-5 w-5" />;
      case 'code':
        return <FileCode2 className="h-5 w-5" />;
      case 'archive':
        return <Archive className="h-5 w-5" />;
      case 'pdf':
      case 'document':
        return <FileText className="h-5 w-5" />;
      default:
        return <Paperclip className="h-5 w-5" />;
    }
  };

  const standaloneItem: MediaViewerItem = {
    id: `single_${fileName}`,
    fileName,
    fileSize,
    fileMime,
    fileUrl,
    caption,
    senderName,
    senderAvatar,
    timestamp,
  };

  const renderStandaloneModal = () =>
    !onOpenViewer && standaloneOpen ? (
      <WhatsAppMediaViewer
        items={[standaloneItem]}
        activeIndex={0}
        onChangeIndex={() => {}}
        onClose={() => setStandaloneOpen(false)}
      />
    ) : null;

  if (category === 'image' && !isStoredPlaceholder) {
    return (
      <>
        <div>
          <button
            type="button"
            onClick={triggerOpen}
            aria-label={`Preview image ${fileName}`}
            className="group/img relative block min-w-[160px] overflow-hidden rounded-xl border border-black/10 bg-black/5 focus-visible:outline-2 focus-visible:outline-teal-500"
          >
            {!mediaLoaded && !mediaError && (
              <div className="flex h-40 w-60 items-center justify-center bg-slate-200/70 dark:bg-slate-800/80">
                <Loader2 className="h-5 w-5 animate-spin text-[#008069] dark:text-[#25d366]" />
              </div>
            )}
            {mediaError ? (
              <div className="flex h-36 w-56 flex-col items-center justify-center gap-1.5 bg-slate-100 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <ImageIcon className="h-5 w-5 opacity-70" />
                <span>Tap to view photo</span>
              </div>
            ) : (
              <img
                src={fileUrl}
                alt={fileName}
                referrerPolicy="no-referrer"
                onLoad={() => setMediaLoaded(true)}
                onError={() => {
                  setMediaLoaded(true);
                  setMediaError(true);
                }}
                className={`max-h-72 w-full max-w-xs min-w-[160px] object-cover transition-all duration-200 group-hover/img:brightness-95 ${
                  mediaLoaded ? 'opacity-100' : 'h-0 opacity-0'
                }`}
              />
            )}
            <span className="pointer-events-none absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover/img:opacity-100">
              <Maximize2 className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
        {renderStandaloneModal()}
      </>
    );
  }

  if (category === 'video' && !isStoredPlaceholder) {
    return (
      <>
        <div>
          <button
            type="button"
            onClick={triggerOpen}
            aria-label={`Play video ${fileName}`}
            className="group/vid relative block w-full max-w-xs min-w-[220px] overflow-hidden rounded-xl border border-black/15 bg-black text-left focus-visible:outline-2 focus-visible:outline-teal-500"
          >
            {!mediaLoaded && !mediaError && (
              <div className="flex h-44 w-full items-center justify-center bg-slate-900 text-white">
                <Loader2 className="h-5 w-5 animate-spin text-[#25d366]" />
              </div>
            )}
            {mediaError ? (
              <div className="flex h-44 w-full flex-col items-center justify-center gap-2 bg-slate-900 text-xs text-slate-200">
                <Film className="h-6 w-6 text-[#25d366]" />
                <span>Tap to open video player</span>
              </div>
            ) : (
              <video
                src={`${fileUrl}#t=0.1`}
                preload="metadata"
                muted
                playsInline
                onLoadedData={() => setMediaLoaded(true)}
                onCanPlay={() => setMediaLoaded(true)}
                onError={() => {
                  setMediaLoaded(true);
                  setMediaError(true);
                }}
                className={`max-h-64 w-full object-cover transition-all group-hover/vid:brightness-90 ${
                  mediaLoaded ? 'block' : 'hidden'
                }`}
              />
            )}

            {/* Centered WhatsApp Play Button Overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 transition-colors group-hover/vid:bg-black/35">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/65 text-white shadow-lg ring-1 ring-white/25 transition-transform group-hover/vid:scale-110">
                <Play className="ml-0.5 h-5 w-5 fill-white" />
              </span>
            </div>
          </button>
        </div>
        {renderStandaloneModal()}
      </>
    );
  }

  if (category === 'audio' && !isStoredPlaceholder) {
    return (
      <>
        <div className="space-y-2">
          <audio src={fileUrl} controls className="w-64 max-w-full" />
          <div className="flex items-center justify-between gap-3 text-xs opacity-80">
            <button
              type="button"
              onClick={triggerOpen}
              className="truncate text-left font-medium hover:underline"
            >
              {fileName}
            </button>
            <div className="flex shrink-0 items-center gap-2">
              <span className="tabular-nums">{formatBytes(fileSize)}</span>
              <button
                type="button"
                onClick={triggerOpen}
                aria-label={`Open audio ${fileName}`}
                className="hover:text-[#008069] dark:hover:text-[#25d366]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
        {renderStandaloneModal()}
      </>
    );
  }

  const extLabel = (fileName.split('.').pop() || category).toUpperCase().slice(0, 6);

  return (
    <>
      <div
        role={!isStoredPlaceholder ? 'button' : undefined}
        tabIndex={!isStoredPlaceholder ? 0 : undefined}
        onClick={!isStoredPlaceholder ? triggerOpen : undefined}
        onKeyDown={
          !isStoredPlaceholder
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  triggerOpen();
                }
              }
            : undefined
        }
        aria-label={!isStoredPlaceholder ? `Open ${fileName}` : undefined}
        className={`flex items-center gap-3 rounded-xl p-3 transition-colors ${
          !isStoredPlaceholder ? 'cursor-pointer hover:brightness-95' : ''
        } ${
          isOwn
            ? 'bg-black/5 text-[#111b21] dark:bg-black/25 dark:text-slate-100'
            : 'bg-slate-100 text-slate-900 dark:bg-slate-800/80 dark:text-slate-100'
        }`}
      >
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
            isOwn
              ? 'border border-emerald-700/15 bg-white text-[#008069] dark:border-white/10 dark:bg-[#004a3d] dark:text-[#53bdeb]'
              : 'border border-slate-200 bg-white text-[#008069] dark:border-slate-700 dark:bg-slate-900 dark:text-[#00a884]'
          }`}
        >
          {renderIcon()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{fileName}</p>
          <p
            className={`mt-0.5 flex items-center gap-1.5 text-xs tabular-nums ${
              isOwn
                ? 'text-slate-600 dark:text-emerald-100/75'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span>
              {extLabel} · {formatBytes(fileSize)}
            </span>
            {!isStoredPlaceholder && (
              <span className="inline-flex items-center gap-0.5 font-medium text-[#008069] dark:text-[#25d366]">
                · Preview <ExternalLink className="h-3 w-3" />
              </span>
            )}
          </p>
        </div>
        {downloadHref ? (
          <a
            href={downloadHref}
            download={fileName}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Download ${fileName}`}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
              isOwn
                ? 'border border-emerald-700/15 bg-white text-[#008069] hover:bg-emerald-50 dark:border-white/10 dark:bg-[#004a3d] dark:text-white dark:hover:bg-[#003b31]'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Download className="h-4 w-4" />
          </a>
        ) : (
          <span className="text-xs opacity-75">Stored</span>
        )}
      </div>
      {renderStandaloneModal()}
    </>
  );
}
