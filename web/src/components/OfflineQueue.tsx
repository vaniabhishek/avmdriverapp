import { useState } from 'react';
import { ArrowLeft, RefreshCw, Trash2 } from 'lucide-react';
import type { Lang, OfflineFuelRecord } from '../types';
import { getOfflineQueue, saveOfflineQueue, syncAllOfflineEntries } from '../utils/api';
import { formatInr, formatNum } from '../utils/ist';
import { t } from '../utils/strings';

interface Props {
  lang: Lang;
  onBack: () => void;
  onSynced: () => void;
}

export function OfflineQueue({ lang, onBack, onSynced }: Props) {
  const [items, setItems] = useState<OfflineFuelRecord[]>(() => getOfflineQueue());
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleSync() {
    setSyncing(true);
    setMsg(null);
    try {
      const count = await syncAllOfflineEntries();
      setItems(getOfflineQueue());
      setMsg(`Synced ${count} entry(ies).`);
      onSynced();
    } finally {
      setSyncing(false);
    }
  }

  function clearSynced() {
    const remaining = items.filter((i) => i.syncStatus !== 'SYNCED_SUCCESSFULLY');
    saveOfflineQueue(remaining);
    setItems(remaining);
    onSynced();
  }

  return (
    <div className="page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="btn btn-outline btn-sm" onClick={onBack}>
          <ArrowLeft size={16} /> {t(lang, 'vehicle_dashboard')}
        </button>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline btn-sm" onClick={clearSynced}>
            <Trash2 size={14} /> Clear Synced
          </button>
          <button className="btn btn-primary btn-sm" style={{ width: 'auto' }} onClick={handleSync} disabled={syncing}>
            <RefreshCw size={14} /> {t(lang, 'sync_now')}
          </button>
        </div>
      </div>

      {msg && <div className="banner-warn">{msg}</div>}

      {items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
          {t(lang, 'no_offline_entries')}
        </div>
      ) : (
        items.map((item) => (
          <div className="card" key={item.clientTransactionId}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{item.vehicleName}</strong>
              <span
                className={`badge ${
                  item.syncStatus === 'SYNCED_SUCCESSFULLY'
                    ? 'badge-green'
                    : item.syncStatus === 'SYNC_FAILED'
                      ? 'badge-red'
                      : 'badge-amber'
                }`}
              >
                {item.syncStatus}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
              {item.driverName} • {item.fuelDateDisplay} {item.fuelTimeDisplay}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>
              {item.odometerKm !== null ? `${formatNum(item.odometerKm)} km` : t(lang, 'not_entered')} •{' '}
              {item.fuelQuantityLitres.toFixed(2)} L • {formatInr(item.fuelAmountInr)}
            </div>
            {item.lastError && item.syncStatus !== 'SYNCED_SUCCESSFULLY' && (
              <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 4 }}>{item.lastError}</div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
