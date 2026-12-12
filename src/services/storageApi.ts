import type { StoredFileRecord } from '../types/chat';
import { getActiveBearerToken } from './authSession';
import { uploadMediaWithProgress } from './mediaStorage';

export async function uploadFileToStorage(
  file: File,
  isDemoMode = false,
  onProgress?: (percent: number) => void,
): Promise<StoredFileRecord> {
  return uploadMediaWithProgress(file, {
    isDemoMode,
    onProgress,
    folder: 'chats',
  });
}

export async function fetchUserStorageFiles(): Promise<{
  files: StoredFileRecord[];
  totalBytes: number;
  fileCount: number;
  quotaBytes: number;
}> {
  const token = await getActiveBearerToken();
  const response = await fetch('/api/storage/files', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to load storage files.');
  }

  return (await response.json()) as {
    files: StoredFileRecord[];
    totalBytes: number;
    fileCount: number;
    quotaBytes: number;
  };
}

export async function deleteStoredFile(fileId: string): Promise<void> {
  const token = await getActiveBearerToken();
  const response = await fetch(`/api/storage/file/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete file.');
  }
}
