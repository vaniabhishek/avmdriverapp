import type { DbClient } from '../../db/pool.js';
import { formatIsoDateToDisplay } from '../../shared/utils/istDate.js';

export interface HolidayRuleEntry {
  holidayDate: string; // YYYY-MM-DD (Asia/Kolkata calendar date)
  dayType: 'HOLIDAY' | 'WORKING_DAY';
  title: string;
  titleHi?: string | null;
  category?: string;
  vehicleId?: string | null;
}

export interface WorkingDayCalendarConfig {
  /** Weekday numbers (0 = Sunday .. 6 = Saturday). Defaults to [0] (Sunday). */
  weeklyOffWeekdays: number[];
  entries: HolidayRuleEntry[];
}

export interface ExcludedDateDetail {
  dateIso: string;
  dateDisplay: string;
  reason: string;
  type: 'SUNDAY' | 'HOLIDAY' | 'BOTH';
}

export interface WorkingDayGapBreakdown {
  previousDateIso: string;
  previousDateDisplay: string;
  currentDateIso: string;
  currentDateDisplay: string;
  totalCalendarDays: number;
  sundaysCount: number;
  otherHolidaysCount: number;
  overlapCount: number;
  uniqueNonWorkingDays: number;
  workingDayGap: number;
  excludedDates: ExcludedDateDetail[];
}

export interface FuelRowMetricsInput {
  currentOdometerKm: number;
  currentDateIso: string; // YYYY-MM-DD
  currentLitres: number;
  previousOdometerKm: number | null;
  previousDateIso: string | null; // YYYY-MM-DD
  vehicleId?: string | null;
  calendar?: WorkingDayCalendarConfig;
}

export interface FuelRowMetrics {
  previousOdometerKm: number | null;
  distanceTravelledKm: number | null;
  gapDays: number | null;
  gapBreakdown: WorkingDayGapBreakdown | null;
  mileageKmPerLitre: number | null;
}

const DEFAULT_CALENDAR_CONFIG: WorkingDayCalendarConfig = {
  weeklyOffWeekdays: [0],
  entries: [],
};

function parseUtcMidnightMs(isoDate: string): number | null {
  const clean = isoDate.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  return Number.isNaN(utc) ? null : utc;
}

