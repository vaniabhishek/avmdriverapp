import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../../config/env.js';
import { AppError } from '../types/api.js';

export interface StoredObject {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

export interface StorageProvider {
  upload(key: string, buffer: Buffer, mimeType: string): Promise<StoredObject>;
  download(key: string): Promise<{ buffer: Buffer; mimeType: string }>;
  remove(key: string): Promise<void>;
}

/**
 * Verifies image magic bytes so renamed scripts/executables are rejected regardless of Content-Type.
 */
export function detectAllowedImageMime(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function extensionForMime(mime: 'image/jpeg' | 'image/png' | 'image/webp'): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
  }
}

export class SupabaseStorageProvider implements StorageProvider {
  private readonly client: SupabaseClient;
  private readonly bucket: string;

  constructor(url: string, serviceRoleKey: string, bucket: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.bucket = bucket;
  }

  async upload(key: string, buffer: Buffer, mimeType: string): Promise<StoredObject> {
    const { error } = await this.client.storage.from(this.bucket).upload(key, buffer, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) {
      throw new AppError(502, 'STORAGE_UPLOAD_FAILED', `Storage upload failed: ${error.message}`);
    }
    return { storageKey: key, mimeType, sizeBytes: buffer.length };
  }

  async download(key: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const { data, error } = await this.client.storage.from(this.bucket).download(key);
    if (error || !data) {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Requested file not found in storage.');
    }
    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: data.type || 'application/octet-stream',
    };
  }

  async remove(key: string): Promise<void> {
    await this.client.storage.from(this.bucket).remove([key]);
  }
}

export class LocalDevStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private safePath(key: string): string {
    const normalized = key.replace(/^\/+/, '');
    const full = path.resolve(this.baseDir, normalized);
    if (!full.startsWith(this.baseDir)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Invalid storage key path.');
    }
    return full;
  }

  async upload(key: string, buffer: Buffer, mimeType: string): Promise<StoredObject> {
    const target = this.safePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buffer);
    return { storageKey: key, mimeType, sizeBytes: buffer.length };
  }

  async download(key: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const target = this.safePath(key);
    try {
      const buffer = await fs.readFile(target);
      const mimeType = detectAllowedImageMime(buffer) ?? 'application/octet-stream';
      return { buffer, mimeType };
    } catch {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Requested file not found in local storage.');
    }
  }

  async remove(key: string): Promise<void> {
    const target = this.safePath(key);
    await fs.rm(target, { force: true });
  }
}

export function createStorageProvider(): StorageProvider {
  if (env.STORAGE_PROVIDER === 'supabase') {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_PROVIDER=supabase.');
    }
    return new SupabaseStorageProvider(
      env.SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
      env.SUPABASE_STORAGE_BUCKET
    );
  }
  return new LocalDevStorageProvider(env.LOCAL_STORAGE_DIR);
}
