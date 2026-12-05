import { useState } from 'react';
import { Lock, Eye, EyeOff, Info } from 'lucide-react';
import type { Lang } from '../types';
import { apiRequest, matchesOfflinePinDigest, saveCachedPinDigest, setPinUnlocked } from '../utils/api';
import { t } from '../utils/strings';
import { LegalModal } from './LegalModal';

interface Props {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  onUnlocked: () => void;
}

export function PinGate({ lang, onLangChange, onUnlocked }: Props) {
  const [pin, setPin] = useState('');
  const [obscure, setObscure] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = pin.trim();
    if (trimmed.length < 4) {
      setError(t(lang, 'enter_app_pin'));
      return;
    }
    setLoading(true);
    setError(null);
    let unlocked = false;
    try {
      await apiRequest('/auth/verify-app-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: trimmed }),
      });
      saveCachedPinDigest(trimmed);
      unlocked = true;
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403 || err?.status === 429) {
        setError(err.message || t(lang, 'invalid_pin'));
      } else if (matchesOfflinePinDigest(trimmed)) {
        unlocked = true;
      } else {
        setError(t(lang, 'invalid_pin'));
      }
    } finally {
      setLoading(false);
    }

    if (unlocked) {
      setPinUnlocked(true);
      onUnlocked();
    }
  }

  return (
    <div className="app-shell" style={{ justifyContent: 'center', padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <div className="lang-pill" style={{ background: 'var(--blue)' }}>
          <button className={lang === 'en' ? 'active' : ''} onClick={() => onLangChange('en')}>
            EN
          </button>
          <button className={lang === 'hi' ? 'active' : ''} onClick={() => onLangChange('hi')}>
            हिंदी
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 24, textAlign: 'center' }}>
        <img
          src="/school_logo.jpg"
          alt="School Logo"
          style={{
            width: 84,
            height: 84,
            borderRadius: '50%',
            objectFit: 'cover',
            border: '3px solid var(--yellow)',
            margin: '0 auto 12px',
            display: 'block',
          }}
        />
        <h2 style={{ margin: '0 0 4px', color: 'var(--blue)', fontSize: 20 }}>
          {t(lang, 'app_name')}
        </h2>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
          {t(lang, 'school_name')}
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 18 }}>
          {t(lang, 'pin_subtitle')}
        </div>

        <form onSubmit={handleSubmit} style={{ textAlign: 'left' }}>
          <label className="field-label">{t(lang, 'enter_app_pin')}</label>
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <input
              className="input"
              type={obscure ? 'password' : 'text'}
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••••"
              style={{ paddingRight: 44, letterSpacing: 4, fontWeight: 800, textAlign: 'center' }}
            />
            <button
              type="button"
              onClick={() => setObscure(!obscure)}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--muted)',
                cursor: 'pointer',
              }}
            >
              {obscure ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
          </div>

          {error && (
            <div className="banner-error" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}

          <button className="btn btn-primary" type="submit" disabled={loading}>
            <Lock size={17} />
            {loading ? '...' : t(lang, 'unlock_app')}
          </button>
        </form>

        <div
          style={{
            marginTop: 16,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#fffbeb',
            border: '1px solid var(--yellow)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            textAlign: 'left',
            fontSize: 12,
          }}
        >
          <Info size={16} color="var(--amber)" style={{ flexShrink: 0 }} />
          <span>Need PIN? Contact School Admin Office (Anshul Vidhya Mandir).</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginTop: 12, fontSize: 12 }}>
          <button
            type="button"
            onClick={() => setLegal('privacy')}
            style={{ border: 'none', background: 'transparent', color: 'var(--blue)', fontWeight: 700, cursor: 'pointer' }}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setLegal('terms')}
            style={{ border: 'none', background: 'transparent', color: 'var(--blue)', fontWeight: 700, cursor: 'pointer' }}
          >
            Terms & Conditions
          </button>
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>v1.0.1 (Web PWA)</div>
      </div>

      {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
    </div>
  );
}
