import { X } from 'lucide-react';

interface Props {
  breakdown: any;
  onClose: () => void;
}

export function GapBreakdownModal({ breakdown, onClose }: Props) {
  if (!breakdown) return null;
  const excluded: any[] = Array.isArray(breakdown.excludedDates) ? breakdown.excludedDates : [];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        zIndex: 80,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 440, maxHeight: '85vh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0, color: 'var(--blue)' }}>Working-Day Gap Breakdown</h3>
          <button className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div style={{ fontSize: 13, display: 'grid', gap: 6 }}>
          <div>
            <strong>Period:</strong> {breakdown.previousDateDisplay} → {breakdown.currentDateDisplay}
          </div>
          <div>
            <strong>Total Calendar Days:</strong> {breakdown.totalCalendarDays}
          </div>
          <div>
            <strong>Sundays Excluded:</strong> {breakdown.sundaysCount}
          </div>
          <div>
            <strong>Holidays Excluded:</strong> {breakdown.otherHolidaysCount}
          </div>
          <div>
            <strong>Unique Non-Working Days:</strong> {breakdown.uniqueNonWorkingDays}
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--blue)', marginTop: 4 }}>
            Net Working-Day Gap: {breakdown.workingDayGap} Days
          </div>
        </div>
        {excluded.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <strong style={{ fontSize: 12, color: 'var(--muted)' }}>Excluded Dates</strong>
            <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
              {excluded.map((d, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 12,
                    padding: '6px 8px',
                    background: '#f8fafc',
                    borderRadius: 8,
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{d.dateDisplay}</span>
                  <span style={{ fontWeight: 700 }}>{d.reason}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
