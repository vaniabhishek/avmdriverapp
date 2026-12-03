import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Download,
  FileText,
  Home,
  LogOut,
  MoreHorizontal,
  Settings,
  Truck,
  CheckCheck,
  Trash2,
} from 'lucide-react';
import type { BootstrapPayload, Lang } from '../types';
import { apiDownloadBlob, apiRequest, clearAdminSession, getAdminUsername } from '../utils/api';
import { formatInr, formatIstDateInput, formatNum, getIstNow } from '../utils/ist';
import { t } from '../utils/strings';
import { AdminRecordsTab } from './AdminRecordsTab';

interface Props {
  lang: Lang;
  bootstrap: BootstrapPayload | null;
  onExitToDriver: () => void;
  onRefreshBootstrap: () => void;
}

type AdminTab = 'HOME' | 'RECORDS' | 'FLEET' | 'ALERTS' | 'REPORTS' | 'MORE';
type MoreSubTab = 'MENU' | 'HOLIDAYS' | 'NOTIFS' | 'SETTINGS';

export function AdminShell({ lang, bootstrap, onExitToDriver, onRefreshBootstrap }: Props) {
  const [tab, setTab] = useState<AdminTab>('HOME');
  const [moreSub, setMoreSub] = useState<MoreSubTab>('MENU');
  const [unreadCount, setUnreadCount] = useState(0);

  // Dashboard state
  const [dash, setDash] = useState<any | null>(null);
  // Fleet state
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  // Alerts state
  const [alerts, setAlerts] = useState<any[]>([]);
  // Reports state
  const [repFrom, setRepFrom] = useState(() => {
    const now = getIstNow();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
  });
  const [repTo, setRepTo] = useState(() => formatIstDateInput(getIstNow()));
  const [repVehicleId, setRepVehicleId] = useState('');
  const [busReport, setBusReport] = useState<any | null>(null);
  // Holidays state
  const [holidays, setHolidays] = useState<any[]>([]);
  const [holDate, setHolDate] = useState(() => formatIstDateInput(getIstNow()));
  const [holTitle, setHolTitle] = useState('');
  // Notifications state
  const [notifs, setNotifs] = useState<any[]>([]);
  // Settings state
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [newPin, setNewPin] = useState('');

  async function refreshUnread() {
    try {
      const res = await apiRequest<{ unreadCount: number; notifications: any[] }>('/notifications?limit=30', {
        auth: true,
      });
      setUnreadCount(res.unreadCount ?? 0);
      setNotifs(res.notifications ?? []);
    } catch {
      // ignore background poll errors
    }
  }

  useEffect(() => {
    void refreshUnread();
    const id = setInterval(() => void refreshUnread(), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (tab === 'HOME') {
      apiRequest('/reports/dashboard', { auth: true }).then(setDash).catch(() => {});
    } else if (tab === 'FLEET') {
      Promise.all([
        apiRequest<any[]>('/vehicles', { auth: true }),
        apiRequest<any[]>('/drivers', { auth: true }),
      ])
        .then(([v, d]) => {
          setVehicles(v);
          setDrivers(d);
        })
        .catch(() => {});
    } else if (tab === 'ALERTS') {
      apiRequest<any>('/anomalies?status=UNDER_REVIEW', { auth: true })
        .then((res) => setAlerts(Array.isArray(res) ? res : res?.records ?? []))
        .catch(() => {});
    } else if (tab === 'MORE' && moreSub === 'HOLIDAYS') {
      apiRequest<any[]>('/holidays', { auth: true }).then(setHolidays).catch(() => {});
    } else if (tab === 'MORE' && moreSub === 'NOTIFS') {
      void refreshUnread();
    } else if (tab === 'MORE' && moreSub === 'SETTINGS') {
      apiRequest<Record<string, any>>('/settings', { auth: true }).then(setSettings).catch(() => {});
    }
  }, [tab, moreSub]);

  async function handleLogout() {
    try {
      await apiRequest('/auth/admin/logout', { method: 'POST', auth: true });
    } catch {
      // ignore
    }
    clearAdminSession();
    onExitToDriver();
  }

  async function resolveAlert(id: string, status: 'VERIFIED' | 'CANCELLED') {
    await apiRequest(`/anomalies/${id}/review`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ recordStatus: status }),
    });
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }

  async function loadBusReport() {
    const vid = repVehicleId || bootstrap?.vehicles[0]?.id;
    if (!vid) return;
    const res = await apiRequest(`/reports/bus-wise?vehicleId=${vid}&from=${repFrom}&to=${repTo}`, {
      auth: true,
    });
    setBusReport(res);
  }

  async function exportReport(format: 'pdf' | 'xlsx' | 'csv') {
    const vid = repVehicleId || bootstrap?.vehicles[0]?.id;
    const qs = new URLSearchParams({ from: repFrom, to: repTo, format, reportType: 'bus' });
    if (vid) qs.set('vehicleId', vid);
    await apiDownloadBlob(`/reports/export?${qs.toString()}`, `anshul-fuel-report.${format}`);
  }

  async function toggleSetting(key: string, val: boolean) {
    await apiRequest('/settings', {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ [key]: val }),
    });
    setSettings((prev) => ({ ...prev, [key]: val }));
    onRefreshBootstrap();
  }

  async function updateAppPin(e: React.FormEvent) {
    e.preventDefault();
    if (newPin.trim().length < 4) return;
    await apiRequest('/auth/admin/app-pin', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ newPin: newPin.trim() }),
    });
    setNewPin('');
    alert('App Access PIN updated.');
  }

  return (
    <div style={{ paddingBottom: 74 }}>
      <div className="page">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
            Admin: <strong>{getAdminUsername()}</strong>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setTab('MORE');
                setMoreSub('NOTIFS');
              }}
            >
              <Bell size={14} /> {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
            <button className="btn btn-outline btn-sm" onClick={onExitToDriver}>
              {t(lang, 'driver_mode')}
            </button>
            <button className="btn btn-danger btn-sm" onClick={handleLogout}>
              <LogOut size={14} />
            </button>
          </div>
        </div>

        {tab === 'HOME' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="grid-2">
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Total Spend</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--blue)' }}>
                  {formatInr(dash?.summary?.totalSpendInr ?? 0)}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Total Fuel</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--blue)' }}>
                  {formatNum(dash?.summary?.totalLitres ?? 0)} L
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Total Entries</div>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{dash?.summary?.totalEntries ?? 0}</div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Flagged</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--amber)' }}>
                  {dash?.summary?.flaggedCount ?? 0}
                </div>
              </div>
            </div>

            <div className="card">
              <h4 style={{ margin: '0 0 8px' }}>Recent Entries</h4>
              {(dash?.recentEntries ?? []).length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: 13 }}>No entries yet.</div>
              ) : (
                (dash.recentEntries as any[]).map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '8px 0',
                      borderBottom: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <strong>{r.vehicle_name}</strong> • {r.fuelDateDisplay}
                    </div>
                    <div>
                      {formatNum(r.fuel_quantity_litres)} L • {formatInr(r.fuel_amount_inr)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'RECORDS' && <AdminRecordsTab lang={lang} vehicles={bootstrap?.vehicles ?? []} />}

        {tab === 'FLEET' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0 }}>Fleet ({vehicles.length})</h3>
            {vehicles.map((v) => (
              <div className="card" key={v.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{v.vehicle_name}</strong>
                  <span className="badge badge-blue">{v.vehicle_category}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                  Driver: {v.assigned_driver_name ?? 'Unassigned'} • Latest Odo:{' '}
                  {v.latest_odometer_km !== null ? `${formatNum(v.latest_odometer_km)} km` : 'N/A'}
                </div>
              </div>
            ))}
            <h3 style={{ margin: '8px 0 0' }}>Drivers ({drivers.length})</h3>
            {drivers.map((d) => (
              <div className="card" key={d.id}>
                <strong>{d.full_name}</strong> ({d.driver_code})
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Vehicle: {d.assigned_vehicle_name ?? 'Unassigned'} • {d.status}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'ALERTS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0 }}>Flagged Review ({alerts.length})</h3>
            {alerts.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                No flagged entries pending review.
              </div>
            ) : (
              alerts.map((a) => (
                <div className="card" key={a.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>
                      {a.vehicle_name} • {a.transaction_code}
                    </strong>
                    <span className="badge badge-amber">UNDER_REVIEW</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                    {a.fuelDateDisplay} • Odo: {formatNum(a.odometer_km)} km • {formatNum(a.fuel_quantity_litres)} L •{' '}
                    {formatInr(a.fuel_amount_inr)}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => resolveAlert(a.id, 'VERIFIED')}>
                      Verify
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => resolveAlert(a.id, 'CANCELLED')}>
                      Cancel Entry
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'REPORTS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0 }}>Reports & Export</h3>
            <div className="card" style={{ display: 'grid', gap: 10 }}>
              <select
                className="select"
                value={repVehicleId || bootstrap?.vehicles[0]?.id || ''}
                onChange={(e) => setRepVehicleId(e.target.value)}
              >
                {(bootstrap?.vehicles ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vehicle_name}
                  </option>
                ))}
              </select>
              <div className="grid-2">
                <input className="input" type="date" value={repFrom} onChange={(e) => setRepFrom(e.target.value)} />
                <input className="input" type="date" value={repTo} onChange={(e) => setRepTo(e.target.value)} />
              </div>
              <button className="btn btn-primary" onClick={loadBusReport}>
                Load Report
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <button className="btn btn-outline btn-sm" onClick={() => exportReport('pdf')}>
                  <Download size={14} /> PDF
                </button>
                <button className="btn btn-outline btn-sm" onClick={() => exportReport('xlsx')}>
                  <Download size={14} /> Excel
                </button>
                <button className="btn btn-outline btn-sm" onClick={() => exportReport('csv')}>
                  <Download size={14} /> CSV
                </button>
              </div>
            </div>

            {busReport && (
              <div className="card">
                <div style={{ fontWeight: 800, marginBottom: 8 }}>
                  Total KM: {formatNum(busReport.summary?.totalKilometres)} km • Total Fuel:{' '}
                  {formatNum(busReport.summary?.totalFuelLitres)} L •{' '}
                  {formatInr(busReport.summary?.totalAmountInr)}
                </div>
                {(busReport.rows ?? []).map((row: any) => (
                  <div key={row.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                    <strong>{row.dateDisplay}</strong> • Gap: {row.gapDays ?? '-'}d • KM:{' '}
                    {formatNum(row.kilometres)} • {formatNum(row.fuelLitres)} L • {formatInr(row.amountInr)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'MORE' && moreSub === 'MENU' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setMoreSub('NOTIFS')}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Bell size={18} color="var(--blue)" /> {t(lang, 'notifications')}
                </span>
                {unreadCount > 0 && <span className="badge badge-red">{unreadCount}</span>}
              </div>
            </button>
            <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setMoreSub('HOLIDAYS')}>
              <span style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Calendar size={18} color="var(--blue)" /> {t(lang, 'holidays')}
              </span>
            </button>
            <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setMoreSub('SETTINGS')}>
              <span style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Settings size={18} color="var(--blue)" /> {t(lang, 'settings')}
              </span>
            </button>
          </div>
        )}

        {tab === 'MORE' && moreSub === 'NOTIFS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setMoreSub('MENU')}>
                Back
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={async () => {
                    await apiRequest('/notifications/read-all', { method: 'PATCH', auth: true });
                    await refreshUnread();
                  }}
                >
                  <CheckCheck size={14} /> Read All
                </button>
                <button
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    await apiRequest('/notifications/clear', { method: 'DELETE', auth: true });
                    await refreshUnread();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            {notifs.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                No notifications.
              </div>
            ) : (
              notifs.map((n) => (
                <div className="card" key={n.id} style={{ borderLeft: n.is_read ? undefined : '4px solid var(--blue)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{n.notification_type}</strong>
                    <span className="badge badge-blue">{n.payload_json?.vehicleName}</span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    {n.payload_json?.fuelDateDisplay} {n.payload_json?.fuelTimeDisplay} •{' '}
                    {formatNum(n.payload_json?.fuelQuantityLitres)} L •{' '}
                    {formatInr(n.payload_json?.fuelAmountInr)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'MORE' && moreSub === 'HOLIDAYS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMoreSub('MENU')}>
              Back
            </button>
            <form
              className="card"
              style={{ display: 'grid', gap: 8 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!holTitle.trim()) return;
                await apiRequest('/holidays', {
                  method: 'POST',
                  auth: true,
                  body: JSON.stringify({
                    holidayDate: holDate,
                    dayType: 'HOLIDAY',
                    holidayCategory: 'SPECIAL',
                    blockDriverEntry: true,
                    title: holTitle.trim(),
                  }),
                });
                setHolTitle('');
                const list = await apiRequest<any[]>('/holidays', { auth: true });
                setHolidays(list);
                onRefreshBootstrap();
              }}
            >
              <h4 style={{ margin: 0 }}>Add Holiday</h4>
              <input className="input" type="date" value={holDate} onChange={(e) => setHolDate(e.target.value)} />
              <input
                className="input"
                placeholder="Holiday Title"
                value={holTitle}
                onChange={(e) => setHolTitle(e.target.value)}
                required
              />
              <button className="btn btn-primary btn-sm" type="submit">
                Save Holiday
              </button>
            </form>
            {holidays.map((h) => (
              <div className="card" key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{h.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {h.holidayDateDisplay} • {h.day_type}
                  </div>
                </div>
                <button
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    await apiRequest(`/holidays/${h.id}`, { method: 'DELETE', auth: true });
                    setHolidays((prev) => prev.filter((x) => x.id !== h.id));
                    onRefreshBootstrap();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'MORE' && moreSub === 'SETTINGS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMoreSub('MENU')}>
              Back
            </button>
            <div className="card" style={{ display: 'grid', gap: 12 }}>
              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Strict Block Lower Odometer</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.strict_block_lower_odometer ?? true)}
                  onChange={(e) => toggleSetting('strict_block_lower_odometer', e.target.checked)}
                />
              </label>
              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Allow Driver View History</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.allow_driver_view_vehicle_history ?? true)}
                  onChange={(e) => toggleSetting('allow_driver_view_vehicle_history', e.target.checked)}
                />
              </label>
            </div>
            <form className="card" style={{ display: 'grid', gap: 8 }} onSubmit={updateAppPin}>
              <h4 style={{ margin: 0 }}>Change School App PIN</h4>
              <input
                className="input"
                type="password"
                inputMode="numeric"
                placeholder="New 4-8 digit PIN"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              />
              <button className="btn btn-primary btn-sm" type="submit">
                Update PIN
              </button>
            </form>
          </div>
        )}
      </div>

      <nav className="bottom-nav">
        <button className={tab === 'HOME' ? 'active' : ''} onClick={() => setTab('HOME')}>
          <Home size={18} />
          {t(lang, 'nav_home')}
        </button>
        <button className={tab === 'RECORDS' ? 'active' : ''} onClick={() => setTab('RECORDS')}>
          <FileText size={18} />
          {t(lang, 'nav_records')}
        </button>
        <button className={tab === 'FLEET' ? 'active' : ''} onClick={() => setTab('FLEET')}>
          <Truck size={18} />
          {t(lang, 'nav_fleet')}
        </button>
        <button className={tab === 'ALERTS' ? 'active' : ''} onClick={() => setTab('ALERTS')}>
          <AlertTriangle size={18} />
          {t(lang, 'nav_alerts')}
        </button>
        <button className={tab === 'REPORTS' ? 'active' : ''} onClick={() => setTab('REPORTS')}>
          <Download size={18} />
          {t(lang, 'nav_reports')}
        </button>
        <button
          className={tab === 'MORE' ? 'active' : ''}
          onClick={() => {
            setTab('MORE');
            setMoreSub('MENU');
          }}
        >
          <MoreHorizontal size={18} />
          {t(lang, 'nav_more')}
        </button>
      </nav>
    </div>
  );
}
