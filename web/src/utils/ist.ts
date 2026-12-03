export function getIstNow(): Date {
  const utc = Date.now();
  return new Date(utc + 5.5 * 60 * 60 * 1000);
}

export function formatIstDateInput(istDate: Date): string {
  const y = istDate.getUTCFullYear();
  const m = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIstTimeInput(istDate: Date): string {
  const h = String(istDate.getUTCHours()).padStart(2, '0');
  const min = String(istDate.getUTCMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

export function formatDisplayDate(isoDate: string): string {
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}-${m}-${y}` : isoDate;
}

export function formatDisplayTime(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function istDateAndTimeToUtcIso(dateIso: string, timeHhMm: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const [hh, mm] = timeHhMm.split(':').map(Number);
  const utcMs = Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0) - 5.5 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

export function formatInr(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatNum(value: number | string | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || value === '') return 'N/A';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'N/A';
  return Number.isInteger(n) ? String(n) : n.toFixed(decimals).replace(/\.?0+$/, '');
}

export function isForceVehicle(v: { vehicle_category?: string; vehicle_name?: string }): boolean {
  const cat = (v.vehicle_category ?? '').toLowerCase();
  const name = (v.vehicle_name ?? '').toLowerCase();
  return cat.includes('force') || name.includes('force');
}
