import { useEffect, useState } from 'react';
import { clearBenchmarkRuns } from '../platform/storage/labDb';

interface ProfileSummary {
  name: string;
  status: 'Baseline' | 'Proposed' | 'Experimental';
  notes: string;
}

const PROFILES: readonly ProfileSummary[] = [
  {
    name: 'QR Native',
    status: 'Baseline',
    notes: 'Standard QR Code carrying QDTP binary frames via a maintained QR library.',
  },
  {
    name: 'QD-Vision Mono',
    status: 'Proposed',
    notes: 'Custom QR-inspired monochrome matrix (1 bit/cell). Not ISO/IEC 18004 compliant.',
  },
  {
    name: 'QD-Vision Color4',
    status: 'Experimental',
    notes: 'Four-state color data cells (theoretical 2 bits/cell) with erasure marking.',
  },
  {
    name: 'QD-Vision Hybrid',
    status: 'Experimental',
    notes: 'Monochrome structural markers paired with four-state color data cells.',
  },
];

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DashboardPage() {
  const [storageUsage, setStorageUsage] = useState<number | undefined>(undefined);
  const [storageQuota, setStorageQuota] = useState<number | undefined>(undefined);
  const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

  async function refreshStorageEstimate() {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        setStorageUsage(est.usage);
        setStorageQuota(est.quota);
      } catch {
        // Ignore storage estimate errors
      }
    }
  }

  useEffect(() => {
    void refreshStorageEstimate();
  }, []);

  async function handleClearStorage() {
    await clearBenchmarkRuns();
    if (typeof indexedDB !== 'undefined') {
      indexedDB.deleteDatabase('qd-vision-transfers-db');
    }
    await refreshStorageEstimate();
    setCleanupMessage('Cleared saved benchmark runs and transfer chunk store.');
  }

  return (
    <div>
      <section className="panel" aria-labelledby="overview-heading">
        <h2 id="overview-heading">QD-Vision Lab Workbench</h2>
        <p className="muted">
          Offline-first optical data transfer research environment for QRDrop. No backend server is
          used for optical transfer; all file bytes and camera frames remain local.
        </p>
        <p className="muted">
          <strong>Current spec proposal:</strong> QDTP <code>0.1.0-proposal</code> &middot;
          QD-Vision <code>0.1.0-proposal</code> &middot; <strong>PWA:</strong> App-shell caching
          only (not part of the optical transfer path).
        </p>
      </section>

      <section className="panel" aria-labelledby="profiles-heading">
        <h3 id="profiles-heading">Optical Profiles</h3>
        <div className="grid-cards">
          {PROFILES.map((profile) => (
            <article key={profile.name} className="card">
              <h4 className="card-title">{profile.name}</h4>
              <span
                className={
                  profile.status === 'Baseline' ? 'badge badge-baseline' : 'badge badge-experimental'
                }
              >
                {profile.status}
              </span>
              <p className="muted">{profile.notes}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel" aria-labelledby="storage-heading">
        <h3 id="storage-heading">Local Storage &amp; Limitations</h3>
        <div className="diagnostics-grid" style={{ marginBottom: '0.75rem' }}>
          <div>
            <strong>Estimated Usage:</strong> {formatBytes(storageUsage)}
          </div>
          <div>
            <strong>Estimated Quota:</strong> {formatBytes(storageQuota)}
          </div>
        </div>
        <div className="actions-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              void handleClearStorage();
            }}
          >
            Clear Local Lab Storage
          </button>
        </div>
        {cleanupMessage && (
          <p className="muted" role="status" style={{ marginTop: '0.5rem' }}>
            {cleanupMessage}
          </p>
        )}
        <p className="muted" style={{ marginTop: '0.75rem' }}>
          <strong>Tested:</strong> Desktop Chromium (Playwright E2E &amp; Vitest software
          round-trips). <strong>Untested:</strong> Physical Android Chrome, iOS Safari, and
          real-world camera lighting/tilt experiments (<code>EXP-002</code>–<code>EXP-007</code>).
          Background scanning while a tab or PWA is suspended is not guaranteed.
        </p>
      </section>
    </div>
  );
}
