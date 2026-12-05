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
  Lock,
  Activity,
} from 'lucide-react';
import type { BootstrapPayload, Lang } from '../types';
import { apiRequest, clearAdminSession, getAdminUsername, setPinUnlocked } from '../utils/api';
import { formatInr, formatNum } from '../utils/ist';
import { t } from '../utils/strings';
import { AdminFleetTab } from './AdminFleetTab';
import { AdminHolidaysTab } from './AdminHolidaysTab';
import { AdminRecordsTab } from './AdminRecordsTab';
import { AdminReportsTab } from './AdminReportsTab';
import { LegalModal } from './LegalModal';

interface Props {
  lang: Lang;
  bootstrap: BootstrapPayload | null;
  onExitToDriver: () => void;
  onLockApp: () => void;
  onRefreshBootstrap: () => void;
}

type AdminTab = 'HOME' | 'RECORDS' | 'FLEET' | 'ALERTS' | 'REPORTS' | 'MORE';
type MoreSubTab = 'MENU' | 'HOLIDAYS' | 'NOTIFS' | 'AUDIT' | 'SETTINGS';

export function AdminShell({ lang, bootstrap, onExitToDriver, onLockApp, onRefreshBootstrap }: Props) {
  const [tab, setTab] = useState<AdminTab>('HOME');
  const [moreSub, setMoreSub] = useState<MoreSubTab>('MENU');
  const [unreadCount, setUnreadCount] = useState(0);

  const [dash, setDash] = useState<any | null>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [settingsList, setSettingsList] = useState<any[]>([]);
  const [newPin, setNewPin] = useState('');
  const [curAdminKey, setCurAdminKey] = useState('');
  const [newAdminKey, setNewAdminKey] = useState('');
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null);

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
    } else if (tab === 'ALERTS') {
      apiRequest<any[]>('/anomalies?resolutionStatus=OPEN', { auth: true })
        .then((res) => setAlerts(Array.isArray(res) ? res : []))
        .catch(() => {});
    } else if (tab === 'MORE' && moreSub === 'NOTIFS') {
      void refreshUnread();
    } else if (tab === 'MORE' && moreSub === 'AUDIT') {
      apiRequest<any[]>('/audit-logs?limit=40', { auth: true })
        .then((res) => setAuditLogs(Array.isArray(res) ? res : []))
        .catch(() => {});
    } else if (tab === 'MORE' && moreSub === 'SETTINGS') {
      apiRequest<any[]>('/settings', { auth: true })
        .then((res) => setSettingsList(Array.isArray(res) ? res : []))
        .catch(() => {});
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

  async function reviewAnomaly(flagId: string, resolutionStatus: 'RESOLVED' | 'DISMISSED') {
    const remarks = prompt('Review remarks (optional):') ?? undefined;
    await apiRequest(`/anomalies/${flagId}/review`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({
        resolutionStatus,
        ...(remarks?.trim() ? { reviewRemarks: remarks.trim() } : {}),
      }),
    });
    setAlerts((prev) => prev.filter((a) => a.id !== flagId));
  }

  async function toggleSetting(key: string, val: boolean) {
    await apiRequest('/settings', {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ [key]: val }),
    });
    setSettingsList((prev) =>
      prev.map((s) => (s.setting_key === key ? { ...s, setting_value: val } : s))
    );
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
    alert('School App Access PIN updated.');
  }

  async function updateAdminKey(e: React.FormEvent) {
    e.preventDefault();
    if (!curAdminKey.trim() || newAdminKey.trim().length < 6) return;
    await apiRequest('/auth/admin/change-key', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ currentKey: curAdminKey.trim(), newKey: newAdminKey.trim() }),
    });
    setCurAdminKey('');
    setNewAdminKey('');
    alert('Admin Access Key updated.');
  }

  const vehicleExpenses: any[] = dash?.charts?.vehicleExpenses ?? [];
  const monthlyExpenses: any[] = dash?.charts?.monthlyExpenses ?? [];
  const recentTransactions: any[] = dash?.sections?.recentTransactions ?? [];
  const maxSpend = Math.max(1, ...vehicleExpenses.map((v) => Number(v.amountInr ?? 0)));

  return (
    <div style={{ paddingBottom: 74 }}>
      <div className="page">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
            Admin: <strong>{getAdminUsername()}</strong>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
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
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Monthly Spend</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--blue)' }}>
                  {formatInr(dash?.kpis?.monthlyFuelExpensesInr ?? 0)}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Monthly Fuel</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--blue)' }}>
                  {formatNum(dash?.kpis?.totalFuelLitres ?? 0)} L
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Active Vehicles / Drivers</div>
                <div style={{ fontSize: 18, fontWeight: 800 }}>
                  {dash?.kpis?.activeVehicles ?? 0} / {dash?.kpis?.totalDrivers ?? 0}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Today / Open Flags</div>
                <div style={{ fontSize: 18, fontWeight: 800 }}>
                  {dash?.kpis?.todaysEntries ?? 0} /{' '}
                  <span style={{ color: 'var(--amber)' }}>{dash?.kpis?.flaggedTransactions ?? 0}</span>
                </div>
              </div>
            </div>

            {monthlyExpenses.length > 0 && (
              <div className="card">
                <h4 style={{ margin: '0 0 8px' }}>Monthly Fuel Expenses</h4>
                <div style={{ display: 'grid', gap: 6 }}>
                  {monthlyExpenses.map((m, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <strong>{m.month}</strong>
                      <span>
                        {formatNum(m.litres)} L • <strong>{formatInr(m.amountInr)}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {vehicleExpenses.length > 0 && (
              <div className="card">
                <h4 style={{ margin: '0 0 10px' }}>Vehicle-Wise Fuel Spend</h4>
                <div style={{ display: 'grid', gap: 8 }}>
                  {vehicleExpenses.map((v, idx) => {
                    const spend = Number(v.amountInr ?? 0);
                    const pct = Math.min(100, Math.round((spend / maxSpend) * 100));
                    return (
                      <div key={idx} style={{ fontSize: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                          <strong>{v.vehicleName} ({v.transactions})</strong>
                          <span>
                            {formatNum(v.litres)} L • {formatInr(spend)}
                          </span>
                        </div>
                        <div style={{ height: 8, background: '#e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--blue)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="card">
              <h4 style={{ margin: '0 0 8px' }}>Recent Entries</h4>
              {recentTransactions.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: 13 }}>No entries yet.</div>
              ) : (
                recentTransactions.map((r) => (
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

        {tab === 'FLEET' && <AdminFleetTab onChanged={onRefreshBootstrap} />}

        {tab === 'ALERTS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0 }}>Flagged Review ({alerts.length})</h3>
            {alerts.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                No open anomaly flags pending review.
              </div>
            ) : (
              alerts.map((a) => (
                <div className="card" key={a.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>
                      {a.vehicle_name} • {a.transaction_code}
                    </strong>
                    <span className="badge badge-amber">{a.display_label}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                    {a.driver_name} • {a.fuelDateDisplay} {a.fuelTimeDisplay}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                    Odo: {formatNum(a.odometer_km)} km • {formatNum(a.fuel_quantity_litres)} L •{' '}
                    {formatInr(a.fuel_amount_inr)}
                  </div>
                  <div className="banner-warn" style={{ marginTop: 8, padding: '6px 8px', fontSize: 12 }}>
                    {a.description}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => reviewAnomaly(a.id, 'RESOLVED')}>
                      Mark Resolved
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={() => reviewAnomaly(a.id, 'DISMISSED')}>
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'REPORTS' && <AdminReportsTab vehicles={bootstrap?.vehicles ?? []} />}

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
            <button className="card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setMoreSub('AUDIT')}>
              <span style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Activity size={18} color="var(--blue)" /> Audit Logs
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
          <AdminHolidaysTab
            vehicles={bootstrap?.vehicles ?? []}
            onBack={() => setMoreSub('MENU')}
            onChanged={onRefreshBootstrap}
          />
        )}

        {tab === 'MORE' && moreSub === 'AUDIT' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMoreSub('MENU')}>
              Back
            </button>
            {auditLogs.map((log) => (
              <div className="card" key={log.id} style={{ fontSize: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{log.action}</strong>
                  <span style={{ color: 'var(--muted)' }}>{log.actor_label}</span>
                </div>
                <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                  {log.entity_type} • {new Date(log.created_at).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'MORE' && moreSub === 'SETTINGS' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMoreSub('MENU')}>
              Back
            </button>

            <div className="card" style={{ display: 'grid', gap: 8 }}>
              <div style={{ fontWeight: 800, color: 'var(--blue)' }}>Anshul – Drive App (v1.0.1 Web PWA)</div>
              <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setLegal('privacy')}>
                  Privacy Policy
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setLegal('terms')}>
                  Terms & Conditions
                </button>
              </div>
            </div>

            {settingsList.map((sItem) => {
              const key = sItem.setting_key as string;
              const val = sItem.setting_value;
              if (typeof val === 'boolean') {
                return (
                  <div className="card" key={key}>
                    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span>
                        <strong style={{ textTransform: 'capitalize' }}>{key.replaceAll('_', ' ')}</strong>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{sItem.description}</div>
                      </span>
                      <input type="checkbox" checked={val} onChange={(e) => toggleSetting(key, e.target.checked)} />
                    </label>
                  </div>
                );
              }
              return (
                <div className="card" key={key} style={{ fontSize: 12 }}>
                  <strong style={{ textTransform: 'capitalize' }}>{key.replaceAll('_', ' ')}</strong>
                  <div style={{ color: 'var(--muted)', marginTop: 4, wordBreak: 'break-word' }}>
                    {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                  </div>
                </div>
              );
            })}

            <form className="card" style={{ display: 'grid', gap: 8 }} onSubmit={updateAdminKey}>
              <h4 style={{ margin: 0 }}>Change Admin Access Key</h4>
              <input
                className="input"
                type="password"
                placeholder="Current Access Key"
                value={curAdminKey}
                onChange={(e) => setCurAdminKey(e.target.value)}
                required
              />
              <input
                className="input"
                type="password"
                placeholder="New Access Key (min 6 chars)"
                value={newAdminKey}
                onChange={(e) => setNewAdminKey(e.target.value)}
                required
              />
              <button className="btn btn-primary btn-sm" type="submit">
                Update Admin Key
              </button>
            </form>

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

            <button
              className="btn btn-danger"
              onClick={() => {
                setPinUnlocked(false);
                onLockApp();
              }}
            >
              <Lock size={16} /> Lock App PIN
            </button>
          </div>
        )}
      </div>

      {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}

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
