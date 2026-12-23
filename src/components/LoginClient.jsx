'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Layers, Mail, ServerCog, ShieldCheck } from 'lucide-react';

const ERROR_MESSAGES = {
  access_denied: 'Google sign-in was cancelled. Please grant access to continue.',
  invalid_state: 'Your login session expired or failed CSRF verification. Please try again.',
  missing_code: 'Google did not return an authorization code. Please try again.',
  oauth_not_configured: 'Google OAuth credentials are not configured yet.',
  oauth_failed: 'Google authentication failed while exchanging tokens.',
};

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function LoginClient({
  appName = 'ProjectHub',
  oauthConfigured = false,
  missingKeys = [],
  nextPath = '/',
  errorCode = '',
  errorDetail = '',
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('login');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loginHref = `/api/auth/google?mode=login&next=${encodeURIComponent(nextPath || '/')}`;
  const errorText = formError || (errorCode ? ERROR_MESSAGES[errorCode] || 'Authentication error occurred.' : '');

  async function handlePasswordAuth(e) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Authentication failed.');
        return;
      }
      window.location.href = nextPath || '/';
    } catch {
      setFormError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-icon">
            <Layers size={20} />
          </span>
          <div>
            <div className="auth-brand-name">{appName}</div>
            <div className="auth-brand-sub">Project Management &amp; Gmail Workspace</div>
          </div>
        </div>

        <h1 className="auth-title">Sign in to ProjectHub</h1>
        <p className="auth-subtitle">
          Sign in with your Email &amp; Password or Google account. Connect your Gmail inbox anytime
          inside Mail using a 16-character App Password (no Google warning popup).
        </p>

        {errorText && (
          <div className="auth-alert auth-alert-error" role="alert">
            <AlertCircle size={18} />
            <div>
              <strong>{errorText}</strong>
              {errorDetail ? <div className="auth-alert-detail">{errorDetail}</div> : null}
            </div>
          </div>
        )}

        {!oauthConfigured && (
          <div className="auth-alert auth-alert-warn">
            <ServerCog size={18} />
            <div>
              <strong>Google OAuth Setup Required</strong>
              <div className="auth-alert-detail">
                Add <code>{missingKeys.join(', ')}</code> in <code>.env.local</code> (or Vercel
                Settings) to enable Google Sign-In.
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handlePasswordAuth} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: '0.85rem' }}>
          <input
            type="email"
            required
            placeholder="Login ID (Email address)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text)',
              fontSize: '0.9rem',
            }}
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text)',
              fontSize: '0.9rem',
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%', padding: '0.65rem', fontWeight: 600 }}>
            {submitting ? 'Please wait...' : mode === 'register' ? 'Create Account' : 'Sign In'}
          </button>
          <div style={{ textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            {mode === 'login' ? (
              <>
                New user?{' '}
                <button type="button" onClick={() => { setMode('register'); setFormError(''); }} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}>
                  Create Account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button type="button" onClick={() => { setMode('login'); setFormError(''); }} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}>
                  Sign In
                </button>
              </>
            )}
          </div>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '0.65rem 0 0.85rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
          <span>or</span>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
        </div>

        {oauthConfigured ? (
          <a href={loginHref} className="google-signin-btn">
            <GoogleIcon />
            <span>Continue with Google / Gmail</span>
          </a>
        ) : (
          <button type="button" className="google-signin-btn disabled" disabled>
            <GoogleIcon />
            <span>Continue with Google / Gmail</span>
          </button>
        )}
      </div>
    </div>
  );
}
