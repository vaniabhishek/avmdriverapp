import { cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { env } from '../../config/env.js';
import type { DbClient } from '../../db/pool.js';

let firebaseReady = false;
let firebaseChecked = false;

function ensureFirebaseInitialized(): boolean {
  if (firebaseChecked) return firebaseReady;
  firebaseChecked = true;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return false;
  }
  try {
    const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccount;
    if (getApps().length === 0) {
      initializeApp({
        credential: cert(parsed),
      });
    }
    firebaseReady = true;
  } catch (err) {
    console.warn('Firebase Admin initialization skipped (invalid FIREBASE_SERVICE_ACCOUNT_JSON):', err);
    firebaseReady = false;
  }
  return firebaseReady;
}

export interface FuelNotificationPayload {
  fuelRecordId: string;
  transactionCode: string;
  vehicleId: string;
  vehicleName: string;
  fuelDateDisplay: string;
  fuelTimeDisplay: string;
  fuelQuantityLitres: number;
  fuelAmountInr: number;
  odometerKm: number;
  distanceTravelledKm: number | null;
  mileageKmPerLitre: number | null;
  workingDayGapDays?: number | null;
  isFlagged: boolean;
  flagLabels: string[];
}

export function formatNotificationMessage(
  payload: FuelNotificationPayload,
  type: 'FUEL_ENTRY' | 'ANOMALY_ALERT',
  lang: 'en' | 'hi'
): { title: string; body: string } {
  const distText =
    payload.distanceTravelledKm !== null ? `${payload.distanceTravelledKm.toLocaleString('en-IN')} km` : 'N/A';
  const mileageText =
    payload.mileageKmPerLitre !== null ? `${payload.mileageKmPerLitre.toFixed(2)} km/L` : 'N/A';
  const gapEn =
    payload.workingDayGapDays !== undefined && payload.workingDayGapDays !== null
      ? ` | Working Gap: ${payload.workingDayGapDays} Days`
      : '';
  const gapHi =
    payload.workingDayGapDays !== undefined && payload.workingDayGapDays !== null
      ? ` | कार्य दिवस अंतराल: ${payload.workingDayGapDays} दिन`
      : '';
  const amtText = `₹${payload.fuelAmountInr.toLocaleString('en-IN')}`;
  const odoText = `${payload.odometerKm.toLocaleString('en-IN')} km`;

  if (lang === 'hi') {
    if (type === 'ANOMALY_ALERT') {
      return {
        title: `असामान्य ईंधन एंट्री – ${payload.vehicleName}`,
        body: `वाहन: ${payload.vehicleName} | दिनांक/समय: ${payload.fuelDateDisplay}, ${payload.fuelTimeDisplay} | मात्रा: ${payload.fuelQuantityLitres} L | राशि: ${amtText} | रीडिंग: ${odoText} | दूरी: ${distText} | माइलेज: ${mileageText}${gapHi}`,
      };
    }
    return {
      title: `नई ईंधन एंट्री – ${payload.vehicleName}`,
      body: `वाहन: ${payload.vehicleName} | दिनांक/समय: ${payload.fuelDateDisplay}, ${payload.fuelTimeDisplay} | मात्रा: ${payload.fuelQuantityLitres} L | राशि: ${amtText} | रीडिंग: ${odoText} | दूरी: ${distText} | माइलेज: ${mileageText}${gapHi}`,
    };
  }

  if (type === 'ANOMALY_ALERT') {
    return {
      title: `Abnormal Fuel Entry – ${payload.vehicleName}`,
      body: `Vehicle: ${payload.vehicleName} | ${payload.fuelDateDisplay}, ${payload.fuelTimeDisplay} | Fuel: ${payload.fuelQuantityLitres} L | Amount: ${amtText} | Reading: ${odoText} | Distance: ${distText} | Mileage: ${mileageText}${gapEn}`,
    };
  }

  return {
    title: `New Fuel Entry – ${payload.vehicleName}`,
    body: `Vehicle: ${payload.vehicleName} | ${payload.fuelDateDisplay}, ${payload.fuelTimeDisplay} | Fuel: ${payload.fuelQuantityLitres} L | Amount: ${amtText} | Reading: ${odoText} | Distance: ${distText} | Mileage: ${mileageText}${gapEn}`,
  };
}

