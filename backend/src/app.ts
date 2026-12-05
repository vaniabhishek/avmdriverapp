import crypto from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import type { DbClient } from './db/pool.js';
import type { AuthenticatedRequest } from './middleware/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { apiRateLimiter } from './middleware/rateLimit.middleware.js';
import { createAnomaliesRouter } from './modules/anomalies/anomalies.routes.js';
import { createAuditLogsRouter } from './modules/audit-logs/auditLogs.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createDriversRouter } from './modules/drivers/drivers.routes.js';
import { createFuelRecordsRouter } from './modules/fuel-records/fuelRecords.routes.js';
import { createHolidaysRouter } from './modules/holidays/holidays.routes.js';
import { createLegalRouter } from './modules/legal/legal.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createReportsRouter } from './modules/reports/reports.routes.js';
import { createSettingsRouter, loadAppSettings } from './modules/settings/settings.routes.js';
import { createVehiclesRouter } from './modules/vehicles/vehicles.routes.js';
import type { StorageProvider } from './shared/storage/storageProvider.js';
import { toIstParts } from './shared/utils/istDate.js';

export interface AppDependencies {
  db: DbClient;
  storage: StorageProvider;
  runInTx?: <T>(fn: (txDb: DbClient) => Promise<T>) => Promise<T>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
      credentials: false,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use((req: AuthenticatedRequest, res, next) => {
    const id = crypto.randomUUID();
    req.requestId = id;
    res.setHeader('X-Request-Id', id);
    next();
  });
  app.use('/api/v1', apiRateLimiter);

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      await deps.db.query('SELECT 1');
      res.json({
        success: true,
        data: {
          status: 'ok',
          service: 'anshul-drive-backend',
          istNow: toIstParts(new Date()),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/app/bootstrap', async (_req, res, next) => {
    try {
      const serverIstNow = toIstParts(new Date());
      const [vehiclesRes, driversRes, settings, holidaysRes] = await Promise.all([
        deps.db.query(
          `SELECT
             v.id, v.vehicle_code, v.vehicle_name, v.vehicle_number, v.vehicle_category,
             v.fuel_type, v.tank_capacity_litres::float8 AS tank_capacity_litres,
             v.photo_storage_key IS NOT NULL AS has_photo,
             v.assigned_driver_id, d.full_name AS assigned_driver_name,
             v.display_order,
             (
               SELECT fr.odometer_km::float8
               FROM fuel_records fr
               WHERE fr.vehicle_id = v.id AND fr.record_status <> 'CANCELLED'
               ORDER BY fr.captured_at DESC, fr.created_at DESC
               LIMIT 1
             ) AS latest_odometer_km
           FROM vehicles v
           LEFT JOIN drivers d ON d.id = v.assigned_driver_id
           WHERE v.status = 'ACTIVE'
           ORDER BY v.display_order ASC, v.vehicle_name ASC`
        ),
        deps.db.query(
          `SELECT id, driver_code, full_name
           FROM drivers
           WHERE status = 'ACTIVE'
           ORDER BY full_name ASC`
        ),
        loadAppSettings(deps.db),
        deps.db.query<{
          id: string;
          holiday_date: string;
          day_type: string;
          holiday_category: string;
          vehicle_id: string | null;
          vehicle_name: string | null;
          block_driver_entry: boolean;
          title: string;
          title_hi: string | null;
          reason: string | null;
        }>(
          `SELECT h.id, h.holiday_date::text AS holiday_date, h.day_type, h.holiday_category,
                  h.vehicle_id, v.vehicle_name, h.block_driver_entry, h.title, h.title_hi, h.reason
           FROM holidays h
           LEFT JOIN vehicles v ON v.id = h.vehicle_id
           WHERE h.is_active = TRUE
             AND h.holiday_date >= ($1::date - INTERVAL '7 days')
           ORDER BY h.holiday_date ASC`,
          [serverIstNow.isoDate]
        ),
      ]);

      const holidays = holidaysRes.rows.map((h) => ({
        ...h,
        holidayDateDisplay: h.holiday_date.split('-').reverse().join('-'),
        isToday: h.holiday_date === serverIstNow.isoDate,
      }));
      const todayHoliday =
        holidays.find(
          (h) =>
            h.isToday &&
            h.day_type === 'HOLIDAY' &&
            h.block_driver_entry &&
            h.vehicle_id === null
        ) ?? null;

      res.json({
        success: true,
        data: {
          vehicles: vehiclesRes.rows,
          drivers: driversRes.rows,
          holidays,
          todayHoliday,
          driverRules: {
            allowDriverOverrideOnFuelEntry: settings.allowDriverOverrideOnFuelEntry,
            allowManualFuelDateEdit: settings.allowManualFuelDateEdit,
            allowDriverViewVehicleHistory: settings.allowDriverViewVehicleHistory,
            strictBlockLowerOdometer: settings.strictBlockLowerOdometer,
            weeklyHolidayWeekdays: settings.weeklyHolidayWeekdays,
          },
          appUpdate: settings.appUpdate,
          serverTimeIst: serverIstNow,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1/auth', createAuthRouter(deps.db));
  app.use('/api/v1/vehicles', createVehiclesRouter(deps.db, deps.storage));
  app.use('/api/v1/drivers', createDriversRouter(deps.db));
  app.use('/api/v1/fuel-records', createFuelRecordsRouter(deps.db, deps.storage, deps.runInTx));
  app.use('/api/v1/holidays', createHolidaysRouter(deps.db));
  app.use('/api/v1/notifications', createNotificationsRouter(deps.db));
  app.use('/api/v1/anomalies', createAnomaliesRouter(deps.db));
  app.use('/api/v1/reports', createReportsRouter(deps.db));
  app.use('/api/v1/audit-logs', createAuditLogsRouter(deps.db));
  app.use('/api/v1/settings', createSettingsRouter(deps.db));
  app.use('/', createLegalRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
