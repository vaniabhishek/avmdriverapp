import type { DbClient } from '../../db/pool.js';

export interface FuelRowMetricsInput {
  currentOdometerKm: number;
  currentDateIso: string; // YYYY-MM-DD
  currentLitres: number;
  previousOdometerKm: number | null;
  previousDateIso: string | null; // YYYY-MM-DD
}

export interface FuelRowMetrics {
  previousOdometerKm: number | null;
  distanceTravelledKm: number | null;
  gapDays: number | null;
  mileageKmPerLitre: number | null;
}

/**
 * Computes deterministic full-tank-to-full-tank metrics for a single fuel entry.
 * Formulae:
 *   Gap (Days) = Current Date - Previous Date (0 on same day; null on first entry)
 *   KM = Current Odometer - Previous Odometer (null on first entry or lower reading)
 *   Mileage (km/L) = KM / Current Litres (null if KM is null or <= 0)
 */
export function computeFuelMetrics(input: FuelRowMetricsInput): FuelRowMetrics {
  let gapDays: number | null = null;
  if (input.previousDateIso) {
    const curMs = Date.parse(`${input.currentDateIso.slice(0, 10)}T00:00:00Z`);
    const prevMs = Date.parse(`${input.previousDateIso.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(curMs) && !Number.isNaN(prevMs)) {
      gapDays = Math.round((curMs - prevMs) / (24 * 60 * 60 * 1000));
    }
  }

  if (input.previousOdometerKm === null) {
    return {
      previousOdometerKm: null,
      distanceTravelledKm: null,
      gapDays,
      mileageKmPerLitre: null,
    };
  }

  const km = input.currentOdometerKm - input.previousOdometerKm;
  if (km < 0) {
    return {
      previousOdometerKm: input.previousOdometerKm,
      distanceTravelledKm: null,
      gapDays,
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
 * Computes the 5 Bus-wise summary cards using weighted totals:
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
 * Deterministically recalculates previous_odometer_km, distance_travelled_km,
 * fuel_filling_gap_days, and mileage_km_per_litre across all non-cancelled entries
 * for a vehicle whenever a historical entry is inserted, edited, or cancelled.
 */
export async function recalculateVehicleChain(db: DbClient, vehicleId: string): Promise<void> {
  const rowsRes = await db.query<{
    id: string;
    fuel_date_ist: string;
    odometer_km: number;
    fuel_quantity_litres: string;
  }>(
    `SELECT id, fuel_date_ist::text, odometer_km, fuel_quantity_litres::text
     FROM fuel_records
     WHERE vehicle_id = $1 AND record_status <> 'CANCELLED'
     ORDER BY fuel_date_ist ASC, fuel_time_ist ASC, captured_at ASC, created_at ASC`,
    [vehicleId]
  );

  let prevOdo: number | null = null;
  let prevDate: string | null = null;

  for (const row of rowsRes.rows) {
    const metrics = computeFuelMetrics({
      currentOdometerKm: row.odometer_km,
      currentDateIso: row.fuel_date_ist,
      currentLitres: Number(row.fuel_quantity_litres),
      previousOdometerKm: prevOdo,
      previousDateIso: prevDate,
    });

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

    prevOdo = row.odometer_km;
    prevDate = row.fuel_date_ist;
  }
}
