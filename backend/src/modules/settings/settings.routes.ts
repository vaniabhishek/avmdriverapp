import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../../db/pool.js';
import { createRequireAdminAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { AppError } from '../../shared/types/api.js';
import { writeAuditLog } from '../audit-logs/audit.service.js';
import { recalculateAllVehiclesChains } from '../fuel-records/fuelCalculation.service.js';

export interface AnomalyThresholds {
  maxLitresPerEntry: number;
  maxAmountInrPerEntry: number;
  maxOdometerJumpKm: number;
  duplicateWindowMinutes: number;
  maxEntriesPerDayPerVehicle: number;
  minCostPerKmInr: number;
  maxCostPerKmInr: number;
  minMileageKmPerLitre: number;
  maxMileageKmPerLitre: number;
  minFuelPricePerLitreInr: number;
  maxFuelPricePerLitreInr: number;
}

export interface AppUpdateConfig {
  minVersionCode: number;
  latestVersionCode: number;
  latestVersionName: string;
  apkDownloadUrl: string | null;
  forceUpdateMessage: string | null;
}

export interface AppSettingsSnapshot {
  allowDriverOverrideOnFuelEntry: boolean;
  allowManualFuelDateEdit: boolean;
  allowDriverViewVehicleHistory: boolean;
  strictBlockLowerOdometer: boolean;
  weeklyHolidayWeekdays: number[];
  anomalyThresholds: AnomalyThresholds;
  appUpdate: AppUpdateConfig;
}

export const DEFAULT_APP_UPDATE_CONFIG: AppUpdateConfig = {
  minVersionCode: 1,
  latestVersionCode: 2,
  latestVersionName: '1.0.1',
  apkDownloadUrl: null,
  forceUpdateMessage: null,
};

export const DEFAULT_ANOMALY_THRESHOLDS: AnomalyThresholds = {
  maxLitresPerEntry: 120,
  maxAmountInrPerEntry: 15000,
  maxOdometerJumpKm: 1200,
  duplicateWindowMinutes: 60,
  maxEntriesPerDayPerVehicle: 3,
  minCostPerKmInr: 5,
  maxCostPerKmInr: 60,
  minMileageKmPerLitre: 2.0,
  maxMileageKmPerLitre: 25.0,
  minFuelPricePerLitreInr: 65.0,
  maxFuelPricePerLitreInr: 125.0,
};

export async function loadAppSettings(db: DbClient): Promise<AppSettingsSnapshot> {
  const result = await db.query<{ setting_key: string; setting_value: unknown }>(
    'SELECT setting_key, setting_value FROM application_settings'
  );
  const map = new Map(result.rows.map((r) => [r.setting_key, r.setting_value]));
  const rawThresholds = (map.get('anomaly_thresholds') ?? {}) as Partial<AnomalyThresholds>;

  const rawWeekly = map.get('weekly_holiday_weekdays');
  const weeklyHolidayWeekdays = Array.isArray(rawWeekly)
    ? rawWeekly.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    : [0];

  const rawUpdate = (map.get('app_update_config') ?? {}) as Partial<AppUpdateConfig>;

  return {
    allowDriverOverrideOnFuelEntry: Boolean(map.get('allow_driver_override_on_fuel_entry') ?? true),
    allowManualFuelDateEdit: Boolean(map.get('allow_manual_fuel_date_edit') ?? false),
    allowDriverViewVehicleHistory: Boolean(map.get('allow_driver_view_vehicle_history') ?? true),
    strictBlockLowerOdometer: Boolean(map.get('strict_block_lower_odometer') ?? true),
    weeklyHolidayWeekdays,
    anomalyThresholds: { ...DEFAULT_ANOMALY_THRESHOLDS, ...rawThresholds },
    appUpdate: { ...DEFAULT_APP_UPDATE_CONFIG, ...rawUpdate },
  };
}

const patchSettingsSchema = z.object({
  allow_driver_override_on_fuel_entry: z.boolean().optional(),
  allow_manual_fuel_date_edit: z.boolean().optional(),
  allow_driver_view_vehicle_history: z.boolean().optional(),
  strict_block_lower_odometer: z.boolean().optional(),
  weekly_holiday_weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  anomaly_thresholds: z
    .object({
      maxLitresPerEntry: z.number().positive(),
      maxAmountInrPerEntry: z.number().positive(),
      maxOdometerJumpKm: z.number().positive(),
      duplicateWindowMinutes: z.number().int().positive(),
      maxEntriesPerDayPerVehicle: z.number().int().positive(),
      minCostPerKmInr: z.number().nonnegative(),
      maxCostPerKmInr: z.number().positive(),
      minMileageKmPerLitre: z.number().positive(),
      maxMileageKmPerLitre: z.number().positive(),
      minFuelPricePerLitreInr: z.number().positive(),
      maxFuelPricePerLitreInr: z.number().positive(),
    })
    .partial()
    .optional(),
  app_update_config: z
    .object({
      minVersionCode: z.number().int().positive(),
      latestVersionCode: z.number().int().positive(),
      latestVersionName: z.string().trim().min(1).max(32),
      apkDownloadUrl: z.string().url().nullable(),
      forceUpdateMessage: z.string().trim().max(300).nullable(),
    })
    .partial()
    .optional(),
});

export function createSettingsRouter(db: DbClient): Router {
  const router = Router();
  const requireAdmin = createRequireAdminAuth(db);

  router.get('/', requireAdmin, async (_req, res, next) => {
    try {
      const result = await db.query<{
        setting_key: string;
        setting_value: unknown;
        description: string | null;
        updated_at: string;
      }>("SELECT setting_key, setting_value, description, updated_at FROM application_settings WHERE setting_key <> 'app_access_pin_hash' ORDER BY setting_key");

      res.json({ success: true, data: result.rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', requireAdmin, validateBody(patchSettingsSchema), async (req: AuthenticatedRequest, res, next) => {
    try {
      const updates = req.body as z.infer<typeof patchSettingsSchema>;
      const entries = Object.entries(updates).filter(([, v]) => v !== undefined);
      if (entries.length === 0) {
        throw new AppError(400, 'EMPTY_UPDATE', 'Provide at least one setting to update.');
      }

      const previousMap: Record<string, unknown> = {};
      const newMap: Record<string, unknown> = {};

      for (const [key, value] of entries) {
        const existing = await db.query<{ setting_value: unknown }>(
          'SELECT setting_value FROM application_settings WHERE setting_key = $1',
          [key]
        );
        const prevVal = existing.rows[0]?.setting_value ?? null;
        previousMap[key] = prevVal;

        const mergedValue =
          key === 'anomaly_thresholds' && typeof prevVal === 'object' && prevVal !== null
            ? { ...(prevVal as Record<string, unknown>), ...(value as Record<string, unknown>) }
            : value;
        newMap[key] = mergedValue;

        await db.query(
          `INSERT INTO application_settings (setting_key, setting_value, updated_by, updated_at)
           VALUES ($1, $2::jsonb, $3, NOW())
           ON CONFLICT (setting_key)
           DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
          [key, JSON.stringify(mergedValue), req.admin!.sub]
        );
      }

      await writeAuditLog(db, {
        actorType: 'ADMIN',
        actorId: req.admin!.sub,
        actorLabel: req.admin!.username,
        action: 'SETTINGS_UPDATED',
        entityType: 'setting',
        entityId: Object.keys(newMap).join(','),
        previousValues: previousMap,
        newValues: newMap,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      });

      const snapshot = await loadAppSettings(db);
      if (updates.weekly_holiday_weekdays !== undefined) {
        await recalculateAllVehiclesChains(db);
      }
      res.json({ success: true, message: 'Settings updated.', data: snapshot });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
