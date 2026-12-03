import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  CloudUpload,
  History,
  Image as ImageIcon,
  Lock,
  RefreshCw,
} from 'lucide-react';
import type { BootstrapPayload, Driver, Lang, OfflineFuelRecord, Vehicle } from '../types';
import {
  blockingHolidayForVehicleOnDate,
  getOfflineQueue,
  saveOfflineQueue,
  uploadReceiptAndSubmit,
} from '../utils/api';
import { compressReceiptImage } from '../utils/imageCompress';
import {
  formatDisplayDate,
  formatDisplayTime,
  formatInr,
  formatIstDateInput,
  formatIstTimeInput,
  formatNum,
  getIstNow,
  isForceVehicle,
  istDateAndTimeToUtcIso,
} from '../utils/ist';
import { t } from '../utils/strings';

interface Props {
  lang: Lang;
  vehicle: Vehicle;
  bootstrap: BootstrapPayload | null;
  onBack: () => void;
  onSubmitted: () => void;
}

export function FuelEntryForm({ lang, vehicle, bootstrap, onBack, onSubmitted }: Props) {
  const istNow = useMemo(() => getIstNow(), []);
  const todayIso = formatIstDateInput(istNow);

  const [dateIso, setDateIso] = useState(todayIso);
  const [timeHhMm, setTimeHhMm] = useState(formatIstTimeInput(istNow));
  const [odometer, setOdometer] = useState('');
  const [litres, setLitres] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<OfflineFuelRecord | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const isForce = isForceVehicle(vehicle);
  const isToday = dateIso === todayIso;
  const activeHoliday = blockingHolidayForVehicleOnDate(bootstrap, vehicle.id, dateIso);

  const fixedDriver: Driver | null = useMemo(() => {
    if (!vehicle.assigned_driver_id) return null;
    const found = bootstrap?.drivers.find((d) => d.id === vehicle.assigned_driver_id);
    if (found) return found;
    return {
      id: vehicle.assigned_driver_id,
      driver_code: '',
      full_name: vehicle.assigned_driver_name ?? 'Assigned Driver',
    };
  }, [vehicle, bootstrap]);

  const prevOdo = vehicle.latest_odometer_km;
  const parsedOdo = odometer.trim() ? Number(odometer.trim()) : null;
  const parsedLitres = litres.trim() ? Number(litres.trim()) : null;
  const distanceKm =
    parsedOdo !== null && Number.isFinite(parsedOdo) && prevOdo !== null && parsedOdo >= prevOdo
      ? Number((parsedOdo - prevOdo).toFixed(2))
      : null;
  const estMileage =
    distanceKm !== null && distanceKm > 0 && parsedLitres !== null && parsedLitres > 0
      ? distanceKm / parsedLitres
      : null;

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    setError(null);
    try {
      const { dataUrl } = await compressReceiptImage(file);
      setReceiptDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process receipt photo.');
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (activeHoliday) {
      setError(
        `${t(lang, 'holiday_blocked_today')}: ${
          lang === 'hi' && activeHoliday.title_hi ? activeHoliday.title_hi : activeHoliday.title
        }`
      );
      return;
    }
    if (!fixedDriver) {
      setError(t(lang, 'no_driver_assigned'));
      return;
    }

    const rawOdo = odometer.trim();
    if (!rawOdo && !isForce) {
      setError(t(lang, 'enter_odometer'));
      return;
    }
    const odoVal = rawOdo ? Number(rawOdo) : null;
    if (odoVal !== null && (!Number.isFinite(odoVal) || odoVal < 0)) {
      setError(t(lang, 'invalid_odometer'));
      return;
    }
    if (
      odoVal !== null &&
      isToday &&
      prevOdo !== null &&
      odoVal < prevOdo &&
      bootstrap?.driverRules.strictBlockLowerOdometer !== false
    ) {
      setError(`${t(lang, 'odometer_lower_err')} (${formatNum(prevOdo)} km)`);
      return;
    }

    const qty = Number(litres);
    const amt = Number(amount);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError(`${t(lang, 'fuel_quantity')}: ${t(lang, 'must_be_gt_zero')}`);
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(`${t(lang, 'fuel_amount')}: ${t(lang, 'must_be_gt_zero')}`);
      return;
    }
    if (!receiptDataUrl) {
      setError(t(lang, 'receipt_mandatory_err'));
      return;
    }

    const clientTxId = crypto.randomUUID();
    const record: OfflineFuelRecord = {
      clientTransactionId: clientTxId,
      vehicleId: vehicle.id,
      vehicleName: vehicle.vehicle_name,
      driverId: fixedDriver.id,
      driverName: fixedDriver.full_name,
      capturedAtIso: istDateAndTimeToUtcIso(dateIso, timeHhMm),
      fuelDateDisplay: formatDisplayDate(dateIso),
      fuelTimeDisplay: formatDisplayTime(timeHhMm),
      odometerKm: odoVal,
      fuelQuantityLitres: qty,
      fuelAmountInr: amt,
      receiptDataUrl,
      remarks: remarks.trim() || null,
      syncStatus: 'PENDING_SYNC',
      createdAtIso: new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      const res = await uploadReceiptAndSubmit(record, 'ONLINE');
      const synced: OfflineFuelRecord = {
        ...record,
        syncStatus: 'SYNCED_SUCCESSFULLY',
        serverTransactionCode: res.transactionCode,
      };
      setConfirmed(synced);
      onSubmitted();
    } catch (err: any) {
      // 4xx validation error from server should be shown immediately
      if (err?.status && err.status >= 400 && err.status < 500) {
        setError(err.message || 'Validation error');
      } else {
        // Network error -> save to offline queue
        const q = getOfflineQueue();
        q.unshift({ ...record, lastError: err?.message || 'Offline' });
        saveOfflineQueue(q);
        setConfirmed(record);
        onSubmitted();
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmed) {
    const isSynced = confirmed.syncStatus === 'SYNCED_SUCCESSFULLY';
    return (
      <div className="page">
        <div className="card" style={{ textAlign: 'center', padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
            {isSynced ? (
              <CheckCircle2 size={54} color="var(--green)" />
            ) : (
              <CloudUpload size={54} color="var(--amber)" />
            )}
          </div>
          <h2 style={{ margin: '0 0 6px', fontSize: 20 }}>
            {isSynced ? t(lang, 'entry_successful') : t(lang, 'saved_locally_pending')}
          </h2>
          <span className={`badge ${isSynced ? 'badge-green' : 'badge-amber'}`}>
            {confirmed.syncStatus}
          </span>

          <div style={{ marginTop: 18, textAlign: 'left', fontSize: 14, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted)' }}>{t(lang, 'transaction_id')}</span>
              <strong>{confirmed.serverTransactionCode ?? `LOCAL-${confirmed.clientTransactionId.slice(0, 8)}`}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted)' }}>{t(lang, 'vehicle')}</span>
              <strong>{confirmed.vehicleName}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted)' }}>{t(lang, 'date')}</span>
              <strong>{confirmed.fuelDateDisplay} • {confirmed.fuelTimeDisplay}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted)' }}>{t(lang, 'current_reading')}</span>
              <strong>
                {confirmed.odometerKm !== null ? `${formatNum(confirmed.odometerKm)} km` : t(lang, 'not_entered')}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted)' }}>{t(lang, 'fuel_quantity')}</span>
              <strong>{confirmed.fuelQuantityLitres.toFixed(2)} L</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted)' }}>{t(lang, 'fuel_amount')}</span>
              <strong>{formatInr(confirmed.fuelAmountInr)}</strong>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10, marginTop: 20 }}>
            <button className="btn btn-primary" onClick={onBack}>
              {t(lang, 'return_dashboard')}
            </button>
            <button
              className="btn btn-outline"
              onClick={() => {
                setConfirmed(null);
                setOdometer('');
                setLitres('');
                setAmount('');
                setRemarks('');
                setReceiptDataUrl(null);
              }}
            >
              {t(lang, 'add_another_entry')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onBack}>
        <ArrowLeft size={16} />
        {t(lang, 'vehicle_dashboard')}
      </button>

      {activeHoliday && (
        <div className="banner-error" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>{t(lang, 'holiday_blocked_today')}</strong>
            <div>
              {lang === 'hi' && activeHoliday.title_hi ? activeHoliday.title_hi : activeHoliday.title} —{' '}
              {t(lang, 'holiday_entry_disabled_msg')}
            </div>
          </div>
        </div>
      )}

      <div className="card card-blue">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Lock size={17} color="var(--yellow)" />
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {t(lang, 'vehicle')}: {vehicle.vehicle_name}
            </div>
            <div style={{ fontSize: 12, opacity: 0.8 }}>
              {vehicle.vehicle_category}
              {vehicle.vehicle_number ? ` • ${vehicle.vehicle_number}` : ''}
            </div>
          </div>
        </div>
        <hr style={{ borderColor: 'rgba(255,255,255,0.2)', margin: '10px 0' }} />
        <div style={{ fontSize: 13, fontWeight: 600 }}>
          {t(lang, 'assigned_driver')}: {fixedDriver?.full_name ?? t(lang, 'no_driver_assigned')}
        </div>
      </div>

      <form className="card" onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
        <div className="grid-2">
          <div>
            <label className="field-label">{t(lang, 'date')} (IST)</label>
            <input
              className="input"
              type="date"
              max={todayIso}
              min="2024-01-01"
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value || todayIso)}
            />
          </div>
          <div>
            <label className="field-label">{t(lang, 'time')} (IST)</label>
            <input
              className="input"
              type="time"
              value={timeHhMm}
              onChange={(e) => setTimeHhMm(e.target.value || '12:00')}
            />
          </div>
        </div>

        {!isToday && (
          <div className="banner-warn" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <History size={15} />
            <span>
              {t(lang, 'backdate_entry')}: {formatDisplayDate(dateIso)}
            </span>
          </div>
        )}

        {prevOdo !== null && (
          <div>
            <label className="field-label">{t(lang, 'previous_reading')}</label>
            <input className="input" value={`${formatNum(prevOdo)} km`} readOnly style={{ background: '#f8fafc' }} />
          </div>
        )}

        <div>
          <label className="field-label">
            {t(lang, 'current_reading')} (km) {isForce ? `(${t(lang, 'optional')})` : '*'}
          </label>
          <input
            className="input"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder={isForce ? t(lang, 'optional') : '0.00'}
            value={odometer}
            onChange={(e) => setOdometer(e.target.value)}
          />
        </div>

        <div className="grid-2">
          <div>
            <label className="field-label">{t(lang, 'fuel_quantity')} *</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={litres}
              onChange={(e) => setLitres(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">{t(lang, 'fuel_amount')} *</label>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              placeholder="₹ 0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </div>

        {distanceKm !== null && (
          <div
            style={{
              background: 'rgba(15, 61, 115, 0.08)',
              borderRadius: 10,
              padding: '10px 12px',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            <span style={{ color: 'var(--blue)' }}>
              {t(lang, 'kilometres')}: {formatNum(distanceKm)} km
            </span>
            <span style={{ color: 'var(--green)' }}>
              {t(lang, 'mileage')}: {estMileage !== null ? `${estMileage.toFixed(2)} km/L` : 'N/A'}
            </span>
          </div>
        )}

        <div>
          <label className="field-label">{t(lang, 'receipt_photo')}</label>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />

          {!receiptDataUrl ? (
            <div className="grid-2">
              <button
                type="button"
                className="btn btn-outline"
                disabled={compressing || submitting}
                onClick={() => cameraInputRef.current?.click()}
              >
                <Camera size={17} />
                {t(lang, 'capture_camera')}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={compressing || submitting}
                onClick={() => galleryInputRef.current?.click()}
              >
                <ImageIcon size={17} />
                {t(lang, 'upload_gallery')}
              </button>
            </div>
          ) : (
            <div>
              <img
                src={receiptDataUrl}
                alt="Receipt preview"
                style={{
                  width: '100%',
                  maxHeight: 220,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                }}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => cameraInputRef.current?.click()}
                >
                  <RefreshCw size={14} /> {t(lang, 'capture_camera')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => galleryInputRef.current?.click()}
                >
                  <ImageIcon size={14} /> {t(lang, 'upload_gallery')}
                </button>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="field-label">{t(lang, 'remarks_optional')}</label>
          <textarea
            className="textarea"
            rows={2}
            maxLength={300}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </div>

        {error && <div className="banner-error">{error}</div>}

        <button className="btn btn-primary" type="submit" disabled={submitting || compressing || !!activeHoliday}>
          {activeHoliday
            ? t(lang, 'holiday_blocked_today')
            : submitting
              ? t(lang, 'submitting')
              : t(lang, 'submit_entry')}
        </button>
      </form>
    </div>
  );
}
