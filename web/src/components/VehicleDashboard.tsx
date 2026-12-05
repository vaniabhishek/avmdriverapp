import { useMemo, useState } from 'react';
import {
  Bus,
  Calendar,
  CloudOff,
  Fuel,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  AlertTriangle,
} from 'lucide-react';
import type { BootstrapPayload, Lang, Vehicle } from '../types';
import { API_BASE_URL, blockingHolidayForVehicleOnDate } from '../utils/api';
import { formatIstDateInput, formatNum, getIstNow, isForceVehicle } from '../utils/ist';
import { t } from '../utils/strings';

interface Props {
  lang: Lang;
  bootstrap: BootstrapPayload | null;
  offline: boolean;
  loading: boolean;
  pendingCount: number;
  onRefresh: () => void;
  onSelectVehicle: (v: Vehicle) => void;
  onViewHistory: (v: Vehicle) => void;
  onOpenOfflineQueue: () => void;
  onOpenAdmin: () => void;
}

export function VehicleDashboard({
  lang,
  bootstrap,
  offline,
  loading,
  pendingCount,
  onRefresh,
  onSelectVehicle,
  onViewHistory,
  onOpenOfflineQueue,
  onOpenAdmin,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'BUS' | 'FORCE'>('ALL');

  const todayIso = formatIstDateInput(getIstNow());
  const vehicles = bootstrap?.vehicles ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (filter === 'BUS' && isForceVehicle(v)) return false;
      if (filter === 'FORCE' && !isForceVehicle(v)) return false;
      if (!q) return true;
      return (
        v.vehicle_name.toLowerCase().includes(q) ||
        (v.vehicle_number ?? '').toLowerCase().includes(q) ||
        (v.assigned_driver_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [vehicles, query, filter]);

  return (
    <div className="page">
      {offline && (
        <div className="banner-warn" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CloudOff size={17} />
          <span>Offline Mode — cached fleet loaded. Entries will queue locally.</span>
        </div>
      )}

      {bootstrap?.todayHoliday && (
        <div className="banner-error" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>{t(lang, 'holiday_blocked_today')}</strong>
            <div>
              {lang === 'hi' && bootstrap.todayHoliday.title_hi
                ? bootstrap.todayHoliday.title_hi
                : bootstrap.todayHoliday.title}{' '}
              ({bootstrap.todayHoliday.holidayDateDisplay}) — {t(lang, 'holiday_entry_disabled_msg')}
            </div>
          </div>
        </div>
      )}

      {bootstrap && bootstrap.holidays.length > 0 && (
        <div className="banner-warn" style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={15} />
            <span>{lang === 'hi' ? 'आगामी अवकाश / कैलेंडर' : 'Upcoming Holidays'}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {bootstrap.holidays.slice(0, 6).map((h) => (
              <span
                key={h.id}
                className={`badge ${h.isToday ? 'badge-red' : 'badge-amber'}`}
                style={{ fontSize: 11 }}
              >
                {h.holidayDateDisplay} • {lang === 'hi' && h.title_hi ? h.title_hi : h.title}
              </span>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder={t(lang, 'search_vehicles')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button className="btn btn-outline btn-sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div className="chip-row">
          <button className={`chip ${filter === 'ALL' ? 'active' : ''}`} onClick={() => setFilter('ALL')}>
            {t(lang, 'all_vehicles')} ({vehicles.length})
          </button>
          <button className={`chip ${filter === 'BUS' ? 'active' : ''}`} onClick={() => setFilter('BUS')}>
            {t(lang, 'buses')}
          </button>
          <button className={`chip ${filter === 'FORCE' ? 'active' : ''}`} onClick={() => setFilter('FORCE')}>
            {t(lang, 'force_vehicles')}
          </button>
        </div>

        <button className="btn btn-yellow btn-sm" onClick={onOpenAdmin}>
          <ShieldCheck size={15} />
          {t(lang, 'admin_mode')}
        </button>
      </div>

      {pendingCount > 0 && (
        <button
          className="banner-warn"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
            cursor: 'pointer',
            textAlign: 'left',
          }}
          onClick={onOpenOfflineQueue}
        >
          <span>
            {t(lang, 'offline_sync_status')}: {pendingCount} pending
          </span>
          <span style={{ textDecoration: 'underline' }}>{t(lang, 'sync_now')} →</span>
        </button>
      )}

      {filtered.map((v) => {
        const force = isForceVehicle(v);
        const holiday = blockingHolidayForVehicleOnDate(bootstrap, v.id, todayIso);
        return (
          <div className="card" key={v.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {v.has_photo ? (
                  <img
                    src={`${API_BASE_URL}/vehicles/${v.id}/photo`}
                    alt={v.vehicle_name}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      objectFit: 'cover',
                      border: '1px solid var(--border)',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: force ? '#fef3c7' : '#dbeafe',
                      color: 'var(--blue)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {force ? <Truck size={22} /> : <Bus size={22} />}
                  </div>
                )}
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{v.vehicle_name}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {v.vehicle_category}
                    {v.vehicle_number ? ` • ${v.vehicle_number}` : ''}
                  </div>
                </div>
              </div>
              {v.latest_odometer_km !== null && (
                <span className="badge badge-blue">{formatNum(v.latest_odometer_km)} km</span>
              )}
            </div>

            <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text)' }}>
              <strong>{t(lang, 'assigned_driver')}:</strong>{' '}
              {v.assigned_driver_name ?? t(lang, 'no_driver_assigned')}
            </div>

            {holiday && (
              <div className="banner-error" style={{ marginTop: 8, padding: '8px 10px', display: 'flex', gap: 6, alignItems: 'center' }}>
                <AlertTriangle size={15} />
                <span>
                  {t(lang, 'holiday_blocked_today')}: {lang === 'hi' && holiday.title_hi ? holiday.title_hi : holiday.title}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => onSelectVehicle(v)}
              >
                <Fuel size={16} />
                {t(lang, 'add_fuel_entry')}
              </button>
              {bootstrap?.driverRules.allowDriverViewVehicleHistory !== false && (
                <button className="btn btn-outline" onClick={() => onViewHistory(v)}>
                  <History size={16} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
