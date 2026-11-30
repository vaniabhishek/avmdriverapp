import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { QueryResult, QueryResultRow } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { DbClient } from '../src/db/pool.js';
import { LocalDevStorageProvider } from '../src/shared/storage/storageProvider.js';
import { hashAccessKey } from '../src/shared/utils/crypto.js';

const VEHICLE_ID = '11111111-1111-4111-8111-111111111111';
const DRIVER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';

function createInMemoryMockDb(adminHash: string): DbClient {
  const attachments = new Map<string, { id: string; status: string; fuel_record_id: string | null }>();
  const fuelRecords: Array<Record<string, unknown>> = [];
  const sessions = new Map<string, { id: string; admin_user_id: string; revoked_at: string | null; expires_at: string }>();
  let seqCounter = 1;

  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      text: string,
      params: unknown[] = []
    ): Promise<QueryResult<T>> {
      const sql = text.replace(/\s+/g, ' ').trim();

      if (sql === 'SELECT 1') {
        return { rows: [{ '?column?': 1 }] as unknown as T[], rowCount: 1, command: 'SELECT', oid: 0, fields: [] };
      }

      if (sql.includes('FROM application_settings')) {
        return {
          rows: [
            { setting_key: 'allow_driver_override_on_fuel_entry', setting_value: true },
            { setting_key: 'allow_manual_fuel_date_edit', setting_value: false },
            { setting_key: 'allow_driver_view_vehicle_history', setting_value: true },
            { setting_key: 'strict_block_lower_odometer', setting_value: true },
          ] as unknown as T[],
          rowCount: 4,
          command: 'SELECT',
          oid: 0,
          fields: [],
        };
      }

      if (sql.includes('FROM admin_users WHERE username = $1')) {
        if (params[0] === 'admin') {
          return {
            rows: [
              {
                id: ADMIN_ID,
                username: 'admin',
                display_name: 'School Admin',
                access_key_hash: adminHash,
                role: 'SUPER_ADMIN',
                is_active: true,
                failed_login_attempts: 0,
                locked_until: null,
              },
            ] as unknown as T[],
            rowCount: 1,
            command: 'SELECT',
            oid: 0,
            fields: [],
          };
        }
        return { rows: [] as T[], rowCount: 0, command: 'SELECT', oid: 0, fields: [] };
      }

      if (sql.startsWith('INSERT INTO admin_sessions')) {
        const jti = String(params[1]);
        sessions.set(jti, {
          id: `sess-${jti}`,
          admin_user_id: String(params[0]),
          revoked_at: null,
          expires_at: String(params[4]),
        });
        return { rows: [] as T[], rowCount: 1, command: 'INSERT', oid: 0, fields: [] };
      }

      if (sql.includes('FROM admin_sessions s JOIN admin_users u')) {
        const jti = String(params[0]);
        const s = sessions.get(jti);
        if (s && !s.revoked_at && new Date(s.expires_at) > new Date()) {
          return {
            rows: [{ id: s.id, is_active: true }] as unknown as T[],
            rowCount: 1,
            command: 'SELECT',
            oid: 0,
            fields: [],
          };
        }
        return { rows: [] as T[], rowCount: 0, command: 'SELECT', oid: 0, fields: [] };
      }

      if (sql.includes('UPDATE admin_sessions SET revoked_at = NOW()')) {
        const jti = String(params[0]);
        const s = sessions.get(jti);
        if (s) s.revoked_at = new Date().toISOString();
        return {
          rows: (s ? [{ id: s.id }] : []) as unknown as T[],
          rowCount: s ? 1 : 0,
          command: 'UPDATE',
          oid: 0,
          fields: [],
        };
      }

      if (sql.startsWith('INSERT INTO fuel_record_attachments')) {
        const id = '44444444-4444-4444-8444-444444444444';
        attachments.set(id, { id, status: 'PENDING', fuel_record_id: null });
        return { rows: [{ id }] as unknown as T[], rowCount: 1, command: 'INSERT', oid: 0, fields: [] };
      }

      if (sql.includes('FROM fuel_records fr') && sql.includes('WHERE fr.client_transaction_id = $1')) {
        const found = fuelRecords.find((r) => r.client_transaction_id === params[0]);
        return {
          rows: (found ? [found] : []) as T[],
          rowCount: found ? 1 : 0,
          command: 'SELECT',
          oid: 0,
          fields: [],
        };
      }

      if (sql.includes('FROM vehicles WHERE id = $1')) {
        const rows =
          params[0] === VEHICLE_ID
            ? [
                {
                  id: VEHICLE_ID,
                  vehicle_name: 'Bus 01',
                  status: 'ACTIVE',
                  assigned_driver_id: DRIVER_ID,
                  tank_capacity_litres: null,
                },
              ]
            : [];
        return { rows: rows as unknown as T[], rowCount: rows.length, command: 'SELECT', oid: 0, fields: [] };
      }

      if (sql.includes('SELECT id, full_name, status FROM drivers WHERE id = $1')) {
        const rows = params[0] === DRIVER_ID ? [{ id: DRIVER_ID, full_name: 'Driver 01', status: 'ACTIVE' }] : [];
        return { rows: rows as unknown as T[], rowCount: rows.length, command: 'SELECT', oid: 0, fields: [] };
      }

      if (sql.includes('SELECT id, status FROM fuel_record_attachments WHERE id = $1')) {
        const att = attachments.get(String(params[0]));
        return {
          rows: (att ? [att] : []) as unknown as T[],
          rowCount: att ? 1 : 0,
          command: 'SELECT',
          oid: 0,
          fields: [],
        };
      }

      if (sql.includes('SELECT odometer_km, fuel_date_ist::text FROM fuel_records')) {
        return {
          rows: [{ odometer_km: 12000, fuel_date_ist: '2026-11-25' }] as unknown as T[],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        };
      }

      if (sql.includes('SELECT COUNT(*)::text AS count FROM fuel_records')) {
        return { rows: [{ count: '0' }] as unknown as T[], rowCount: 1, command: 'SELECT', oid: 0, fields: [] };
      }

      if (sql.includes("nextval('fuel_transaction_seq')")) {
        return {
          rows: [{ seq: String(seqCounter++) }] as unknown as T[],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        };
      }

      if (sql.startsWith('INSERT INTO fuel_records')) {
        const id = '55555555-5555-4555-8555-555555555555';
        fuelRecords.push({
          id,
          transaction_code: params[0],
          client_transaction_id: params[1],
          vehicle_name: 'Bus 01',
          driver_name: 'Driver 01',
          fuel_date_ist: params[4],
          fuel_time_ist: params[5],
          odometer_km: params[7],
          previous_odometer_km: params[8],
          distance_travelled_km: params[9],
          fuel_filling_gap_days: params[10],
          mileage_km_per_litre: params[11] !== null ? String(params[11]) : null,
          fuel_quantity_litres: String(params[12]),
          fuel_amount_inr: String(params[13]),
          record_status: params[16],
          is_flagged: params[17],
        });
        return { rows: [{ id }] as unknown as T[], rowCount: 1, command: 'INSERT', oid: 0, fields: [] };
      }

      if (sql.startsWith('UPDATE fuel_record_attachments')) {
        const att = attachments.get(String(params[1]));
        if (att) {
          att.fuel_record_id = String(params[0]);
          att.status = 'LINKED';
        }
        return { rows: [] as T[], rowCount: 1, command: 'UPDATE', oid: 0, fields: [] };
      }

      return { rows: [] as T[], rowCount: 0, command: 'SELECT', oid: 0, fields: [] };
    },
  };
}

