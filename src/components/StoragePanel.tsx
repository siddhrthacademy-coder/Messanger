import React, { useEffect, useState } from 'react';
import {
  Archive,
  Download,
  FileCode2,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Music,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import type { StoredFileRecord } from '../types/chat';
import { DEMO_STORAGE_FILES } from '../data/demoSeed';
import {
  deleteStoredFile,
  fetchUserStorageFiles,
  uploadFileToStorage,
} from '../services/storageApi';
import { formatBytes } from '../utils/chatLogic';

interface StoragePanelProps {
  isDemoMode: boolean;
  onAttachFromStorage?: (file: StoredFileRecord) => void;
  hasActiveChat: boolean;
}

type FilterKey = 'all' | 'image' | 'video' | 'audio' | 'docs' | 'other';

export function StoragePanel({
  isDemoMode,
  onAttachFromStorage,
  hasActiveChat,
}: StoragePanelProps) {
  const [files, setFiles] = useState<StoredFileRecord[]>(
    isDemoMode ? DEMO_STORAGE_FILES : [],
  );
  const [totalBytes, setTotalBytes] = useState<number>(() =>
    isDemoMode ? DEMO_STORAGE_FILES.reduce((s, f) => s + f.size, 0) : 0,
  );
  const [quotaBytes, setQuotaBytes] = useState<number>(500 * 1024 * 1024);
  const [loading, setLoading] = useState(!isDemoMode);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [error, setError] = useState<string | null>(null);

  const loadFiles = async () => {
    if (isDemoMode) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchUserStorageFiles();
      setFiles(data.files);
      setTotalBytes(data.totalBytes);
      setQuotaBytes(data.quotaBytes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load storage.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoMode]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadFileToStorage(selected, isDemoMode);
      setFiles((prev) => [uploaded, ...prev]);
      setTotalBytes((prev) => prev + uploaded.size);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (file: StoredFileRecord) => {
    setError(null);
    try {
      if (!isDemoMode) {
        await deleteStoredFile(file.id);
      }
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      setTotalBytes((prev) => Math.max(0, prev - file.size));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const filteredFiles = files.filter((file) => {
    if (filter === 'all') return true;
    if (filter === 'docs') {
      return file.category === 'pdf' || file.category === 'document' || file.category === 'code';
    }
    if (filter === 'other') {
      return file.category === 'archive' || file.category === 'other';
    }
    return file.category === filter;
  });

  const usagePercent = Math.min(100, Math.round((totalBytes / quotaBytes) * 100));

  const renderCategoryIcon = (cat: string) => {
    switch (cat) {
      case 'image':
        return <ImageIcon className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
      case 'video':
        return <Film className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
      case 'audio':
        return <Music className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
      case 'code':
        return <FileCode2 className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
      case 'archive':
        return <Archive className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
      case 'pdf':
      case 'document':
        return <FileText className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
      default:
        return <Paperclip className="h-4 w-4 text-teal-700 dark:text-teal-400" />;
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 p-4 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              File Storage
            </h2>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? 'Uploading...' : 'Upload Any File'}</span>
            <input type="file" onChange={handleUpload} disabled={uploading} className="hidden" />
          </label>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <span>{formatBytes(totalBytes)} used</span>
            <span>{formatBytes(quotaBytes)} vault</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-teal-700 transition-all dark:bg-teal-500"
              style={{ width: `${Math.max(usagePercent, files.length > 0 ? 3 : 0)}%` }}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/70">
          {(
            [
              ['all', 'All'],
              ['image', 'Images'],
              ['video', 'Video'],
              ['audio', 'Audio'],
              ['docs', 'Docs'],
              ['other', 'Other'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="m-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading storage...</div>
        ) : filteredFiles.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No files stored yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Upload any file type (PDF, ZIP, video, audio, code, or image) to store and share in chats.
            </p>
          </div>
        ) : (
          filteredFiles.map((file) => (
            <div
              key={file.id}
              className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                {renderCategoryIcon(file.category)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {file.originalName}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {file.category.toUpperCase()} · {formatBytes(file.size)}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {hasActiveChat && onAttachFromStorage && (
                  <button
                    type="button"
                    onClick={() => onAttachFromStorage(file)}
                    aria-label={`Send ${file.originalName} to active chat`}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-teal-700 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-900 dark:text-teal-400"
                  >
                    Send
                  </button>
                )}
                {!file.url.startsWith('#') && (
                  <a
                    href={`${file.url}?download=1`}
                    download={file.originalName}
                    aria-label={`Download ${file.originalName}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(file)}
                  aria-label={`Delete ${file.originalName}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
