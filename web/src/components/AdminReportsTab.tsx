import { useState } from 'react';
import { Download } from 'lucide-react';
import type { Vehicle } from '../types';
import { apiDownloadBlob, apiRequest } from '../utils/api';
import { formatInr, formatIstDateInput, formatNum, getIstNow } from '../utils/ist';
import { GapBreakdownModal } from './GapBreakdownModal';

interface Props {
  vehicles: Vehicle[];
}

export function AdminReportsTab({ vehicles }: Props) {
  const now = getIstNow();
  const [subTab, setSubTab] = useState<'BUS' | 'MONTHLY'>('BUS');
  const [repFrom, setRepFrom] = useState(
    `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`
  );
  const [repTo, setRepTo] = useState(() => formatIstDateInput(now));
  const [repVehicleId, setRepVehicleId] = useState(vehicles[0]?.id ?? '');
  const [busReport, setBusReport] = useState<any | null>(null);
  const [gapBreakdown, setGapBreakdown] = useState<any | null>(null);

  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [year, setYear] = useState(now.getUTCFullYear());
  const [monthlyReport, setMonthlyReport] = useState<any | null>(null);

  async function loadBusReport() {
    const vid = repVehicleId || vehicles[0]?.id;
    if (!vid) return;
    const res = await apiRequest(`/reports/bus-wise?vehicleId=${vid}&from=${repFrom}&to=${repTo}`, {
      auth: true,
    });
    setBusReport(res);
  }

  async function loadMonthlyReport() {
    const res = await apiRequest(`/reports/monthly?month=${month}&year=${year}`, { auth: true });
    setMonthlyReport(res);
  }

  async function exportReport(format: 'pdf' | 'xlsx' | 'csv') {
    if (subTab === 'BUS') {
      const vid = repVehicleId || vehicles[0]?.id;
      const qs = new URLSearchParams({ from: repFrom, to: repTo, format, reportType: 'bus' });
      if (vid) qs.set('vehicleId', vid);
      await apiDownloadBlob(`/reports/export?${qs.toString()}`, `anshul-bus-report.${format}`);
    } else {
      const qs = new URLSearchParams({
        month: String(month),
        year: String(year),
        format,
        reportType: 'monthly',
      });
      await apiDownloadBlob(`/reports/export?${qs.toString()}`, `anshul-monthly-report.${format}`);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>Reports & Export</h3>
        <div className="chip-row">
          <button className={`chip ${subTab === 'BUS' ? 'active' : ''}`} onClick={() => setSubTab('BUS')}>
            Bus-Wise
          </button>
          <button className={`chip ${subTab === 'MONTHLY' ? 'active' : ''}`} onClick={() => setSubTab('MONTHLY')}>
            Monthly Fleet
          </button>
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gap: 10 }}>
        {subTab === 'BUS' ? (
          <>
            <select
              className="select"
              value={repVehicleId || vehicles[0]?.id || ''}
              onChange={(e) => setRepVehicleId(e.target.value)}
            >
              {vehicles.map((v) => (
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
              Load Bus-Wise Report
            </button>
          </>
        ) : (
          <>
            <div className="grid-2">
              <select className="select" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Month {m}
                  </option>
                ))}
              </select>
              <input
                className="input"
                type="number"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            </div>
            <button className="btn btn-primary" onClick={loadMonthlyReport}>
              Load Monthly Fleet Report
            </button>
          </>
        )}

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

      {subTab === 'BUS' && busReport && (
        <div className="card">
          <div style={{ fontWeight: 800, marginBottom: 8 }}>
            Total KM: {formatNum(busReport.summary?.totalKilometres)} km • Fuel:{' '}
            {formatNum(busReport.summary?.totalFuelLitres)} L • {formatInr(busReport.summary?.totalAmountInr)}
          </div>
          {(busReport.rows ?? []).map((row: any) => (
            <div
              key={row.id}
              onClick={() => row.gapBreakdown && setGapBreakdown(row.gapBreakdown)}
              style={{
                padding: '8px 0',
                borderBottom: '1px solid var(--border)',
                fontSize: 13,
                cursor: row.gapBreakdown ? 'pointer' : 'default',
              }}
            >
              <strong>{row.dateDisplay}</strong> •{' '}
              <span style={{ color: 'var(--blue)', textDecoration: row.gapBreakdown ? 'underline' : 'none' }}>
                Gap: {row.gapDays ?? '-'}d
              </span>{' '}
              • KM: {formatNum(row.kilometres)} • {formatNum(row.fuelLitres)} L • {formatInr(row.amountInr)}
            </div>
          ))}
        </div>
      )}

      {subTab === 'MONTHLY' && monthlyReport && (
        <div className="card">
          <div style={{ fontWeight: 800, marginBottom: 8 }}>
            {monthlyReport.monthLabel} • {formatNum(monthlyReport.totals?.totalFuelLitres)} L •{' '}
            {formatInr(monthlyReport.totals?.totalAmountInr)}
          </div>
          {(monthlyReport.rows ?? []).map((row: any, idx: number) => (
            <div key={idx} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <strong>{row.vehicleName}</strong> • Entries: {row.entriesCount} • KM:{' '}
              {formatNum(row.totalKilometres)} • {formatNum(row.totalFuelLitres)} L •{' '}
              {formatInr(row.totalAmountInr)}
            </div>
          ))}
        </div>
      )}

      {gapBreakdown && <GapBreakdownModal breakdown={gapBreakdown} onClose={() => setGapBreakdown(null)} />}
    </div>
  );
}
