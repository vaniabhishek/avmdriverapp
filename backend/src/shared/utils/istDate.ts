const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export interface IstParts {
  isoDate: string; // YYYY-MM-DD for Postgres DATE
  displayDate: string; // DD-MM-YYYY for UI
  sqlTime: string; // HH:MM:SS for Postgres TIME
  displayTime: string; // hh:mm AM/PM for UI
  compactDate: string; // YYYYMMDD for transaction_code
}

/**
 * Converts a UTC Date into Indian Standard Time (UTC+05:30) parts deterministically.
 */
export function toIstParts(date: Date): IstParts {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const hours24 = ist.getUTCHours();
  const minutes = String(ist.getUTCMinutes()).padStart(2, '0');
  const seconds = String(ist.getUTCSeconds()).padStart(2, '0');

  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  return {
    isoDate: `${year}-${month}-${day}`,
    displayDate: `${day}-${month}-${year}`,
    sqlTime: `${String(hours24).padStart(2, '0')}:${minutes}:${seconds}`,
    displayTime: `${String(hours12).padStart(2, '0')}:${minutes} ${period}`,
    compactDate: `${year}${month}${day}`,
  };
}

export function formatIsoDateToDisplay(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}-${m}-${y}`;
}

export function formatSqlTimeToDisplay(sqlTime: string): string {
  const [hStr, mStr] = sqlTime.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h) || !mStr) return sqlTime;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}
