import { decryptPayload, decryptSecret, encryptPayload, encryptSecret } from './crypto';
import { getDbConfig, query } from './db';
import { revokeNylasGrant } from './nylas';

export const GOOGLE_LOGIN_SCOPES = ['openid', 'email', 'profile'];

export const GOOGLE_GMAIL_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
];

export const GOOGLE_OAUTH_SCOPES = GOOGLE_GMAIL_SCOPES;
export const IMAP_SCOPE_MARKER = 'imap_smtp';
export const NYLAS_SCOPE_MARKER = 'nylas';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

/**
 * Reads Google OAuth 2.0 configuration from environment variables.
 */
export function getGoogleOAuthConfig(requestOrigin = '') {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const configuredRedirect = process.env.GOOGLE_REDIRECT_URI?.trim() || '';
  const fallbackRedirect = requestOrigin ? `${requestOrigin}/api/auth/google/callback` : '';
  const redirectUri = configuredRedirect || fallbackRedirect;

  const missingKeys = [];
  if (!clientId) missingKeys.push('GOOGLE_CLIENT_ID');
  if (!clientSecret) missingKeys.push('GOOGLE_CLIENT_SECRET');

  return {
    configured: Boolean(clientId && clientSecret && redirectUri),
    clientId,
    clientSecret,
    redirectUri,
    missingKeys,
  };
}

/**
 * Builds the Google OAuth 2.0 authorization URL with PKCE.
 * - mode='login': basic non-sensitive scopes only (openid, email, profile) -> no "unverified app" Gmail warning!
 * - mode='connect': full Gmail scopes with offline access for OAuth inbox access.
 */
export function buildGoogleAuthUrl({
  clientId,
  redirectUri,
  state,
  codeChallenge,
  mode = 'login',
  loginHint = '',
}) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_GMAIL_SCOPES.join(' '),
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent select_account',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  if (loginHint) {
    params.set('login_hint', loginHint);
  }

  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

/**
 * Exchanges an authorization code and PKCE verifier for Google OAuth tokens.
 */
export async function exchangeCodeForTokens({
  code,
  codeVerifier,
  clientId,
  clientSecret,
  redirectUri,
}) {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  });

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    cache: 'no-store',
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    const reason = data.error_description || data.error || 'Token exchange failed';
    throw new Error(reason);
  }
  return data;
}

/**
 * Fetches the authenticated Google user's OpenID Connect profile.
 */
export async function fetchGoogleUserProfile(accessToken) {
  const res = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });

  const data = await res.json();
  if (!res.ok || !data.email) {
    throw new Error(data.error_description || 'Failed to fetch Google user profile');
  }
  return data;
}

function toSqlTimestamp(date) {
  if (!date) return null;
  const iso = date.toISOString();
  const config = getDbConfig();
  if (config.dialect === 'mysql') {
    return iso.slice(0, 19).replace('T', ' ');
  }
  return iso;
}

function hasGmailScope(scopeString = '') {
  return /gmail\.(readonly|modify|send)/i.test(String(scopeString || ''));
}

/**
 * Upserts the user and (only when Gmail scopes were explicitly granted in mode='connect')
 * stores encrypted Gmail OAuth tokens in connected_accounts.
 * When mode='login', any existing IMAP/SMTP or OAuth connection is preserved intact.
 */
