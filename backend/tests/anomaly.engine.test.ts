import { describe, expect, it } from 'vitest';
import { evaluateFuelAnomalies } from '../src/modules/anomalies/anomaly.engine.js';
import { DEFAULT_ANOMALY_THRESHOLDS } from '../src/modules/settings/settings.routes.js';

const ALLOWED_NEUTRAL_LABELS = new Set([
  'Requires Review',
  'Unusual Entry',
  'Odometer Validation',
  'Duplicate Suspected',
  'Quantity Review',
]);

describe('anomaly engine', () => {
  it('returns no flags for a normal fuel entry', () => {
    const flags = evaluateFuelAnomalies({
      odometerKm: 45200,
      previousOdometerKm: 45000,
      fuelQuantityLitres: 35,
      fuelAmountInr: 3300,
      hasReceipt: true,
      hasRecentDuplicate: false,
      entriesTodayForVehicle: 0,
      thresholds: DEFAULT_ANOMALY_THRESHOLDS,
    });
    expect(flags).toHaveLength(0);
  });

  it('flags anomalies using strictly neutral labels', () => {
    const flags = evaluateFuelAnomalies({
      odometerKm: 44900,
      previousOdometerKm: 45000,
      fuelQuantityLitres: 150,
      fuelAmountInr: 18000,
      hasReceipt: false,
      hasRecentDuplicate: true,
      entriesTodayForVehicle: 3,
      thresholds: DEFAULT_ANOMALY_THRESHOLDS,
    });

    expect(flags.map((f) => f.ruleCode)).toEqual(
      expect.arrayContaining([
        'MISSING_RECEIPT',
        'LOWER_ODOMETER',
        'HIGH_QUANTITY',
        'HIGH_AMOUNT',
        'DUPLICATE_SUSPECTED',
        'HIGH_FREQUENCY',
      ])
    );

    // Identical consecutive odometer reading, tank capacity, and abnormal fuel price check
    const identicalFlags = evaluateFuelAnomalies({
      odometerKm: 45000,
      previousOdometerKm: 45000,
      fuelQuantityLitres: 70,
      fuelAmountInr: 14000, // 200 INR/L (> max 125 INR/L)
      vehicleTankCapacityLitres: 60,
      hasReceipt: true,
      hasRecentDuplicate: false,
      entriesTodayForVehicle: 0,
      thresholds: DEFAULT_ANOMALY_THRESHOLDS,
    });
    expect(identicalFlags.map((f) => f.ruleCode)).toEqual(
      expect.arrayContaining(['IDENTICAL_ODOMETER', 'HIGH_QUANTITY', 'ABNORMAL_FUEL_PRICE'])
    );

    for (const flag of flags) {
      expect(ALLOWED_NEUTRAL_LABELS.has(flag.displayLabel)).toBe(true);
    }
  });
});
