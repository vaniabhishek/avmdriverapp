import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Lang, Vehicle } from '../types';
import { apiRequest } from '../utils/api';
import { formatInr, formatNum } from '../utils/ist';
import { t } from '../utils/strings';

interface Props {
  lang: Lang;
  vehicle: Vehicle;
  onBack: () => void;
}

export function VehicleHistory({ lang, vehicle, onBack }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<any[]>(`/fuel-records/vehicle-history/${vehicle.id}`)
      .then((data) => {
        if (active) setRows(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load history');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [vehicle.id]);

  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button className="btn btn-outline btn-sm" onClick={onBack}>
          <ArrowLeft size={16} />
        </button>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{vehicle.vehicle_name}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t(lang, 'view_history')}</div>
        </div>
      </div>

      {loading && <div className="card">Loading...</div>}
      {error && <div className="banner-error">{error}</div>}
      {!loading && !error && rows.length === 0 && (
        <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
          {t(lang, 'no_history_yet')}
        </div>
      )}

      {rows.map((r) => (
        <div className="card" key={r.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{r.transaction_code}</strong>
            <span className={`badge ${r.is_flagged ? 'badge-amber' : 'badge-green'}`}>
              {r.record_status}
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            {r.fuelDateDisplay} • {r.fuelTimeDisplay}
          </div>
          <div style={{ marginTop: 8, fontSize: 14, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <span>
              <strong>{t(lang, 'current_reading')}:</strong> {formatNum(r.odometer_km)} km
            </span>
            <span>
              <strong>{t(lang, 'fuel_quantity')}:</strong> {formatNum(r.fuel_quantity_litres)} L
            </span>
            <span>
              <strong>{t(lang, 'fuel_amount')}:</strong> {formatInr(r.fuel_amount_inr)}
            </span>
          </div>
          {r.distance_travelled_km !== null && r.distance_travelled_km !== undefined && (
            <div style={{ fontSize: 12, color: 'var(--blue)', fontWeight: 700, marginTop: 6 }}>
              {t(lang, 'kilometres')}: {formatNum(r.distance_travelled_km)} km • {t(lang, 'mileage')}:{' '}
              {r.mileage_km_per_litre ? `${Number(r.mileage_km_per_litre).toFixed(2)} km/L` : 'N/A'}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