export async function persistGoogleLogin({ profile, tokens, existingUserId = null, mode = 'login' }) {
  const email = String(profile.email).trim().toLowerCase();
  const displayName = (profile.name || email.split('@')[0] || 'Google User').slice(0, 120);
  const expiresAt = tokens.expires_in
    ? new Date(Date.now() + Number(tokens.expires_in) * 1000)
    : null;
  const grantedScopes = tokens.scope || GOOGLE_GMAIL_SCOPES.join(' ');
  const shouldStoreGmailTokens = hasGmailScope(grantedScopes);

  const dbConfig = getDbConfig();
  if (!dbConfig.configured) {
    let fallbackTokenPayload = null;
    if (shouldStoreGmailTokens) {
      fallbackTokenPayload = await encryptPayload({
        connectionType: 'oauth',
        gmailAddress: email,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || null,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        scopes: grantedScopes,
      });
    }

    return {
      persistedToDb: false,
      fallbackTokenCookie: fallbackTokenPayload,
      user: {
        userId: null,
        email,
        name: displayName,
        role: 'admin',
        picture: profile.picture || null,
        gmailConnected: shouldStoreGmailTokens,
        gmailAddress: shouldStoreGmailTokens ? email : null,
      },
    };
  }

  let userRow = null;
  if (mode === 'connect' && existingUserId) {
    const existingRows = await query(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [existingUserId]
    );
    userRow = existingRows[0] || null;
  }

  if (!userRow) {
    const byEmail = await query(
      'SELECT id, name, email, role, is_active FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    userRow = byEmail[0] || null;
  }

  if (userRow) {
    if (Number(userRow.is_active) === 0) {
      throw new Error('This account has been deactivated by an administrator.');
    }
    await query(
      'UPDATE users SET name = ?, last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [displayName, userRow.id]
    );
  } else {
    const oauthMarker = `google_oauth:${profile.sub || email}`;
    await query(
      'INSERT INTO users (name, email, password_hash, role, is_active, last_login_at) VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)',
      [displayName, email, oauthMarker, 'admin']
    );
    const createdRows = await query(
      'SELECT id, name, email, role, is_active FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    userRow = createdRows[0];
  }

  let gmailConnected = false;
  let connectedEmail = null;

  if (shouldStoreGmailTokens) {
    const encryptedAccess = await encryptSecret(tokens.access_token);
    const encryptedRefresh = tokens.refresh_token ? await encryptSecret(tokens.refresh_token) : null;
    const expiresAtSql = toSqlTimestamp(expiresAt);

    const existingAcctRows = await query(
      'SELECT id, encrypted_refresh_token FROM connected_accounts WHERE user_id = ? AND gmail_address = ? LIMIT 1',
      [userRow.id, email]
    );

    if (existingAcctRows[0]) {
      const refreshToStore = encryptedRefresh || existingAcctRows[0].encrypted_refresh_token;
      await query(
        `UPDATE connected_accounts
         SET encrypted_access_token = ?,
             encrypted_refresh_token = ?,
             token_expires_at = ?,
             scopes = ?,
             status = 'connected',
             last_error = NULL,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [encryptedAccess, refreshToStore, expiresAtSql, grantedScopes, existingAcctRows[0].id]
      );
    } else {
      await query(
        `INSERT INTO connected_accounts
          (user_id, gmail_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, scopes, status)
         VALUES (?, ?, ?, ?, ?, ?, 'connected')`,
        [userRow.id, email, encryptedAccess, encryptedRefresh, expiresAtSql, grantedScopes]
      );
    }

    gmailConnected = true;
    connectedEmail = email;
  } else {
    // Preserve any existing Gmail connection (App Password IMAP/SMTP or OAuth)
    const activeAccts = await query(
      `SELECT gmail_address, status FROM connected_accounts
       WHERE user_id = ? AND status = 'connected'
       ORDER BY updated_at DESC LIMIT 1`,
      [userRow.id]
    );
    if (activeAccts[0]) {
      gmailConnected = true;
      connectedEmail = activeAccts[0].gmail_address;
    }
  }

  try {
    await query(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
      [
        userRow.id,
        shouldStoreGmailTokens ? 'gmail_connected' : 'google_login',
        'connected_account',
        userRow.id,
        shouldStoreGmailTokens
          ? `Connected Gmail account via OAuth: ${email}`
          : `Signed in with Google profile: ${email}`,
      ]
    );
  } catch {
    // Non-fatal audit logging failure
  }

  return {
    persistedToDb: true,
    fallbackTokenCookie: null,
    user: {
      userId: userRow.id,
      email: userRow.email,
      name: displayName,
      role: userRow.role || 'admin',
      picture: profile.picture || null,
      gmailConnected,
      gmailAddress: connectedEmail,
    },
  };
}

/**
 * Encrypts and stores a Gmail App Password (IMAP/SMTP) connection in connected_accounts
 * (or returns an encrypted cookie fallback when no DB is configured).
 */
export async function persistGmailAppPassword({ session, gmailAddress, appPassword }) {
  const email = String(gmailAddress || '').trim().toLowerCase();
  const cleanPass = String(appPassword || '').replace(/\s+/g, '').trim();

  const dbConfig = getDbConfig();
  if (!dbConfig.configured || !session?.userId) {
    const fallbackTokenPayload = await encryptPayload({
      connectionType: 'imap_smtp',
      gmailAddress: email,
      appPassword: cleanPass,
      scopes: IMAP_SCOPE_MARKER,
    });
    return { persistedToDb: false, fallbackTokenCookie: fallbackTokenPayload, gmailAddress: email };
  }

  const encryptedPass = await encryptSecret(cleanPass);
  const existingRows = await query(
    'SELECT id FROM connected_accounts WHERE user_id = ? AND gmail_address = ? LIMIT 1',
    [session.userId, email]
  );

  if (existingRows[0]) {
    await query(
      `UPDATE connected_accounts
       SET encrypted_access_token = ?,
           encrypted_refresh_token = NULL,
           token_expires_at = NULL,
           scopes = ?,
           status = 'connected',
           last_error = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [encryptedPass, IMAP_SCOPE_MARKER, existingRows[0].id]
    );
  } else {
    await query(
      `INSERT INTO connected_accounts
        (user_id, gmail_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, scopes, status)
       VALUES (?, ?, ?, NULL, NULL, ?, 'connected')`,
      [session.userId, email, encryptedPass, IMAP_SCOPE_MARKER]
    );
  }

  try {
    await query(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
      [session.userId, 'gmail_connected_imap', 'connected_account', session.userId, `Connected Gmail via App Password: ${email}`]
    );
  } catch {
    // Non-fatal
  }

  return { persistedToDb: true, fallbackTokenCookie: null, gmailAddress: email };
}

/**
 * Encrypts and stores a Nylas v3 grant_id in connected_accounts (or cookie fallback).
 */
export async function persistNylasGrant({ session, grantId, email }) {
  const cleanEmail = String(email || session?.email || '').trim().toLowerCase();
  const cleanGrant = String(grantId || '').trim();
  if (!cleanGrant) throw new Error('Missing Nylas grant ID.');

  const dbConfig = getDbConfig();
  if (!dbConfig.configured || !session?.userId) {
    const fallbackTokenPayload = await encryptPayload({
      connectionType: 'nylas',
      gmailAddress: cleanEmail,
      grantId: cleanGrant,
      scopes: NYLAS_SCOPE_MARKER,
    });
    return { persistedToDb: false, fallbackTokenCookie: fallbackTokenPayload, gmailAddress: cleanEmail };
  }

  const encryptedGrant = await encryptSecret(cleanGrant);
  const existingRows = await query(
    'SELECT id FROM connected_accounts WHERE user_id = ? AND gmail_address = ? LIMIT 1',
    [session.userId, cleanEmail]
  );

  if (existingRows[0]) {
    await query(
      `UPDATE connected_accounts
       SET encrypted_access_token = ?,
           encrypted_refresh_token = NULL,
           token_expires_at = NULL,
           scopes = ?,
           status = 'connected',
           last_error = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [encryptedGrant, NYLAS_SCOPE_MARKER, existingRows[0].id]
    );
  } else {
    await query(
      `INSERT INTO connected_accounts
        (user_id, gmail_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, scopes, status)
       VALUES (?, ?, ?, NULL, NULL, ?, 'connected')`,
      [session.userId, cleanEmail, encryptedGrant, NYLAS_SCOPE_MARKER]
    );
  }

  try {
    await query(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
      [session.userId, 'gmail_connected_nylas', 'connected_account', session.userId, `Connected Gmail via Nylas: ${cleanEmail}`]
    );
  } catch {
    // Non-fatal
  }

  return { persistedToDb: true, fallbackTokenCookie: null, gmailAddress: cleanEmail };
}

/**
 * Fetches current Gmail connection metadata for a signed-in user (never exposes raw tokens/passwords).
 */
export async function getGmailConnectionSummary(session, fallbackTokenCookie = null) {
  if (!session) {
    return {
      connected: false,
      connectionType: null,
      gmailAddress: null,
      status: 'disconnected',
      scopes: [],
      tokenExpiresAt: null,
      lastSyncedAt: null,
      storageMode: getDbConfig().configured ? 'database' : 'cookie',
    };
  }

  const dbConfig = getDbConfig();
  if (dbConfig.configured && session.userId) {
    try {
      const rows = await query(
        `SELECT gmail_address, status, scopes, token_expires_at, last_synced_at, last_error
         FROM connected_accounts
         WHERE user_id = ?
         ORDER BY updated_at DESC
         LIMIT 1`,
        [session.userId]
      );
      const acct = rows[0];
      if (acct) {
        const scopeStr = String(acct.scopes || '').trim();
        const isImap = scopeStr === IMAP_SCOPE_MARKER;
        const isNylas = scopeStr === NYLAS_SCOPE_MARKER;
        return {
          connected: acct.status === 'connected',
          connectionType:
            acct.status === 'connected' ? (isNylas ? 'nylas' : isImap ? 'imap_smtp' : 'oauth') : null,
          gmailAddress: acct.gmail_address,
          status: acct.status,
          scopes: acct.scopes ? acct.scopes.split(/\s+/).filter(Boolean) : [],
          tokenExpiresAt: acct.token_expires_at,
          lastSyncedAt: acct.last_synced_at,
          lastError: acct.last_error || null,
          storageMode: 'database',
        };
      }
    } catch (err) {
      return {
        connected: false,
        connectionType: null,
        gmailAddress: session.gmailAddress || session.email,
        status: 'disconnected',
        scopes: [],
        tokenExpiresAt: null,
        lastSyncedAt: null,
        lastError: err.message,
        storageMode: 'database',
      };
    }
  }

  if (fallbackTokenCookie) {
    const parsed = await decryptPayload(fallbackTokenCookie);
    if (parsed?.gmailAddress && parsed?.grantId) {
      return {
        connected: true,
        connectionType: 'nylas',
        gmailAddress: parsed.gmailAddress,
        status: 'connected',
        scopes: [NYLAS_SCOPE_MARKER],
        tokenExpiresAt: null,
        lastSyncedAt: null,
        lastError: null,
        storageMode: 'cookie',
      };
    }
    if (parsed?.gmailAddress && parsed?.appPassword) {
      return {
        connected: true,
        connectionType: 'imap_smtp',
        gmailAddress: parsed.gmailAddress,
        status: 'connected',
        scopes: [IMAP_SCOPE_MARKER],
        tokenExpiresAt: null,
        lastSyncedAt: null,
        lastError: null,
        storageMode: 'cookie',
      };
    }
    if (parsed?.gmailAddress && parsed?.accessToken) {
      return {
        connected: true,
        connectionType: 'oauth',
        gmailAddress: parsed.gmailAddress,
        status: 'connected',
        scopes: parsed.scopes ? String(parsed.scopes).split(/\s+/).filter(Boolean) : [],
        tokenExpiresAt: parsed.expiresAt || null,
        lastSyncedAt: null,
        lastError: null,
        storageMode: 'cookie',
      };
    }
  }

  return {
    connected: false,
    connectionType: null,
    gmailAddress: session.gmailAddress || null,
    status: 'disconnected',
    scopes: [],
    tokenExpiresAt: null,
    lastSyncedAt: null,
    storageMode: dbConfig.configured ? 'database' : 'cookie',
  };
}

async function refreshGoogleAccessToken(refreshToken) {
  const { clientId, clientSecret } = getGoogleOAuthConfig();
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth client credentials are not configured.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    cache: 'no-store',
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    const err = new Error(data.error_description || data.error || 'Failed to refresh Gmail token');
    err.oauthError = data.error || null;
    throw err;
  }
  return data;
}

/**
 * Returns active Gmail connection credentials for either IMAP/SMTP App Password or Google OAuth.
 */
export async function getGmailConnectionCredentials(session, fallbackTokenCookie = null) {
  if (!session) {
    throw new Error('Authentication required.');
  }

  const dbConfig = getDbConfig();
  if (dbConfig.configured && session.userId) {
    const rows = await query(
      `SELECT id, gmail_address, encrypted_access_token, encrypted_refresh_token, token_expires_at, scopes, status
       FROM connected_accounts
       WHERE user_id = ? AND status = 'connected'
       ORDER BY updated_at DESC
       LIMIT 1`,
      [session.userId]
    );
    const acct = rows[0];
    if (!acct) {
      throw new Error('No connected Gmail account found.');
    }

    if (String(acct.scopes || '').trim() === NYLAS_SCOPE_MARKER) {
      const grantId = await decryptSecret(acct.encrypted_access_token);
      if (!grantId) {
        throw new Error('Stored Nylas grant could not be decrypted. Please reconnect Gmail.');
      }
      return {
        mode: 'nylas',
        grantId,
        gmailAddress: acct.gmail_address,
        appPassword: null,
        accessToken: null,
        updatedFallbackCookie: null,
      };
    }

    if (String(acct.scopes || '').trim() === IMAP_SCOPE_MARKER) {
      const appPassword = await decryptSecret(acct.encrypted_access_token);
      if (!appPassword) {
        throw new Error('Stored Gmail App Password could not be decrypted. Please reconnect Gmail.');
      }
      return {
        mode: 'imap',
        gmailAddress: acct.gmail_address,
        appPassword,
        accessToken: null,
        updatedFallbackCookie: null,
      };
    }

    const accessToken = await decryptSecret(acct.encrypted_access_token);
    const refreshToken = await decryptSecret(acct.encrypted_refresh_token);
    const expiresAtMs = acct.token_expires_at ? new Date(acct.token_expires_at).getTime() : 0;
    const needsRefresh = !accessToken || (expiresAtMs && expiresAtMs - Date.now() < 60_000);

    if (!needsRefresh && accessToken) {
      return {
        mode: 'oauth',
        accessToken,
        appPassword: null,
        gmailAddress: acct.gmail_address,
        updatedFallbackCookie: null,
      };
    }

    if (!refreshToken) {
      throw new Error('Gmail session expired and no refresh token is stored. Please reconnect Gmail.');
    }

    try {
      const refreshed = await refreshGoogleAccessToken(refreshToken);
      const newEncryptedAccess = await encryptSecret(refreshed.access_token);
      const newExpiresAt = refreshed.expires_in
        ? toSqlTimestamp(new Date(Date.now() + Number(refreshed.expires_in) * 1000))
        : null;

      await query(
        `UPDATE connected_accounts
         SET encrypted_access_token = ?, token_expires_at = ?, last_error = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [newEncryptedAccess, newExpiresAt, acct.id]
      );

      return {
        mode: 'oauth',
        accessToken: refreshed.access_token,
        appPassword: null,
        gmailAddress: acct.gmail_address,
        updatedFallbackCookie: null,
      };
    } catch (err) {
      const nextStatus = err.oauthError === 'invalid_grant' ? 'revoked' : 'expired';
      await query(
        `UPDATE connected_accounts SET status = ?, last_error = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [nextStatus, err.message, acct.id]
      );
      throw err;
    }
  }

  if (fallbackTokenCookie) {
    const parsed = await decryptPayload(fallbackTokenCookie);
    if (parsed?.gmailAddress && parsed?.grantId) {
      return {
        mode: 'nylas',
        grantId: parsed.grantId,
        gmailAddress: parsed.gmailAddress,
        appPassword: null,
        accessToken: null,
        updatedFallbackCookie: null,
      };
    }
    if (parsed?.gmailAddress && parsed?.appPassword) {
      return {
        mode: 'imap',
        gmailAddress: parsed.gmailAddress,
        appPassword: parsed.appPassword,
        accessToken: null,
        updatedFallbackCookie: null,
      };
    }
    if (!parsed?.accessToken) {
      throw new Error('No connected Gmail account found.');
    }
    const expiresAtMs = parsed.expiresAt ? new Date(parsed.expiresAt).getTime() : 0;
    const needsRefresh = expiresAtMs && expiresAtMs - Date.now() < 60_000;

    if (!needsRefresh) {
      return {
        mode: 'oauth',
        accessToken: parsed.accessToken,
        appPassword: null,
        gmailAddress: parsed.gmailAddress,
        updatedFallbackCookie: null,
      };
    }

    if (!parsed.refreshToken) {
      throw new Error('Gmail token expired. Please reconnect your Gmail account.');
    }

    const refreshed = await refreshGoogleAccessToken(parsed.refreshToken);
    const nextExpiresAt = refreshed.expires_in
      ? new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString()
      : parsed.expiresAt;

    const updatedFallbackCookie = await encryptPayload({
      ...parsed,
      accessToken: refreshed.access_token,
      expiresAt: nextExpiresAt,
    });

    return {
      mode: 'oauth',
      accessToken: refreshed.access_token,
      appPassword: null,
      gmailAddress: parsed.gmailAddress,
      updatedFallbackCookie,
    };
  }

  throw new Error('No connected Gmail account found.');
}

/**
 * Backwards-compatible helper returning an OAuth access token (throws if IMAP mode is active).
 */
export async function getValidGmailAccessToken(session, fallbackTokenCookie = null) {
  const creds = await getGmailConnectionCredentials(session, fallbackTokenCookie);
  if (creds.mode === 'imap' || creds.mode === 'nylas') {
    throw new Error('This endpoint requires Google OAuth.');
  }
  return {
    accessToken: creds.accessToken,
    gmailAddress: creds.gmailAddress,
    updatedFallbackCookie: creds.updatedFallbackCookie,
  };
}

/**
 * Disconnects the user's Gmail account, revoking OAuth tokens with Google if applicable.
 */
export async function disconnectGmailAccount(session, fallbackTokenCookie = null) {
  let tokenToRevoke = null;

  const dbConfig = getDbConfig();
  if (dbConfig.configured && session?.userId) {
    const rows = await query(
      `SELECT id, scopes, encrypted_access_token, encrypted_refresh_token
       FROM connected_accounts
       WHERE user_id = ?`,
      [session.userId]
    );
    for (const row of rows) {
      const scopeStr = String(row.scopes || '').trim();
      if (scopeStr === IMAP_SCOPE_MARKER) continue;
      if (scopeStr === NYLAS_SCOPE_MARKER) {
        const grantId = await decryptSecret(row.encrypted_access_token);
        if (grantId) await revokeNylasGrant({ grantId });
        continue;
      }
      const refresh = await decryptSecret(row.encrypted_refresh_token);
      const access = await decryptSecret(row.encrypted_access_token);
      tokenToRevoke = tokenToRevoke || refresh || access;
    }

    await query(
      `UPDATE connected_accounts
       SET status = 'disconnected',
           encrypted_access_token = NULL,
           encrypted_refresh_token = NULL,
           token_expires_at = NULL,
           last_error = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ?`,
      [session.userId]
    );
  } else if (fallbackTokenCookie) {
    const parsed = await decryptPayload(fallbackTokenCookie);
    if (parsed?.connectionType !== 'imap_smtp' && !parsed?.appPassword) {
      tokenToRevoke = parsed?.refreshToken || parsed?.accessToken || null;
    }
  }

  if (tokenToRevoke) {
    try {
      await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(tokenToRevoke)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        cache: 'no-store',
      });
    } catch {
      // Ignore network revocation failures when disconnecting locally
    }
  }
}
