import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy — ProjectHub',
  description: 'Privacy Policy for ProjectHub Project Management & Gmail Workspace.',
};

export default function PrivacyPolicyPage() {
  return (
    <main
      style={{
        maxWidth: '820px',
        margin: '0 auto',
        padding: '2.5rem 1.25rem',
        lineHeight: 1.7,
        color: 'var(--text, #0f172a)',
      }}
    >
      <div style={{ marginBottom: '1.5rem' }}>
        <Link href="/login" style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}>
          ← Back to ProjectHub
        </Link>
      </div>

      <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '0.5rem' }}>Privacy Policy</h1>
      <p style={{ color: '#64748b', marginBottom: '2rem' }}>Last updated: December 2026</p>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>1. Information We Collect</h2>
        <p>
          When you sign in to ProjectHub using Google OAuth or Email &amp; Password, we collect your name, email
          address, and profile picture to create and manage your workspace account. If you connect your Gmail account,
          ProjectHub accesses your email messages, labels, and threads solely to display project-related communications,
          track pending approvals, and send replies on your behalf.
        </p>
      </section>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>2. How We Use Your Data &amp; Google API Limited Use</h2>
        <p>
          Your data is used strictly to provide project management, task tracking, client communication analytics, and
          email workflow features inside ProjectHub. We do not sell, rent, or share your personal data or Gmail
          contents with third parties for advertising or marketing. ProjectHub&apos;s use and transfer to any other app
          of information received from Google APIs will adhere to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noreferrer"
            style={{ color: '#2563eb' }}
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </section>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>3. Data Security</h2>
        <p>
          OAuth tokens and session credentials are encrypted using AES-256-GCM and stored securely. You can disconnect
          your Gmail account or revoke ProjectHub&apos;s access at any time from your Google Account permissions page.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>4. Contact</h2>
        <p>
          If you have any questions about this Privacy Policy or wish to request deletion of your account data, please
          contact the workspace administrator at{' '}
          <a href="mailto:sayak.m.digitalpiloto@gmail.com" style={{ color: '#2563eb' }}>
            sayak.m.digitalpiloto@gmail.com
          </a>
          .
        </p>
      </section>
    </main>
  );
}
