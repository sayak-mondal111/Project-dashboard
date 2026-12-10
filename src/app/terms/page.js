import Link from 'next/link';

export const metadata = {
  title: 'Terms & Conditions — ProjectHub',
  description: 'Terms and Conditions for ProjectHub Project Management & Gmail Workspace.',
};

export default function TermsPage() {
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

      <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '0.5rem' }}>Terms &amp; Conditions</h1>
      <p style={{ color: '#64748b', marginBottom: '2rem' }}>Last updated: December 2026</p>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>1. Acceptance of Terms</h2>
        <p>
          By accessing or using ProjectHub, you agree to be bound by these Terms &amp; Conditions. If you do not agree
          with any part of these terms, please do not use the service.
        </p>
      </section>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>2. Use of Service &amp; Gmail Integration</h2>
        <p>
          ProjectHub provides project management, task tracking, and optional Gmail workspace integration. You are
          responsible for maintaining the confidentiality of your login credentials and for all activities that occur
          under your account.
        </p>
      </section>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>3. Data &amp; Privacy</h2>
        <p>
          Your use of ProjectHub is also governed by our{' '}
          <Link href="/privacy" style={{ color: '#2563eb' }}>
            Privacy Policy
          </Link>
          . We only access your Gmail data to provide the project communication and workflow features you authorize.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.4rem' }}>4. Contact</h2>
        <p>
          For questions regarding these Terms, contact{' '}
          <a href="mailto:sayak.m.digitalpiloto@gmail.com" style={{ color: '#2563eb' }}>
            sayak.m.digitalpiloto@gmail.com
          </a>
          .
        </p>
      </section>
    </main>
  );
}