/**
 * Persists deduplicated admin notifications and dispatches FCM push messages
 * after a new fuel transaction is committed. Never throws to block fuel submission.
 */
export async function dispatchFuelEntryNotifications(
  db: DbClient,
  payload: FuelNotificationPayload
): Promise<void> {
  try {
    const adminsRes = await db.query<{ id: string }>(
      'SELECT id FROM admin_users WHERE is_active = TRUE'
    );
    if (adminsRes.rows.length === 0) return;

    const types: Array<'FUEL_ENTRY' | 'ANOMALY_ALERT'> = payload.isFlagged
      ? ['FUEL_ENTRY', 'ANOMALY_ALERT']
      : ['FUEL_ENTRY'];

    for (const adminRow of adminsRes.rows) {
      for (const notifType of types) {
        await db.query(
          `INSERT INTO admin_notifications (
             admin_user_id, fuel_record_id, vehicle_id, notification_type, payload_json
           ) VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (admin_user_id, fuel_record_id, notification_type) DO NOTHING`,
          [adminRow.id, payload.fuelRecordId, payload.vehicleId, notifType, JSON.stringify(payload)]
        );
      }
    }

    if (!ensureFirebaseInitialized()) {
      return;
    }

    const tokensRes = await db.query<{
      id: string;
      fcm_token: string;
      preferred_language: 'en' | 'hi';
    }>(
      `SELECT id, fcm_token, preferred_language
       FROM admin_device_tokens
       WHERE is_active = TRUE`
    );

    if (tokensRes.rows.length === 0) return;

    const primaryType: 'FUEL_ENTRY' | 'ANOMALY_ALERT' = payload.isFlagged
      ? 'ANOMALY_ALERT'
      : 'FUEL_ENTRY';

    // Group active device tokens by language to send at most 2 multicast batches instead of N sequential calls
    const byLang = new Map<'en' | 'hi', Array<{ id: string; fcm_token: string }>>();
    for (const device of tokensRes.rows) {
      const lang: 'en' | 'hi' = device.preferred_language === 'hi' ? 'hi' : 'en';
      const list = byLang.get(lang) ?? [];
      list.push({ id: device.id, fcm_token: device.fcm_token });
      byLang.set(lang, list);
    }

    const invalidTokenIds: string[] = [];
    for (const [lang, devices] of byLang.entries()) {
      const msg = formatNotificationMessage(payload, primaryType, lang);
      const batchRes = await getMessaging().sendEachForMulticast({
        tokens: devices.map((d) => d.fcm_token),
        notification: {
          title: msg.title,
          body: msg.body,
        },
        data: {
          fuelRecordId: payload.fuelRecordId,
          vehicleId: payload.vehicleId,
          notificationType: primaryType,
        },
        android: {
          priority: 'high',
          notification: {
            channelId: payload.isFlagged ? 'anomaly_alerts_channel' : 'fuel_entries_channel',
            icon: 'ic_stat_notify',
            color: '#31358E',
          },
        },
      });
      batchRes.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const code = resp.error?.code ?? '';
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            invalidTokenIds.push(devices[idx]!.id);
          }
        }
      });
    }

    if (invalidTokenIds.length > 0) {
      await db.query(
        'UPDATE admin_device_tokens SET is_active = FALSE, updated_at = NOW() WHERE id = ANY($1::uuid[])',
        [invalidTokenIds]
      );
    }
  } catch (err) {
    console.error('Notification dispatch failed:', err);
  }
}