describe('Anshul - Drive App API integration', () => {
  let tempDir: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anshul-drive-test-'));
    const adminHash = await hashAccessKey('SecretSchoolKey#2026');
    const mockDb = createInMemoryMockDb(adminHash);
    const storage = new LocalDevStorageProvider(tempDir);
    app = createApp({
      db: mockDb,
      storage,
      runInTx: (fn) => fn(mockDb),
    });
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('rejects unauthorized access to protected admin routes', async () => {
    const res = await request(app).get('/api/v1/reports/dashboard');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects non-image uploads disguised with image mimetype', async () => {
    const res = await request(app)
      .post('/api/v1/fuel-records/receipts')
      .attach('receipt', Buffer.from('not-a-real-jpeg-file'), {
        filename: 'fake.jpg',
        contentType: 'image/jpeg',
      });
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_IMAGE_FILE');
  });

  it('rejects unapproved fuelStationName field on fuel submission', async () => {
    const res = await request(app).post('/api/v1/fuel-records').send({
      clientTransactionId: '66666666-6666-4666-8666-666666666666',
      vehicleId: VEHICLE_ID,
      driverId: DRIVER_ID,
      odometerKm: 12150,
      fuelQuantityLitres: 30,
      fuelAmountInr: 2850,
      receiptUploadId: '44444444-4444-4444-8444-444444444444',
      fuelStationName: 'Forbidden Station',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('uploads receipt, rejects lower odometer, creates fuel record, and replays idempotently', async () => {
    // Minimal valid JPEG header + bytes
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x02]);
    const uploadRes = await request(app)
      .post('/api/v1/fuel-records/receipts')
      .attach('receipt', fakeJpeg, { filename: 'receipt.jpg', contentType: 'image/jpeg' });

    expect(uploadRes.status).toBe(201);
    const receiptUploadId = uploadRes.body.data.receiptUploadId as string;

    // Lower odometer than 12000 must fail in strict online mode
    const lowerOdoRes = await request(app).post('/api/v1/fuel-records').send({
      clientTransactionId: '77777777-7777-4777-8777-777777777777',
      vehicleId: VEHICLE_ID,
      driverId: DRIVER_ID,
      odometerKm: 11900,
      fuelQuantityLitres: 30,
      fuelAmountInr: 2850,
      receiptUploadId,
    });
    expect(lowerOdoRes.status).toBe(400);
    expect(lowerOdoRes.body.error.code).toBe('ODOMETER_LOWER_THAN_PREVIOUS');

    // Valid submission
    const clientTxId = '88888888-8888-4888-8888-888888888888';
    const createRes = await request(app).post('/api/v1/fuel-records').send({
      clientTransactionId: clientTxId,
      vehicleId: VEHICLE_ID,
      driverId: DRIVER_ID,
      odometerKm: 12180,
      fuelQuantityLitres: 30,
      fuelAmountInr: 2850,
      receiptUploadId,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.distanceTravelledKm).toBe(180);
    expect(createRes.body.data.idempotentReplay).toBe(false);

    // Idempotent duplicate replay
    const replayRes = await request(app).post('/api/v1/fuel-records').send({
      clientTransactionId: clientTxId,
      vehicleId: VEHICLE_ID,
      driverId: DRIVER_ID,
      odometerKm: 12180,
      fuelQuantityLitres: 30,
      fuelAmountInr: 2850,
      receiptUploadId,
    });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotentReplay).toBe(true);
  });

  it('authenticates Admin, validates session, and revokes session on logout', async () => {
    const badLogin = await request(app).post('/api/v1/auth/admin/login').send({
      username: 'admin',
      accessKey: 'WrongAccessKey',
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await request(app).post('/api/v1/auth/admin/login').send({
      username: 'admin',
      accessKey: 'SecretSchoolKey#2026',
    });
    expect(goodLogin.status).toBe(200);
    const token = goodLogin.body.data.token as string;

    const sessionRes = await request(app)
      .get('/api/v1/auth/admin/session')
      .set('Authorization', `Bearer ${token}`);
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.data.username).toBe('admin');

    const logoutRes = await request(app)
      .post('/api/v1/auth/admin/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const revokedSessionRes = await request(app)
      .get('/api/v1/auth/admin/session')
      .set('Authorization', `Bearer ${token}`);
    expect(revokedSessionRes.status).toBe(401);
  });

  it('serves public HTML Privacy Policy and Terms & Conditions pages for app stores', async () => {
    const homeRes = await request(app).get('/');
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers['content-type']).toContain('text/html');

    const privacyRes = await request(app).get('/privacy-policy');
    expect(privacyRes.status).toBe(200);
    expect(privacyRes.text).toContain('Privacy Policy');
    expect(privacyRes.text).toContain('Anshul Vidhya Mandir Higher Secondary School');
    expect(privacyRes.text).toContain('anshulbhabra@gmail.com');

    const termsRes = await request(app).get('/terms-and-conditions');
    expect(termsRes.status).toBe(200);
    expect(termsRes.text).toContain('Terms & Conditions');
    expect(termsRes.text).toContain('Anshul – Drive App');
  });

  it('verifies School App Access PIN (383060) and rejects wrong PINs', async () => {
    const wrongPin = await request(app).post('/api/v1/auth/verify-app-pin').send({ pin: '000000' });
    expect(wrongPin.status).toBe(401);
    expect(wrongPin.body.error.code).toBe('INVALID_APP_PIN');

    const validPin = await request(app).post('/api/v1/auth/verify-app-pin').send({ pin: '383060' });
    expect(validPin.status).toBe(200);
    expect(validPin.body.data.unlocked).toBe(true);
  });
});
