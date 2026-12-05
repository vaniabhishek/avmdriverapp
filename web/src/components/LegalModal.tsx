import { X } from 'lucide-react';

interface Props {
  type: 'privacy' | 'terms';
  onClose: () => void;
}

const LEGAL_BASE = 'https://vaniabhishek.github.io/anshul-drive-legal';

export function LegalModal({ type, onClose }: Props) {
  const isPrivacy = type === 'privacy';
  const publicUrl = isPrivacy ? `${LEGAL_BASE}/privacy-policy.html` : `${LEGAL_BASE}/terms.html`;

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
        style={{ width: '100%', maxWidth: 480, maxHeight: '85vh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0, color: 'var(--blue)' }}>
            {isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'}
          </h3>
          <button className="btn btn-outline btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
          Anshul – Drive App • Anshul Vidhya Mandir Higher Secondary School
          <br />
          C.S. Azad Nagar, Bhabra, Dist. Alirajpur (M.P.) • Email: anshulbhabra@gmail.com
        </div>
        <div style={{ fontSize: 11, marginTop: 6 }}>
          <a href={publicUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)', fontWeight: 700 }}>
            {publicUrl}
          </a>
        </div>
        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '12px 0' }} />
        {isPrivacy ? (
          <div style={{ fontSize: 13, lineHeight: 1.55, display: 'grid', gap: 8 }}>
            <div>• Internal school fleet & fuel management app for Anshul Vidhya Mandir.</div>
            <div>
              • Stores assigned vehicle/driver info, odometer readings, fuel litres, amount (₹), date/time (IST),
              working-day gap metrics, and uploaded fuel receipt photos.
            </div>
            <div>• Data is strictly used for school transport operations and never sold or shared for ads.</div>
          </div>
        ) : (
          <div style={{ fontSize: 13, lineHeight: 1.55, display: 'grid', gap: 8 }}>
            <div>• Authorized for Anshul Vidhya Mandir drivers and transport administrators only.</div>
            <div>• Drivers must submit accurate odometer readings, fuel litres, amount (₹), and genuine receipts.</div>
            <div>• Anomalies and audit trails are logged for school administrative review.</div>
          </div>
        )}
      </div>
    </div>
  );
}
