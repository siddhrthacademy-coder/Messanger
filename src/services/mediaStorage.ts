import { supabase } from '../lib/supabase';
import type { StoredFileRecord } from '../types/chat';
import { categorizeFile } from '../utils/chatLogic';
import { getActiveBearerToken } from './authSession';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

export interface UploadProgressOptions {
  folder?: 'avatars' | 'statuses' | 'chats' | 'ringtones';
  conversationId?: string;
  onProgress?: (percent: number) => void;
  isDemoMode?: boolean;
}

function uploadViaBackendXhr(
  file: File,
  token: string,
  onProgress?: (percent: number) => void,
): Promise<StoredFileRecord> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/storage/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText || '{}') as StoredFileRecord & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          resolve(body);
        } else {
          reject(new Error(body.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Invalid response from storage server.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

async function trySupabaseStorageUpload(
  file: File,
  folder: 'avatars' | 'statuses' | 'chats' | 'ringtones',
  conversationId: string | undefined,
  onProgress?: (percent: number) => void,
): Promise<StoredFileRecord | null> {
  if (!supabase) return null;
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return null;

  const fileId = crypto.randomUUID();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
  const bucket =
    folder === 'avatars'
      ? 'avatars'
      : folder === 'statuses'
        ? 'status-media'
        : 'chat-media';
  const objectPath =
    folder === 'chats'
      ? `${user.id}/${conversationId || 'shared'}/${fileId}_${safeName}`
      : `${user.id}/${fileId}_${safeName}`;

  try {
    onProgress?.(15);
    const { error } = await supabase.storage.from(bucket).upload(objectPath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
    if (error) return null;

    const { data: pub } = supabase.storage.from(bucket).getPublicUrl(objectPath);
    const publicUrl = pub?.publicUrl;
    if (!publicUrl) return null;

    if (folder === 'avatars') {
      try {
        const probe = await fetch(publicUrl, { method: 'HEAD' });
        if (!probe.ok) {
          const getProbe = await fetch(publicUrl, { method: 'GET' });
          if (!getProbe.ok) return null;
        }
      } catch {
        return null;
      }
    }

    onProgress?.(100);
    const category = categorizeFile(file.type || '', file.name);
    const createdAt = new Date().toISOString();

    await supabase.from('storage_files').insert({
      id: fileId,
      owner_uid: user.id,
      bucket,
      object_path: objectPath,
      original_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size: file.size,
      category,
      url: publicUrl,
      created_at: createdAt,
    });

    return {
      id: fileId,
      ownerUid: user.id,
      originalName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      category,
      url: publicUrl,
      createdAt,
    };
  } catch {
    return null;
  }
}

export async function uploadMediaWithProgress(
  file: File,
  options: UploadProgressOptions = {},
): Promise<StoredFileRecord> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 50 MB upload limit.');
  }

  if (options.isDemoMode) {
    options.onProgress?.(100);
    return {
      id: crypto.randomUUID(),
      ownerUid: 'demo_user_01',
      originalName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      category: categorizeFile(file.type || '', file.name),
      url: URL.createObjectURL(file),
      createdAt: new Date().toISOString(),
    };
  }

  // Try Supabase Storage when signed in via Supabase Auth, fallback seamlessly to /api/storage/upload
  const sbResult = await trySupabaseStorageUpload(
    file,
    options.folder || 'chats',
    options.conversationId,
    options.onProgress,
  );
  if (sbResult) return sbResult;

  const token = await getActiveBearerToken();
  return uploadViaBackendXhr(file, token, options.onProgress);
}
