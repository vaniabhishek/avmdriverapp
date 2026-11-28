import type { AnomalyThresholds } from '../settings/settings.routes.js';

export type NeutralDisplayLabel =
  | 'Requires Review'
  | 'Unusual Entry'
  | 'Odometer Validation'
  | 'Duplicate Suspected'
  | 'Quantity Review';

export interface AnomalyCandidate {
  ruleCode:
    | 'LOWER_ODOMETER'
    | 'IDENTICAL_ODOMETER'
    | 'ODOMETER_JUMP'
    | 'DUPLICATE_SUSPECTED'
    | 'HIGH_QUANTITY'
    | 'HIGH_AMOUNT'
    | 'HIGH_FREQUENCY'
    | 'UNUSUAL_COST_PER_KM'
    | 'ABNORMAL_MILEAGE'
    | 'ABNORMAL_FUEL_PRICE'
    | 'MISSING_RECEIPT';
  displayLabel: NeutralDisplayLabel;
  description: string;
}

export interface AnomalyEvalInput {
  odometerKm: number;
  previousOdometerKm: number | null;
  fuelQuantityLitres: number;
  fuelAmountInr: number;
  vehicleTankCapacityLitres?: number | null;
  hasReceipt: boolean;
  hasRecentDuplicate: boolean;
  entriesTodayForVehicle: number;
  thresholds: AnomalyThresholds;
}

/**
 * Evaluates full-tank fuel entry values against configurable school and vehicle-specific thresholds
 * using strictly neutral labels.
 */
export function evaluateFuelAnomalies(input: AnomalyEvalInput): AnomalyCandidate[] {
  const flags: AnomalyCandidate[] = [];
  const { thresholds } = input;

  if (!input.hasReceipt) {
    flags.push({
      ruleCode: 'MISSING_RECEIPT',
      displayLabel: 'Requires Review',
      description: 'Fuel receipt image was not attached to this transaction.',
    });
  }

  if (input.previousOdometerKm !== null) {
    const delta = input.odometerKm - input.previousOdometerKm;
    if (delta < 0) {
      flags.push({
        ruleCode: 'LOWER_ODOMETER',
        displayLabel: 'Odometer Validation',
        description: `Entered odometer (${input.odometerKm} km) is lower than previous reading (${input.previousOdometerKm} km).`,
      });
    } else if (delta === 0) {
      flags.push({
        ruleCode: 'IDENTICAL_ODOMETER',
        displayLabel: 'Odometer Validation',
        description: `Entered odometer (${input.odometerKm} km) is identical to the previous reading.`,
      });
    } else if (delta > thresholds.maxOdometerJumpKm) {
      flags.push({
        ruleCode: 'ODOMETER_JUMP',
        displayLabel: 'Odometer Validation',
        description: `Odometer distance of ${delta} km exceeds configured review threshold of ${thresholds.maxOdometerJumpKm} km.`,
      });
    } else if (delta > 0) {
      const costPerKm = input.fuelAmountInr / delta;
      if (costPerKm < thresholds.minCostPerKmInr || costPerKm > thresholds.maxCostPerKmInr) {
        flags.push({
          ruleCode: 'UNUSUAL_COST_PER_KM',
          displayLabel: 'Unusual Entry',
          description: `Calculated cost per km (₹${costPerKm.toFixed(2)}/km) is outside the expected ₹${thresholds.minCostPerKmInr}–₹${thresholds.maxCostPerKmInr}/km range.`,
        });
      }

      const mileage = delta / input.fuelQuantityLitres;
      if (mileage < thresholds.minMileageKmPerLitre || mileage > thresholds.maxMileageKmPerLitre) {
        flags.push({
          ruleCode: 'ABNORMAL_MILEAGE',
          displayLabel: 'Unusual Entry',
          description: `Calculated mileage (${mileage.toFixed(2)} km/L) is outside the expected ${thresholds.minMileageKmPerLitre}–${thresholds.maxMileageKmPerLitre} km/L range.`,
        });
      }
    }
  }

  const quantityLimit =
    input.vehicleTankCapacityLitres && input.vehicleTankCapacityLitres > 0
      ? input.vehicleTankCapacityLitres
      : thresholds.maxLitresPerEntry;

  if (input.fuelQuantityLitres > quantityLimit) {
    flags.push({
      ruleCode: 'HIGH_QUANTITY',
      displayLabel: 'Quantity Review',
      description: `Fuel quantity (${input.fuelQuantityLitres} L) exceeds configured limit of ${quantityLimit} L.`,
    });
  }

  if (input.fuelAmountInr > thresholds.maxAmountInrPerEntry) {
    flags.push({
      ruleCode: 'HIGH_AMOUNT',
      displayLabel: 'Unusual Entry',
      description: `Fuel amount (₹${input.fuelAmountInr.toFixed(2)}) exceeds configured threshold of ₹${thresholds.maxAmountInrPerEntry}.`,
    });
  }

  if (input.fuelQuantityLitres > 0) {
    const effectivePrice = input.fuelAmountInr / input.fuelQuantityLitres;
    if (
      effectivePrice < thresholds.minFuelPricePerLitreInr ||
      effectivePrice > thresholds.maxFuelPricePerLitreInr
    ) {
      flags.push({
        ruleCode: 'ABNORMAL_FUEL_PRICE',
        displayLabel: 'Unusual Entry',
        description: `Effective fuel rate (₹${effectivePrice.toFixed(2)}/L) is outside the expected ₹${thresholds.minFuelPricePerLitreInr}–₹${thresholds.maxFuelPricePerLitreInr}/L range.`,
      });
    }
  }

  if (input.hasRecentDuplicate) {
    flags.push({
      ruleCode: 'DUPLICATE_SUSPECTED',
      displayLabel: 'Duplicate Suspected',
      description: `Similar transaction detected for this vehicle within ${thresholds.duplicateWindowMinutes} minutes.`,
    });
  }

  if (input.entriesTodayForVehicle >= thresholds.maxEntriesPerDayPerVehicle) {
    flags.push({
      ruleCode: 'HIGH_FREQUENCY',
      displayLabel: 'Requires Review',
      description: `Vehicle reached ${input.entriesTodayForVehicle + 1} fuel entries on this date (review threshold: ${thresholds.maxEntriesPerDayPerVehicle}).`,
    });
  }

  return flags;
}
