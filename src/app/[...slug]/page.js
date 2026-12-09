import Link from 'next/link';
import { ArrowLeft, Construction } from 'lucide-react';
import AppShell from '@/components/AppShell';
import { getServerSession } from '@/lib/session';

const MODULE_LABELS = {
  emails: 'Gmail Inbox & Sync',
  projects: 'Projects Management',
  'projects/compare': 'Project Comparison',
  clients: 'Clients Directory',
  tasks: 'Tasks & Approvals',
  reports: 'Reports & Export',
};

export default async function ModulePlaceholderPage({ params }) {
  const [{ slug = [] }, session] = await Promise.all([params, getServerSession()]);
  const pathKey = Array.isArray(slug) ? slug.join('/') : String(slug || '');
  const title = MODULE_LABELS[pathKey] || 'Workspace Module';

  return (
    <AppShell user={session}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">
            This module is planned for upcoming phases and was not yet built in the PHP version.
          </p>
        </div>
        <Link href="/" className="btn btn-primary">
          <ArrowLeft size={16} />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      <div className="card">
        <div className="card-body" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div
            className="kpi-icon indigo"
            style={{ margin: '0 auto 14px', width: 52, height: 52, borderRadius: 14 }}
          >
            <Construction size={24} />
          </div>
          <h2 className="card-title" style={{ marginBottom: 8 }}>
            {title} — Ready to Build Next
          </h2>
          <p className="page-subtitle" style={{ maxWidth: 520, margin: '0 auto 20px' }}>
            The core Dashboard Overview, Serverless API routes, and Environment Check have been
            migrated to Next.js for Vercel. You can build this module next using Next.js App Router
            and <code>/api/*</code> routes.
          </p>
          <div className="toolbar-actions" style={{ justifyContent: 'center' }}>
            <Link href="/" className="btn btn-primary">
              Go to Dashboard
            </Link>
            <Link href="/env-check" className="btn">
              Check Environment &amp; DB
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
