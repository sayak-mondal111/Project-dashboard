'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, RefreshCw, ServerCog } from 'lucide-react';
import AppShell from './AppShell';

export default function EnvCheckClient({ initialHealth, user = null }) {
  const [health, setHealth] = useState(initialHealth);
  const [refreshing, setRefreshing] = useState(false);

  const recheck = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        setHealth(await res.json());
      }
    } catch (err) {
      console.error('Failed to refresh health:', err);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <AppShell user={user} dbConnected={health.db.connected}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{health.appName} — Vercel &amp; Cloud Environment Check</h1>
          <p className="page-subtitle">
            Verifies Next.js runtime, Serverless API routes, environment variables, and cloud database connectivity.
          </p>
        </div>

        <div className="toolbar-actions">
          <button type="button" className="btn" onClick={recheck} disabled={refreshing}>
            <RefreshCw size={16} />
            <span>{refreshing ? 'Checking...' : 'Re-run Checks'}</span>
          </button>
          <Link href="/" className="btn btn-primary">
            <span>Open Dashboard</span>
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>

      <div className={`info-banner ${health.allCorePassed ? 'ok' : 'fail'}`}>
        <div className="info-banner-left">
          <ServerCog size={18} />
          <span>
            {health.allCorePassed
              ? 'All runtime & cloud database checks passed! Ready for Vercel production.'
              : 'Runtime is live on Next.js, but the cloud database is not ready yet. Review the checks below.'}
          </span>
        </div>
        <span className={`badge ${health.allCorePassed ? 'badge-success' : 'badge-warning'}`}>
          {health.allCorePassed ? 'READY' : 'SETUP NEEDED'}
        </span>
      </div>

      <div className="env-stack">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">1. Runtime &amp; Cloud Database</h2>
              <p className="card-subtitle">Node.js runtime, Vercel environment, and SQL schema check</p>
            </div>
          </div>
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Detected</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Node.js Runtime (18+ recommended)</td>
                  <td>
                    <code>{health.nodeVersion}</code>
                  </td>
                  <td>
                    <span className="badge badge-success">PASS</span>
                  </td>
                </tr>
                <tr>
                  <td>Deployment Environment</td>
                  <td>
                    <code>
                      {health.environment} ({health.isVercel ? `Vercel / ${health.region}` : 'Local'})
                    </code>
                  </td>
                  <td>
                    <span className="badge badge-success">PASS</span>
                  </td>
                </tr>
                <tr>
                  <td>Cloud Database ({health.db.dialect || 'Not Configured'})</td>
                  <td>
                    <code>{health.db.tableCount} / 12 tables</code>
                    {health.db.error ? (
                      <div style={{ marginTop: 4, fontSize: '0.78rem', color: 'var(--danger)' }}>
                        {health.db.error}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {health.db.connected && health.db.ready ? (
                      <span className="badge badge-success">CONNECTED</span>
                    ) : health.db.connected ? (
                      <span className="badge badge-warning">SCHEMA INCOMPLETE</span>
                    ) : (
                      <span className="badge badge-danger">NOT READY</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">2. Environment Variables</h2>
              <p className="card-subtitle">Configure these in .env.local or Vercel Project Settings</p>
            </div>
          </div>
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Variable</th>
                  <th>Purpose</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {health.envChecks.map((item) => (
                  <tr key={item.key}>
                    <td>
                      <code>{item.key}</code>
                    </td>
                    <td>{item.purpose}</td>
                    <td>
                      <span className={`badge ${item.present ? 'badge-success' : 'badge-warning'}`}>
                        {item.present ? 'SET' : 'MISSING'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">3. Serverless API Routes &amp; App Pages</h2>
              <p className="card-subtitle">Active Next.js App Router endpoints</p>
            </div>
          </div>
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Route</th>
                  <th>Type</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {health.apiRoutes.map((route) => (
                  <tr key={route.path}>
                    <td>
                      <code>{route.path}</code>
                    </td>
                    <td>Serverless API Route</td>
                    <td>
                      <span className="badge badge-success">{route.status}</span>
                    </td>
                  </tr>
                ))}
                {health.pages.map((page) => (
                  <tr key={page.path}>
                    <td>
                      <Link href={page.path}>
                        <code>{page.path}</code>
                      </Link>
                    </td>
                    <td>{page.label}</td>
                    <td>
                      <span className="badge badge-success">{page.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
