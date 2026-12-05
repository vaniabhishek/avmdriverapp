import { useEffect, useRef, useState } from 'react';
import { Camera, Edit3, Plus, UserCheck } from 'lucide-react';
import { API_BASE_URL, apiRequest } from '../utils/api';
import { compressReceiptImage } from '../utils/imageCompress';
import { formatNum } from '../utils/ist';

interface Props {
  onChanged: () => void;
}

export function AdminFleetTab({ onChanged }: Props) {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [showVehModal, setShowVehModal] = useState(false);
  const [editVeh, setEditVeh] = useState<any | null>(null);
  const [showDrvModal, setShowDrvModal] = useState(false);
  const [editDrv, setEditDrv] = useState<any | null>(null);
  const [assignVeh, setAssignVeh] = useState<any | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [photoTargetId, setPhotoTargetId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Vehicle form
  const [vName, setVName] = useState('');
  const [vNumber, setVNumber] = useState('');
  const [vCategory, setVCategory] = useState('School Bus');
  const [vFuelType, setVFuelType] = useState('DIESEL');
  const [vTank, setVTank] = useState('');

  // Driver form
  const [dName, setDName] = useState('');
  const [dMobile, setDMobile] = useState('');

  async function load() {
    const [v, d] = await Promise.all([
      apiRequest<any[]>('/vehicles', { auth: true }),
      apiRequest<any[]>('/drivers', { auth: true }),
    ]);
    setVehicles(v);
    setDrivers(d);
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveVehicle(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      vehicleName: vName.trim(),
      vehicleNumber: vNumber.trim() || null,
      vehicleCategory: vCategory,
      fuelType: vFuelType,
      tankCapacityLitres: vTank.trim() ? Number(vTank.trim()) : null,
    };
    if (editVeh) {
      await apiRequest(`/vehicles/${editVeh.id}`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest('/vehicles', {
        method: 'POST',
        auth: true,
        body: JSON.stringify(payload),
      });
    }
    setShowVehModal(false);
    setEditVeh(null);
    await load();
    onChanged();
  }

  async function toggleVehicleStatus(v: any) {
    const next = v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await apiRequest(`/vehicles/${v.id}`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({ status: next }),
    });
    await load();
    onChanged();
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !photoTargetId) return;
    const { blob } = await compressReceiptImage(file);
    const form = new FormData();
    form.append('photo', blob, 'vehicle.jpg');
    await apiRequest(`/vehicles/${photoTargetId}/photo`, {
      method: 'POST',
      auth: true,
      body: form,
    });
    setPhotoTargetId(null);
    await load();
    onChanged();
  }

  async function saveDriver(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      fullName: dName.trim(),
      mobileNumber: dMobile.trim() || null,
    };
    if (editDrv) {
      await apiRequest(`/drivers/${editDrv.id}`, {
        method: 'PATCH',
        auth: true,
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest('/drivers', {
        method: 'POST',
        auth: true,
        body: JSON.stringify(payload),
      });
    }
    setShowDrvModal(false);
    setEditDrv(null);
    await load();
    onChanged();
  }

  async function saveAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignVeh) return;
    await apiRequest(`/vehicles/${assignVeh.id}/assign-driver`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ driverId: selectedDriverId || null }),
    });
    setAssignVeh(null);
    await load();
    onChanged();
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoUpload}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>Fleet ({vehicles.length})</h3>
        <button
          className="btn btn-primary btn-sm"
          style={{ width: 'auto' }}
          onClick={() => {
            setEditVeh(null);
            setVName('');
            setVNumber('');
            setVCategory('School Bus');
            setVFuelType('DIESEL');
            setVTank('');
            setShowVehModal(true);
          }}
        >
          <Plus size={14} /> Add Vehicle
        </button>
      </div>

      {vehicles.map((v) => (
        <div className="card" key={v.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {v.has_photo && (
                <img
                  src={`${API_BASE_URL}/vehicles/${v.id}/photo`}
                  alt={v.vehicle_name}
                  style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover' }}
                />
              )}
              <div>
                <strong>{v.vehicle_name}</strong>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {v.vehicle_category} {v.vehicle_number ? `• ${v.vehicle_number}` : ''}
                </div>
              </div>
            </div>
            <span className={`badge ${v.status === 'ACTIVE' ? 'badge-green' : 'badge-red'}`}>{v.status}</span>
          </div>
          <div style={{ fontSize: 13, marginTop: 6 }}>
            Driver: <strong>{v.assigned_driver_name ?? 'Unassigned'}</strong> • Latest:{' '}
            {v.latest_odometer_km !== null ? `${formatNum(v.latest_odometer_km)} km` : 'N/A'}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setEditVeh(v);
                setVName(v.vehicle_name);
                setVNumber(v.vehicle_number ?? '');
                setVCategory(v.vehicle_category);
                setVFuelType(v.fuel_type ?? 'DIESEL');
                setVTank(v.tank_capacity_litres ? String(v.tank_capacity_litres) : '');
                setShowVehModal(true);
              }}
            >
              <Edit3 size={14} /> Edit
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setAssignVeh(v);
                setSelectedDriverId(v.assigned_driver_id ?? '');
              }}
            >
              <UserCheck size={14} /> Assign Driver
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setPhotoTargetId(v.id);
                photoInputRef.current?.click();
              }}
            >
              <Camera size={14} /> Photo
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => toggleVehicleStatus(v)}>
              {v.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        </div>
      ))}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <h3 style={{ margin: 0 }}>Drivers ({drivers.length})</h3>
        <button
          className="btn btn-primary btn-sm"
          style={{ width: 'auto' }}
          onClick={() => {
            setEditDrv(null);
            setDName('');
            setDMobile('');
            setShowDrvModal(true);
          }}
        >
          <Plus size={14} /> Add Driver
        </button>
      </div>

      {drivers.map((d) => (
        <div className="card" key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>{d.full_name}</strong> ({d.driver_code})
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Vehicle: {d.assigned_vehicle_name ?? 'Unassigned'} {d.mobile_number ? `• ${d.mobile_number}` : ''}
            </div>
          </div>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              setEditDrv(d);
              setDName(d.full_name);
              setDMobile(d.mobile_number ?? '');
              setShowDrvModal(true);
            }}
          >
            <Edit3 size={14} />
          </button>
        </div>
      ))}

      {showVehModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="card" style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 10 }} onSubmit={saveVehicle}>
            <h3 style={{ margin: 0 }}>{editVeh ? 'Edit Vehicle' : 'Add Vehicle'}</h3>
            <input className="input" placeholder="Vehicle Name (e.g. Bus 07)" value={vName} onChange={(e) => setVName(e.target.value)} required />
            <input className="input" placeholder="Registration Number" value={vNumber} onChange={(e) => setVNumber(e.target.value)} />
            <select className="select" value={vCategory} onChange={(e) => setVCategory(e.target.value)}>
              <option value="School Bus">School Bus</option>
              <option value="Force Vehicle">Force Vehicle</option>
            </select>
            <select className="select" value={vFuelType} onChange={(e) => setVFuelType(e.target.value)}>
              <option value="DIESEL">DIESEL</option>
              <option value="PETROL">PETROL</option>
              <option value="CNG">CNG</option>
              <option value="ELECTRIC">ELECTRIC</option>
            </select>
            <input className="input" type="number" step="0.01" placeholder="Tank Capacity (L)" value={vTank} onChange={(e) => setVTank(e.target.value)} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={() => setShowVehModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Save</button>
            </div>
          </form>
        </div>
      )}

      {showDrvModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="card" style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 10 }} onSubmit={saveDriver}>
            <h3 style={{ margin: 0 }}>{editDrv ? 'Edit Driver' : 'Add Driver'}</h3>
            <input className="input" placeholder="Full Name" value={dName} onChange={(e) => setDName(e.target.value)} required />
            <input className="input" placeholder="Mobile Number (optional)" value={dMobile} onChange={(e) => setDMobile(e.target.value)} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={() => setShowDrvModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Save</button>
            </div>
          </form>
        </div>
      )}

      {assignVeh && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="card" style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 10 }} onSubmit={saveAssign}>
            <h3 style={{ margin: 0 }}>Assign Driver — {assignVeh.vehicle_name}</h3>
            <select className="select" value={selectedDriverId} onChange={(e) => setSelectedDriverId(e.target.value)}>
              <option value="">Unassigned</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>{d.full_name} ({d.driver_code})</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={() => setAssignVeh(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
