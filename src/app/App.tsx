import { useEffect, useState } from 'react';
import { LAB_ROUTES, type LabRouteId } from './navigation';
import { DashboardPage } from '../pages/DashboardPage';
import { TransferPage } from '../pages/TransferPage';
import { GeneratorPage } from '../pages/GeneratorPage';
import { DecoderPage } from '../pages/DecoderPage';
import { CameraLabPage } from '../pages/CameraLabPage';
import { CalibrationPage } from '../pages/CalibrationPage';
import { BenchmarkPage } from '../pages/BenchmarkPage';
import { ExperimentsPage } from '../pages/ExperimentsPage';
import { StagePlaceholderPage } from '../pages/StagePlaceholderPage';

export function App() {
  const [showLabTools, setShowLabTools] = useState(false);
  const [activeRouteId, setActiveRouteId] = useState<LabRouteId>('transfer');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const activeRoute = LAB_ROUTES.find((route) => route.id === activeRouteId) ?? LAB_ROUTES[0]!;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  function handleToggleLabTools() {
    setShowLabTools((prev) => {
      const next = !prev;
      if (!next) {
        setActiveRouteId('transfer');
      }
      return next;
    });
  }

  function renderPage() {
    if (!showLabTools || activeRoute.id === 'transfer') {
      return <TransferPage />;
    }
    switch (activeRoute.id) {
      case 'dashboard':
        return <DashboardPage />;
      case 'generator':
        return <GeneratorPage />;
      case 'decoder':
        return <DecoderPage />;
      case 'camera-lab':
        return <CameraLabPage />;
      case 'calibration':
        return <CalibrationPage />;
      case 'benchmark':
        return <BenchmarkPage />;
      case 'experiments':
        return <ExperimentsPage />;
      default:
        return <StagePlaceholderPage route={activeRoute} />;
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <h1 className="brand-title">QRDrop</h1>
          <span
            className={isOnline ? 'badge badge-baseline' : 'badge badge-experimental'}
            role="status"
          >
            {isOnline ? 'Ready · Local-Only' : 'Offline Mode'}
          </span>
        </div>

        <div className="actions-row">
          {showLabTools && (
            <nav aria-label="Primary">
              <ul className="nav-list">
                {LAB_ROUTES.map((route) => (
                  <li key={route.id}>
                    <button
                      type="button"
                      className="nav-button"
                      aria-current={route.id === activeRouteId ? 'page' : undefined}
                      onClick={() => setActiveRouteId(route.id)}
                    >
                      {route.label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <button
            type="button"
            className="btn-secondary"
            aria-pressed={showLabTools}
            onClick={handleToggleLabTools}
          >
            {showLabTools ? 'Back to Transfer' : 'Lab Tools'}
          </button>
        </div>
      </header>

      <main className="app-main" id="main-content">
        {renderPage()}
      </main>

      <footer className="app-footer">
        Direct screen-to-camera file transfer · No servers · SHA-256 verified ·{' '}
        {showLabTools ? 'Lab Mode Active' : 'QD-Vision Experimental Engine'}
      </footer>
    </div>
  );
}
