import type { BootstrapPayload, Holiday, OfflineFuelRecord } from '../types';
import { dataUrlToBlob } from './imageCompress';

const rawApiUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
export const API_BASE_URL = /^https?:\/\//i.test(rawApiUrl)
  ? rawApiUrl.replace(/\/+$/, '')
  : 'https://avmdriverapp.onrender.com/api/v1';

const ADMIN_TOKEN_KEY = 'anshul_admin_token';
const ADMIN_USER_KEY = 'anshul_admin_user';
const PIN_UNLOCK_KEY = 'anshul_pin_unlocked';
const BOOTSTRAP_CACHE_KEY = 'anshul_bootstrap_cache';
const OFFLINE_QUEUE_KEY = 'anshul_offline_queue';

export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminSession(token: string, username: string): void {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
  localStorage.setItem(ADMIN_USER_KEY, username);
}

export function clearAdminSession(): void {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_USER_KEY);
}

export function getAdminUsername(): string {
  return localStorage.getItem(ADMIN_USER_KEY) || 'admin';
}

export function isPinUnlocked(): boolean {
  return localStorage.getItem(PIN_UNLOCK_KEY) === 'true';
}

export function setPinUnlocked(v: boolean): void {
  if (v) localStorage.setItem(PIN_UNLOCK_KEY, 'true');
  else localStorage.removeItem(PIN_UNLOCK_KEY);
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.auth) {
    const token = getAdminToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const msg = json?.error?.message || json?.message || `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = json?.error?.code;
    throw err;
  }
  return json.data as T;
}

export async function apiDownloadBlob(path: string, filename: string): Promise<void> {
  const token = getAdminToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function loadBootstrap(): Promise<{ data: BootstrapPayload; offline: boolean }> {
  try {
    const data = await apiRequest<BootstrapPayload>('/app/bootstrap');
    localStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(data));
    return { data, offline: false };
  } catch (err) {
    const cached = localStorage.getItem(BOOTSTRAP_CACHE_KEY);
    if (cached) {
      return { data: JSON.parse(cached) as BootstrapPayload, offline: true };
    }
    throw err;
  }
}

export function blockingHolidayForVehicleOnDate(
  bootstrap: BootstrapPayload | null,
  vehicleId: string,
  dateIso: string
): Holiday | null {
  if (!bootstrap) return null;
  for (const h of bootstrap.holidays) {
    if (h.holiday_date === dateIso && h.vehicle_id === vehicleId) {
      if (h.day_type === 'WORKING_DAY') return null;
      return h.block_driver_entry ? h : null;
    }
  }
  for (const h of bootstrap.holidays) {
    if (h.holiday_date === dateIso && !h.vehicle_id && h.day_type === 'HOLIDAY' && h.block_driver_entry) {
      return h;
    }
  }
  if (bootstrap.todayHoliday?.holiday_date === dateIso && bootstrap.todayHoliday.block_driver_entry) {
    return bootstrap.todayHoliday;
  }
  return null;
}

export function getOfflineQueue(): OfflineFuelRecord[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineFuelRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineFuelRecord[]): void {
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
}

export async function uploadReceiptAndSubmit(
  record: OfflineFuelRecord,
  submissionSource: 'ONLINE' | 'OFFLINE_SYNC'
): Promise<{ transactionCode: string }> {
  const blob = dataUrlToBlob(record.receiptDataUrl);
  const form = new FormData();
  form.append('receipt', blob, 'receipt.jpg');

  const uploadRes = await apiRequest<{ receiptUploadId: string }>('/fuel-records/receipts', {
    method: 'POST',
    body: form,
  });

  const submitRes = await apiRequest<{ transactionCode: string }>('/fuel-records', {
    method: 'POST',
    body: JSON.stringify({
      clientTransactionId: record.clientTransactionId,
      vehicleId: record.vehicleId,
      driverId: record.driverId,
      capturedAt: record.capturedAtIso,
      odometerKm: record.odometerKm,
      fuelQuantityLitres: record.fuelQuantityLitres,
      fuelAmountInr: record.fuelAmountInr,
      receiptUploadId: uploadRes.receiptUploadId,
      ...(record.remarks ? { remarks: record.remarks } : {}),
      submissionSource,
    }),
  });

  return submitRes;
}

export async function syncAllOfflineEntries(): Promise<number> {
  const queue = getOfflineQueue();
  let synced = 0;
  const updated: OfflineFuelRecord[] = [];
  for (const item of queue) {
    if (item.syncStatus === 'SYNCED_SUCCESSFULLY') {
      updated.push(item);
      continue;
    }
    try {
      const res = await uploadReceiptAndSubmit(item, 'OFFLINE_SYNC');
      updated.push({
        ...item,
        syncStatus: 'SYNCED_SUCCESSFULLY',
        serverTransactionCode: res.transactionCode,
        lastError: undefined,
      });
      synced++;
    } catch (err) {
      updated.push({
        ...item,
        syncStatus: 'SYNC_FAILED',
        lastError: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }
  saveOfflineQueue(updated);
  return synced;
}

export function saveCachedPinDigest(pin: string): void {
  localStorage.setItem('anshul_cached_pin_digest', computePinDigest(pin));
}

export function computePinDigest(pin: string): string {
  const input = `AVM:${pin.trim()}:PIN`;
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < input.length; i++) {
    h = ((h ^ BigInt(input.charCodeAt(i))) * prime) & mask;
  }
  return h.toString(16);
}

export function matchesOfflinePinDigest(pin: string): boolean {
  const digest = computePinDigest(pin);
  const cached = localStorage.getItem('anshul_cached_pin_digest');
  if (cached) return digest === cached;
  return digest === '91eda4dd050926fe';
}
