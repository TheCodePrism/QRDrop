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
  const [activeRouteId, setActiveRouteId] = useState<LabRouteId>('dashboard');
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

  function renderPage() {
    switch (activeRoute.id) {
      case 'dashboard':
        return <DashboardPage />;
      case 'transfer':
        return <TransferPage />;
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
          <h1 className="brand-title">QD-Vision Lab</h1>
          <span className="badge badge-experimental">v0.1.0-proposal · Experimental</span>
          <span
            className={isOnline ? 'badge badge-baseline' : 'badge badge-experimental'}
            role="status"
          >
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>
        </div>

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
      </header>

      <main className="app-main" id="main-content">
        {renderPage()}
      </main>

      <footer className="app-footer">
        QD-Vision is an experimental optical format (not ISO/IEC 18004 standard QR). Local-only
        processing.
      </footer>
    </div>
  );
}
