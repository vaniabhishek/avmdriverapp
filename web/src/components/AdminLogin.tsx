import { useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import type { Lang } from '../types';
import { apiRequest, setAdminSession } from '../utils/api';
import { t } from '../utils/strings';

interface Props {
  lang: Lang;
  onBack: () => void;
  onSuccess: () => void;
}

export function AdminLogin({ lang, onBack, onSuccess }: Props) {
  const [username, setUsername] = useState('admin');
  const [accessKey, setAccessKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accessKey.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; admin: { username: string } }>('/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), accessKey: accessKey.trim() }),
      });
      setAdminSession(res.token, res.admin?.username || username.trim());
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onBack}>
        <ArrowLeft size={16} /> {t(lang, 'driver_mode')}
      </button>

      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <ShieldCheck size={28} color="var(--blue)" />
          <div>
            <h3 style={{ margin: 0, color: 'var(--blue)' }}>{t(lang, 'admin_login')}</h3>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t(lang, 'admin_access')}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <div>
            <label className="field-label">Username</label>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="field-label">{t(lang, 'admin_access_key')}</label>
            <input
              className="input"
              type="password"
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value)}
              required
            />
          </div>

          {error && <div className="banner-error">{error}</div>}

          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? '...' : t(lang, 'login_admin_btn')}
          </button>
        </form>
      </div>
    </div>
  );
}
