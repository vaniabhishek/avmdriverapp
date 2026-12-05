import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Edit3, Eye, FileSpreadsheet, Download, Info, X } from 'lucide-react';
import type { Lang, Vehicle } from '../types';
import { API_BASE_URL, apiDownloadBlob, apiRequest, getAdminToken } from '../utils/api';
import { formatInr, formatIstDateInput, formatNum, getIstNow } from '../utils/ist';
import { GapBreakdownModal } from './GapBreakdownModal';

interface Props {
  lang: Lang;
  vehicles: Vehicle[];
}

export function AdminRecordsTab({ vehicles }: Props) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [gapBreakdown, setGapBreakdown] = useState<any | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Add / Edit form state
  const [formVehicleId, setFormVehicleId] = useState(vehicles[0]?.id ?? '');
  const [formDate, setFormDate] = useState(formatIstDateInput(getIstNow()));
  const [formOdo, setFormOdo] = useState('');
  const [formQty, setFormQty] = useState('');
  const [formAmt, setFormAmt] = useState('');
  const [formStatus, setFormStatus] = useState('SUBMITTED');
  const [formRemarks, setFormRemarks] = useState('');

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (vehicleFilter) params.set('vehicleId', vehicleFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      const res = await apiRequest<any>(`/fuel-records?${params.toString()}`, { auth: true });
      setRecords(Array.isArray(res) ? res : res?.records ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load records');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [vehicleFilter, statusFilter, fromDate, toDate]);

  async function openReceipt(id: string) {
    try {
      const res = await fetch(`${API_BASE_URL}/fuel-records/${id}/receipt`, {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      });
      if (!res.ok) throw new Error('Receipt not available');
      const blob = await res.blob();
      if (receiptUrl) URL.revokeObjectURL(receiptUrl);
      setReceiptUrl(URL.createObjectURL(blob));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Receipt unavailable');
    }
  }

  async function openDetails(id: string) {
    try {
      const data = await apiRequest<any>(`/fuel-records/${id}`, { auth: true });
      setDetail(data);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to load record details');
    }
  }

  async function handleExcelImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const summary = await apiRequest<any>('/fuel-records/import', {
        method: 'POST',
        auth: true,
        body: form,
      });
      setImportResult(
        `Imported ${summary.importedCount ?? 0} row(s). Skipped: ${summary.skippedCount ?? 0}.`
      );
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Excel import failed');
    } finally {
      setImporting(false);
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/fuel-records/admin', {
        method: 'POST',
        auth: true,
        body: JSON.stringify({
          vehicleId: formVehicleId || vehicles[0]?.id,
          fuelDateIso: formDate,
          odometerKm: Number(formOdo),
          fuelQuantityLitres: Number(formQty),
          fuelAmountInr: Number(formAmt),
          ...(formRemarks.trim() ? { remarks: formRemarks.trim() } : {}),
        }),
      });
      setShowAdd(false);
      setFormOdo('');
      setFormQty('');
      setFormAmt('');
      setFormRemarks('');
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to add record');
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiRequest(`/fuel-records/${editing.id}`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify({
          odometerKm: Number(formOdo),
          fuelQuantityLitres: Number(formQty),
          fuelAmountInr: Number(formAmt),
          recordStatus: formStatus,
          remarks: formRemarks.trim() || null,
        }),
      });
      setEditing(null);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update record');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this fuel entry?')) return;
    try {
      await apiRequest(`/fuel-records/${id}`, { method: 'DELETE', auth: true });
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Fuel Records</h3>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls"
            style={{ display: 'none' }}
            onChange={handleExcelImport}
          />
          <button
            className="btn btn-outline btn-sm"
            onClick={() => apiDownloadBlob('/fuel-records/import-template', 'Anshul_Drive_Import_Template.xlsx')}
          >
            <Download size={14} /> Template
          </button>
          <button
            className="btn btn-outline btn-sm"
            disabled={importing}
            onClick={() => excelInputRef.current?.click()}
          >
            <FileSpreadsheet size={14} /> {importing ? 'Importing...' : 'Import Excel'}
          </button>
          <button
            className="btn btn-primary btn-sm"
            style={{ width: 'auto' }}
            onClick={() => {
              setFormVehicleId(vehicles[0]?.id ?? '');
              setFormDate(formatIstDateInput(getIstNow()));
              setFormOdo('');
              setFormQty('');
              setFormAmt('');
              setFormRemarks('');
              setShowAdd(true);
            }}
          >
            <Plus size={15} /> Add
          </button>
        </div>
      </div>

      {importResult && <div className="banner-warn">{importResult}</div>}

      <div className="grid-2">
        <select className="select" value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)}>
          <option value="">All Vehicles</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.vehicle_name}
            </option>
          ))}
        </select>
        <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="SUBMITTED">SUBMITTED</option>
          <option value="UNDER_REVIEW">UNDER_REVIEW</option>
          <option value="VERIFIED">VERIFIED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      <div className="grid-2">
        <input className="input" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        <input className="input" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
      </div>

      {error && <div className="banner-error">{error}</div>}
      {loading && <div className="card">Loading records...</div>}

      {!loading && records.length === 0 && (
        <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
          No fuel records found.
        </div>
      )}

      {records.map((r) => (
        <div className="card" key={r.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>
              {r.vehicle_name} • {r.transaction_code}
            </strong>
            <span
              className={`badge ${
                r.is_flagged
                  ? 'badge-amber'
                  : r.record_status === 'VERIFIED'
                    ? 'badge-green'
                    : 'badge-blue'
              }`}
            >
              {r.record_status}
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            {r.driver_name} • {r.fuelDateDisplay} {r.fuelTimeDisplay}
          </div>
          <div style={{ marginTop: 6, fontSize: 13, fontWeight: 700 }}>
            Odo: {formatNum(r.odometer_km)} km • {formatNum(r.fuel_quantity_litres)} L •{' '}
            {formatInr(r.fuel_amount_inr)}
          </div>
          {r.distance_travelled_km !== null && r.distance_travelled_km !== undefined && (
            <div style={{ fontSize: 12, color: 'var(--blue)', marginTop: 3 }}>
              Distance: {formatNum(r.distance_travelled_km)} km • Mileage:{' '}
              {r.mileage_km_per_litre ? `${Number(r.mileage_km_per_litre).toFixed(2)} km/L` : 'N/A'}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-outline btn-sm" onClick={() => openDetails(r.id)}>
              <Info size={14} /> Details
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => openReceipt(r.id)}>
              <Eye size={14} /> Receipt
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setEditing(r);
                setFormOdo(String(r.odometer_km ?? ''));
                setFormQty(String(r.fuel_quantity_litres ?? ''));
                setFormAmt(String(r.fuel_amount_inr ?? ''));
                setFormStatus(r.record_status ?? 'SUBMITTED');
                setFormRemarks(r.remarks ?? '');
              }}
            >
              <Edit3 size={14} /> Edit
            </button>
            <button className="btn btn-danger btn-sm" onClick={() => handleDelete(r.id)}>
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      ))}

      {(showAdd || editing) && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <form
            className="card"
            style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 10 }}
            onSubmit={editing ? handleSaveEdit : handleAdd}
          >
            <h3 style={{ margin: 0 }}>{editing ? 'Edit Entry' : 'Add Historical Entry'}</h3>
            {!editing && (
              <>
                <select className="select" value={formVehicleId} onChange={(e) => setFormVehicleId(e.target.value)}>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vehicle_name}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  type="date"
                  max={formatIstDateInput(getIstNow())}
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                />
              </>
            )}
            <input
              className="input"
              type="number"
              step="0.01"
              inputMode="decimal"
              placeholder="Odometer (km)"
              value={formOdo}
              onChange={(e) => setFormOdo(e.target.value)}
              required
            />
            <input
              className="input"
              type="number"
              step="0.01"
              inputMode="decimal"
              placeholder="Fuel Quantity (L)"
              value={formQty}
              onChange={(e) => setFormQty(e.target.value)}
              required
            />
            <input
              className="input"
              type="number"
              step="0.01"
              inputMode="decimal"
              placeholder="Fuel Amount (₹)"
              value={formAmt}
              onChange={(e) => setFormAmt(e.target.value)}
              required
            />
            {editing && (
              <select className="select" value={formStatus} onChange={(e) => setFormStatus(e.target.value)}>
                <option value="SUBMITTED">SUBMITTED</option>
                <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                <option value="VERIFIED">VERIFIED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            )}
            <input
              className="input"
              placeholder="Remarks (optional)"
              value={formRemarks}
              onChange={(e) => setFormRemarks(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={() => {
                  setShowAdd(false);
                  setEditing(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {detail && (
        <div
          onClick={() => setDetail(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            zIndex: 70,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, color: 'var(--blue)' }}>{detail.transaction_code}</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setDetail(null)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13 }}>
              <strong>Vehicle:</strong> {detail.vehicle_name} • <strong>Driver:</strong> {detail.driver_name}
            </div>
            <div style={{ fontSize: 13 }}>
              <strong>Date/Time:</strong> {detail.fuelDateDisplay} {detail.fuelTimeDisplay}
            </div>
            <div style={{ fontSize: 13 }}>
              <strong>Current Odometer:</strong> {formatNum(detail.odometer_km)} km (Prev:{' '}
              {detail.previous_odometer_km !== null ? `${formatNum(detail.previous_odometer_km)} km` : 'N/A'})
            </div>
            <div style={{ fontSize: 13 }}>
              <strong>Distance:</strong> {formatNum(detail.distance_travelled_km)} km • <strong>Mileage:</strong>{' '}
              {detail.mileage_km_per_litre ? `${Number(detail.mileage_km_per_litre).toFixed(2)} km/L` : 'N/A'}
            </div>
            <div style={{ fontSize: 13 }}>
              <strong>Fuel:</strong> {formatNum(detail.fuel_quantity_litres)} L • <strong>Amount:</strong>{' '}
              {formatInr(detail.fuel_amount_inr)}
            </div>
            {detail.gapBreakdown && (
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setGapBreakdown(detail.gapBreakdown)}
              >
                Working-Day Gap: {detail.gapBreakdown.workingDayGap} Days (View Breakdown)
              </button>
            )}
            {Array.isArray(detail.anomalies) && detail.anomalies.length > 0 && (
              <div style={{ display: 'grid', gap: 4 }}>
                <strong style={{ fontSize: 12, color: 'var(--amber)' }}>Anomaly Flags:</strong>
                {detail.anomalies.map((a: any) => (
                  <div key={a.id} className="banner-warn" style={{ padding: '6px 8px', fontSize: 12 }}>
                    {a.display_label}: {a.description}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {gapBreakdown && <GapBreakdownModal breakdown={gapBreakdown} onClose={() => setGapBreakdown(null)} />}

      {receiptUrl && (
        <div
          onClick={() => {
            URL.revokeObjectURL(receiptUrl);
            setReceiptUrl(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            zIndex: 75,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <img src={receiptUrl} alt="Receipt" style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  );
}
