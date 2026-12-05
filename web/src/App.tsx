import { useCallback, useEffect, useState } from 'react';
import { AdminLogin } from './components/AdminLogin';
import { AdminShell } from './components/AdminShell';
import { FuelEntryForm } from './components/FuelEntryForm';
import { OfflineQueue } from './components/OfflineQueue';
import { PinGate } from './components/PinGate';
import { VehicleDashboard } from './components/VehicleDashboard';
import { VehicleHistory } from './components/VehicleHistory';
import type { BootstrapPayload, Lang, Vehicle } from './types';
import { getAdminToken, getOfflineQueue, isPinUnlocked, loadBootstrap } from './utils/api';
import { t } from './utils/strings';

type Screen =
  | { name: 'DASHBOARD' }
  | { name: 'FUEL_ENTRY'; vehicle: Vehicle }
  | { name: 'HISTORY'; vehicle: Vehicle }
  | { name: 'OFFLINE_QUEUE' }
  | { name: 'ADMIN_LOGIN' }
  | { name: 'ADMIN_SHELL' };

export function App() {
  const [lang, setLang] = useState<Lang>(() => {
    return localStorage.getItem('anshul_lang') === 'hi' ? 'hi' : 'en';
  });
  const [unlocked, setUnlocked] = useState<boolean>(() => isPinUnlocked());
  const [screen, setScreen] = useState<Screen>({ name: 'DASHBOARD' });
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState(() =>
    getOfflineQueue().filter((i) => i.syncStatus !== 'SYNCED_SUCCESSFULLY').length
  );

  function changeLang(next: Lang) {
    setLang(next);
    localStorage.setItem('anshul_lang', next);
  }

  const refreshQueueCount = useCallback(() => {
    setPendingCount(
      getOfflineQueue().filter((i) => i.syncStatus !== 'SYNCED_SUCCESSFULLY').length
    );
  }, []);

  const refreshBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadBootstrap();
      setBootstrap(res.data);
      setOffline(res.offline);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (unlocked) {
      void refreshBootstrap();
    }
  }, [unlocked, refreshBootstrap]);

  if (!unlocked) {
    return <PinGate lang={lang} onLangChange={changeLang} onUnlocked={() => setUnlocked(true)} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <img className="logo-img" src="/school_logo.jpg" alt="Logo" />
          <div className="topbar-title">{t(lang, 'app_name')}</div>
        </div>
        <div className="lang-pill">
          <button className={lang === 'en' ? 'active' : ''} onClick={() => changeLang('en')}>
            EN
          </button>
          <button className={lang === 'hi' ? 'active' : ''} onClick={() => changeLang('hi')}>
            हिंदी
          </button>
        </div>
      </header>

      {screen.name === 'DASHBOARD' && (
        <VehicleDashboard
          lang={lang}
          bootstrap={bootstrap}
          offline={offline}
          loading={loading}
          pendingCount={pendingCount}
          onRefresh={refreshBootstrap}
          onSelectVehicle={(v) => setScreen({ name: 'FUEL_ENTRY', vehicle: v })}
          onViewHistory={(v) => setScreen({ name: 'HISTORY', vehicle: v })}
          onOpenOfflineQueue={() => setScreen({ name: 'OFFLINE_QUEUE' })}
          onOpenAdmin={() =>
            setScreen(getAdminToken() ? { name: 'ADMIN_SHELL' } : { name: 'ADMIN_LOGIN' })
          }
        />
      )}

      {screen.name === 'FUEL_ENTRY' && (
        <FuelEntryForm
          lang={lang}
          vehicle={screen.vehicle}
          bootstrap={bootstrap}
          onBack={() => setScreen({ name: 'DASHBOARD' })}
          onSubmitted={() => {
            refreshQueueCount();
            void refreshBootstrap();
          }}
        />
      )}

      {screen.name === 'HISTORY' && (
        <VehicleHistory
          lang={lang}
          vehicle={screen.vehicle}
          onBack={() => setScreen({ name: 'DASHBOARD' })}
        />
      )}

      {screen.name === 'OFFLINE_QUEUE' && (
        <OfflineQueue
          lang={lang}
          onBack={() => setScreen({ name: 'DASHBOARD' })}
          onSynced={() => {
            refreshQueueCount();
            void refreshBootstrap();
          }}
        />
      )}

      {screen.name === 'ADMIN_LOGIN' && (
        <AdminLogin
          lang={lang}
          onBack={() => setScreen({ name: 'DASHBOARD' })}
          onSuccess={() => setScreen({ name: 'ADMIN_SHELL' })}
        />
      )}

      {screen.name === 'ADMIN_SHELL' && (
        <AdminShell
          lang={lang}
          bootstrap={bootstrap}
          onExitToDriver={() => setScreen({ name: 'DASHBOARD' })}
          onLockApp={() => {
            setUnlocked(false);
            setScreen({ name: 'DASHBOARD' });
          }}
          onRefreshBootstrap={() => void refreshBootstrap()}
        />
      )}
    </div>
  );
}
export default App;