function formatUtcMidnightIso(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Centralised working-day fuel filling gap calculator using Asia/Kolkata calendar dates.
 * Rules:
 * - Excludes previousDateIso, includes currentDateIso only if currentDateIso is a working day.
 * - Counts Sundays (weeklyOffWeekdays) as recurring non-working days by default unless overridden
 *   by a WORKING_DAY entry (globally or for the specific vehicle).
 * - Excludes school-wide and vehicle-specific HOLIDAY entries in the calendar.
 * - Vehicle-specific WORKING_DAY entries override global holidays/weekly-offs for that vehicle only.
 * - Deduplicates overlapping holidays / Sunday collisions so no date is subtracted twice.
 * - Never returns a negative gap; returns 0 on same-day entries and null when no previous entry exists.
 */
export function computeWorkingDayGapBreakdown(
  previousDateIso: string | null,
  currentDateIso: string,
  vehicleId?: string | null,
  calendar: WorkingDayCalendarConfig = DEFAULT_CALENDAR_CONFIG
): WorkingDayGapBreakdown | null {
  if (!previousDateIso) return null;

  const prevClean = previousDateIso.slice(0, 10);
  const curClean = currentDateIso.slice(0, 10);
  const prevMs = parseUtcMidnightMs(prevClean);
  const curMs = parseUtcMidnightMs(curClean);
  if (prevMs === null || curMs === null) return null;

  if (curMs <= prevMs) {
    return {
      previousDateIso: prevClean,
      previousDateDisplay: formatIsoDateToDisplay(prevClean),
      currentDateIso: curClean,
      currentDateDisplay: formatIsoDateToDisplay(curClean),
      totalCalendarDays: 0,
      sundaysCount: 0,
      otherHolidaysCount: 0,
      overlapCount: 0,
      uniqueNonWorkingDays: 0,
      workingDayGap: 0,
      excludedDates: [],
    };
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const totalCalendarDays = Math.round((curMs - prevMs) / DAY_MS);
  const weeklySet = new Set<number>(calendar.weeklyOffWeekdays ?? [0]);

  // Index holiday entries by date string for O(1) lookup and duplicate prevention
  const globalByDate = new Map<string, HolidayRuleEntry[]>();
  const vehicleByDate = new Map<string, HolidayRuleEntry[]>();
  for (const entry of calendar.entries) {
    const iso = entry.holidayDate.slice(0, 10);
    if (entry.vehicleId && vehicleId && entry.vehicleId === vehicleId) {
      const arr = vehicleByDate.get(iso) ?? [];
      arr.push(entry);
      vehicleByDate.set(iso, arr);
    } else if (!entry.vehicleId) {
      const arr = globalByDate.get(iso) ?? [];
      arr.push(entry);
      globalByDate.set(iso, arr);
    }
  }

  let sundaysCount = 0;
  let otherHolidaysCount = 0;
  let overlapCount = 0;
  const uniqueExcludedDates = new Set<string>();
  const excludedDates: ExcludedDateDetail[] = [];

  for (let ms = prevMs + DAY_MS; ms <= curMs; ms += DAY_MS) {
    const dateIso = formatUtcMidnightIso(ms);
    if (uniqueExcludedDates.has(dateIso)) continue;

    const weekday = new Date(ms).getUTCDay(); // 0 = Sunday .. 6 = Saturday
    const isRecurringWeeklyOff = weeklySet.has(weekday);
    const vehicleEntries = vehicleByDate.get(dateIso) ?? [];
    const globalEntries = globalByDate.get(dateIso) ?? [];

    const hasVehicleWorkingOverride = vehicleEntries.some((e) => e.dayType === 'WORKING_DAY');
    const vehicleHolidays = vehicleEntries.filter((e) => e.dayType === 'HOLIDAY');
    const hasGlobalWorkingOverride = globalEntries.some((e) => e.dayType === 'WORKING_DAY');
    const globalHolidays = globalEntries.filter((e) => e.dayType === 'HOLIDAY');

    // Priority:
    // 1. Vehicle-specific WORKING_DAY exception -> working day for this vehicle only
    if (hasVehicleWorkingOverride) {
      continue;
    }

    // 2. Vehicle-specific HOLIDAY -> non-working day for this vehicle
    if (vehicleHolidays.length > 0) {
      uniqueExcludedDates.add(dateIso);
      if (isRecurringWeeklyOff) {
        sundaysCount += 1;
        overlapCount += 1;
        excludedDates.push({
          dateIso,
          dateDisplay: formatIsoDateToDisplay(dateIso),
          reason: `Sunday + ${vehicleHolidays[0]!.title}`,
          type: 'BOTH',
        });
      } else {
        otherHolidaysCount += 1;
        excludedDates.push({
          dateIso,
          dateDisplay: formatIsoDateToDisplay(dateIso),
          reason: vehicleHolidays[0]!.title,
          type: 'HOLIDAY',
        });
      }
      continue;
    }

    // 3. School-wide WORKING_DAY override (e.g. Sunday marked as working day)
    if (hasGlobalWorkingOverride && globalHolidays.length === 0) {
      continue;
    }

    // 4. Recurring Sunday (or weekly off) and/or school-wide HOLIDAY
    const hasGlobalHoliday = globalHolidays.length > 0;
    if (isRecurringWeeklyOff && hasGlobalHoliday) {
      uniqueExcludedDates.add(dateIso);
      sundaysCount += 1;
      overlapCount += 1;
      excludedDates.push({
        dateIso,
        dateDisplay: formatIsoDateToDisplay(dateIso),
        reason: `${weekday === 0 ? 'Sunday' : 'Weekly Off'} + ${globalHolidays[0]!.title}`,
        type: 'BOTH',
      });
    } else if (isRecurringWeeklyOff && !hasGlobalWorkingOverride) {
      uniqueExcludedDates.add(dateIso);
      sundaysCount += 1;
      excludedDates.push({
        dateIso,
        dateDisplay: formatIsoDateToDisplay(dateIso),
        reason: weekday === 0 ? 'Sunday' : 'Weekly Off',
        type: 'SUNDAY',
      });
    } else if (hasGlobalHoliday) {
      uniqueExcludedDates.add(dateIso);
      otherHolidaysCount += 1;
      const titles = [...new Set(globalHolidays.map((h) => h.title))].join(', ');
      excludedDates.push({
        dateIso,
        dateDisplay: formatIsoDateToDisplay(dateIso),
        reason: titles,
        type: 'HOLIDAY',
      });
    }
  }

  const uniqueNonWorkingDays = uniqueExcludedDates.size;
  const workingDayGap = Math.max(0, totalCalendarDays - uniqueNonWorkingDays);

  return {
    previousDateIso: prevClean,
    previousDateDisplay: formatIsoDateToDisplay(prevClean),
    currentDateIso: curClean,
    currentDateDisplay: formatIsoDateToDisplay(curClean),
    totalCalendarDays,
    sundaysCount,
    otherHolidaysCount,
    overlapCount,
    uniqueNonWorkingDays,
    workingDayGap,
    excludedDates,
  };
}

/**
 * Computes deterministic full-tank-to-full-tank metrics for a single fuel entry
 * using the centralised working-day gap logic.
 * Mileage, KM, Litres, and Amount calculations remain strictly untouched.
 */
export function computeFuelMetrics(input: FuelRowMetricsInput): FuelRowMetrics {
  const gapBreakdown = computeWorkingDayGapBreakdown(
    input.previousDateIso,
    input.currentDateIso,
    input.vehicleId,
    input.calendar ?? DEFAULT_CALENDAR_CONFIG
  );
  const gapDays = gapBreakdown ? gapBreakdown.workingDayGap : null;

  if (input.previousOdometerKm === null) {
    return {
      previousOdometerKm: null,
      distanceTravelledKm: null,
      gapDays,
      gapBreakdown,
      mileageKmPerLitre: null,
    };
  }

  const km = Number((input.currentOdometerKm - input.previousOdometerKm).toFixed(2));
  if (km < 0) {
    return {
      previousOdometerKm: input.previousOdometerKm,
      distanceTravelledKm: null,
      gapDays,
      gapBreakdown,
      mileageKmPerLitre: null,
    };
  }

  const mileage =
    km > 0 && input.currentLitres > 0
      ? Number((km / input.currentLitres).toFixed(2))
      : null;

  return {
    previousOdometerKm: input.previousOdometerKm,
    distanceTravelledKm: km,
    gapDays,
    gapBreakdown,
    mileageKmPerLitre: mileage,
  };
}

export interface BusReportRowForSummary {
  gapDays: number | null;
  kilometres: number | null;
  fuelLitres: number;
  amountInr: number;
  isMileageEligible: boolean;
}

export interface BusReportSummary {
  averageGapDays: number | null;
  totalKilometres: number;
  overallMileageKmPerLitre: number | null;
  totalFuelLitres: number;
  totalFuelAmountInr: number;
}

/**
 * Computes the 5 Bus-wise summary cards using weighted totals and working-day average gap:
 *   Overall Mileage = Total Eligible KM / Total Corresponding Fuel Litres
 * Never uses simple average of individual row mileages.
 */
export function computeBusReportSummary(rows: BusReportRowForSummary[]): BusReportSummary {
  let gapSum = 0;
  let gapCount = 0;
  let totalKm = 0;
  let eligibleKm = 0;
  let eligibleLitres = 0;
  let totalLitres = 0;
  let totalAmount = 0;

  for (const row of rows) {
    totalLitres += row.fuelLitres;
    totalAmount += row.amountInr;

    if (row.gapDays !== null && row.gapDays >= 0) {
      gapSum += row.gapDays;
      gapCount += 1;
    }

    if (row.kilometres !== null && row.kilometres >= 0) {
      totalKm += row.kilometres;
    }

    if (row.isMileageEligible && row.kilometres !== null && row.kilometres > 0 && row.fuelLitres > 0) {
      eligibleKm += row.kilometres;
      eligibleLitres += row.fuelLitres;
    }
  }

  return {
    averageGapDays: gapCount > 0 ? Number((gapSum / gapCount).toFixed(1)) : null,
    totalKilometres: totalKm,
    overallMileageKmPerLitre:
      eligibleKm > 0 && eligibleLitres > 0
        ? Number((eligibleKm / eligibleLitres).toFixed(2))
        : null,
    totalFuelLitres: Number(totalLitres.toFixed(2)),
    totalFuelAmountInr: Number(totalAmount.toFixed(2)),
  };
}

/**
 * Loads the school's single source of truth holiday calendar & recurring weekly-off
 * configuration from PostgreSQL.
 */
export async function loadWorkingDayCalendarConfig(db: DbClient): Promise<WorkingDayCalendarConfig> {
  const [holidaysRes, settingsRes] = await Promise.all([
    db.query<{
      holiday_date: string;
      day_type: string;
      title: string;
      title_hi: string | null;
      holiday_category: string;
      vehicle_id: string | null;
    }>(
      `SELECT holiday_date::text AS holiday_date,
              COALESCE(day_type, 'HOLIDAY') AS day_type,
              title,
              title_hi,
              COALESCE(holiday_category, 'SPECIAL') AS holiday_category,
              vehicle_id
       FROM holidays
       WHERE is_active = TRUE
       ORDER BY holiday_date ASC`
    ),
    db.query<{ setting_value: unknown }>(
      `SELECT setting_value
       FROM application_settings
       WHERE setting_key = 'weekly_holiday_weekdays'
       LIMIT 1`
    ),
  ]);

  const rawWeekly = settingsRes.rows[0]?.setting_value;
  const weeklyOffWeekdays = Array.isArray(rawWeekly)
    ? rawWeekly.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    : [0];

  return {
    weeklyOffWeekdays: weeklyOffWeekdays.length > 0 || Array.isArray(rawWeekly) ? weeklyOffWeekdays : [0],
    entries: holidaysRes.rows.map((r) => ({
      holidayDate: r.holiday_date.slice(0, 10),
      dayType: r.day_type === 'WORKING_DAY' ? 'WORKING_DAY' : 'HOLIDAY',
      title: r.title,
      titleHi: r.title_hi,
      category: r.holiday_category,
      vehicleId: r.vehicle_id,
    })),
  };
}

/**
 * Deterministically recalculates previous_odometer_km, distance_travelled_km,
 * fuel_filling_gap_days (working-day gap), and mileage_km_per_litre across all
 * non-cancelled entries for a single vehicle.
 */
export async function recalculateVehicleChain(
  db: DbClient,
  vehicleId: string,
  calendarConfig?: WorkingDayCalendarConfig
): Promise<void> {
  const calendar = calendarConfig ?? (await loadWorkingDayCalendarConfig(db));

  const rowsRes = await db.query<{
    id: string;
    fuel_date_ist: string;
    odometer_km: string | number;
    fuel_quantity_litres: string;
    previous_odometer_km: string | number | null;
    distance_travelled_km: string | number | null;
    fuel_filling_gap_days: number | null;
    mileage_km_per_litre: string | number | null;
  }>(
    `SELECT id, fuel_date_ist::text, odometer_km::text, fuel_quantity_litres::text,
            previous_odometer_km::text, distance_travelled_km::text,
            fuel_filling_gap_days, mileage_km_per_litre::text
     FROM fuel_records
     WHERE vehicle_id = $1 AND record_status <> 'CANCELLED'
     ORDER BY fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC`,
    [vehicleId]
  );

  let prevOdo: number | null = null;
  let prevDate: string | null = null;

  for (const row of rowsRes.rows) {
    const currentOdo = Number(row.odometer_km);
    const metrics = computeFuelMetrics({
      currentOdometerKm: currentOdo,
      currentDateIso: row.fuel_date_ist,
      currentLitres: Number(row.fuel_quantity_litres),
      previousOdometerKm: prevOdo,
      previousDateIso: prevDate,
      vehicleId,
      calendar,
    });

    const curPrevOdo = row.previous_odometer_km !== null ? Number(row.previous_odometer_km) : null;
    const curDist = row.distance_travelled_km !== null ? Number(row.distance_travelled_km) : null;
    const curMileage = row.mileage_km_per_litre !== null ? Number(row.mileage_km_per_litre) : null;

    const changed =
      curPrevOdo !== metrics.previousOdometerKm ||
      curDist !== metrics.distanceTravelledKm ||
      row.fuel_filling_gap_days !== metrics.gapDays ||
      curMileage !== metrics.mileageKmPerLitre;

    if (changed) {
      await db.query(
        `UPDATE fuel_records
         SET previous_odometer_km = $1,
             distance_travelled_km = $2,
             fuel_filling_gap_days = $3,
             mileage_km_per_litre = $4,
             updated_at = NOW()
         WHERE id = $5`,
        [
          metrics.previousOdometerKm,
          metrics.distanceTravelledKm,
          metrics.gapDays,
          metrics.mileageKmPerLitre,
          row.id,
        ]
      );
    }

    prevOdo = currentOdo;
    prevDate = row.fuel_date_ist;
  }
}

/**
 * Synchronises stored working-day gaps across all vehicles whenever the
 * holiday calendar or weekly-off configuration changes.
 */
export async function recalculateAllVehiclesChains(db: DbClient): Promise<void> {
  const calendar = await loadWorkingDayCalendarConfig(db);
  const vehiclesRes = await db.query<{ id: string }>(
    `SELECT DISTINCT vehicle_id AS id
     FROM fuel_records
     WHERE record_status <> 'CANCELLED'`
  );

  for (const v of vehiclesRes.rows) {
    await recalculateVehicleChain(db, v.id, calendar);
  }
}
