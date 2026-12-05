import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Vehicle } from '../types';
import { apiRequest } from '../utils/api';
import { formatIstDateInput, getIstNow } from '../utils/ist';

interface Props {
  vehicles: Vehicle[];
  onBack: () => void;
  onChanged: () => void;
}

export function AdminHolidaysTab({ vehicles, onBack, onChanged }: Props) {
  const [holidays, setHolidays] = useState<any[]>([]);
  const [startDate, setStartDate] = useState(() => formatIstDateInput(getIstNow()));
  const [endDate, setEndDate] = useState('');
  const [dayType, setDayType] = useState<'HOLIDAY' | 'WORKING_DAY'>('HOLIDAY');
  const [vehicleId, setVehicleId] = useState('');
  const [title, setTitle] = useState('');
  const [titleHi, setTitleHi] = useState('');
  const [blockDriverEntry, setBlockDriverEntry] = useState(true);

  async function load() {
    const list = await apiRequest<any[]>('/holidays', { auth: true });
    setHolidays(list);
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    await apiRequest('/holidays', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        holidayDate: startDate,
        ...(endDate ? { endDate } : {}),
        dayType,
        holidayCategory: dayType === 'WORKING_DAY' ? 'WEEKLY_OVERRIDE' : 'SPECIAL',
        ...(vehicleId ? { vehicleId } : {}),
        blockDriverEntry: dayType === 'WORKING_DAY' ? false : blockDriverEntry,
        title: title.trim(),
        ...(titleHi.trim() ? { titleHi: titleHi.trim() } : {}),
      }),
    });
    setTitle('');
    setTitleHi('');
    setEndDate('');
    await load();
    onChanged();
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onBack}>
        Back
      </button>

      <form className="card" style={{ display: 'grid', gap: 10 }} onSubmit={handleAdd}>
        <h4 style={{ margin: 0 }}>Add Holiday / Working-Day Override</h4>
        <div className="grid-2">
          <div>
            <label className="field-label">Start Date</label>
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          </div>
          <div>
            <label className="field-label">End Date (Optional Range)</label>
            <input className="input" type="date" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
        <div className="grid-2">
          <select className="select" value={dayType} onChange={(e) => setDayType(e.target.value as 'HOLIDAY' | 'WORKING_DAY')}>
            <option value="HOLIDAY">HOLIDAY (Non-Working)</option>
            <option value="WORKING_DAY">WORKING_DAY Override</option>
          </select>
          <select className="select" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
            <option value="">All Vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>{v.vehicle_name}</option>
            ))}
          </select>
        </div>
        <input className="input" placeholder="Title (English) *" value={title} onChange={(e) => setTitle(e.target.value)} required />
        <input className="input" placeholder="Title (Hindi, optional)" value={titleHi} onChange={(e) => setTitleHi(e.target.value)} />
        {dayType === 'HOLIDAY' && (
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
            <span>Block Driver Entry on Holiday</span>
            <input type="checkbox" checked={blockDriverEntry} onChange={(e) => setBlockDriverEntry(e.target.checked)} />
          </label>
        )}
        <button className="btn btn-primary btn-sm" type="submit">
          Save Calendar Entry
        </button>
      </form>

      {holidays.map((h) => (
        <div className="card" key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>{h.title}</strong> {h.title_hi ? `(${h.title_hi})` : ''}
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              {h.holidayDateDisplay} • {h.day_type} {h.vehicle_name ? `• ${h.vehicle_name}` : '• School-wide'}
            </div>
          </div>
          <button
            className="btn btn-danger btn-sm"
            onClick={async () => {
              await apiRequest(`/holidays/${h.id}`, { method: 'DELETE', auth: true });
              setHolidays((prev) => prev.filter((x) => x.id !== h.id));
              onChanged();
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
