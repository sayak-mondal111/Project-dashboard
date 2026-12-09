import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { createSessionToken, getCookieOptions, SESSION_COOKIE_NAME } from '@/lib/session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export async function POST(request) {
  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const name = String(body?.name || '').trim();
    const mode = body?.mode === 'register' ? 'register' : 'login';

    if (!email || !password || password.length < 6) {
      return NextResponse.json(
        { error: 'Please enter a valid email and password (at least 6 characters).' },
        { status: 400 }
      );
    }

    const existing = await query(
      'SELECT id, email, name, avatar_url, password_hash FROM users WHERE LOWER(email) = ? LIMIT 1',
      [email]
    );

    let user = existing[0] || null;

    if (mode === 'register') {
      if (user && user.password_hash) {
        return NextResponse.json({ error: 'An account with this email already exists. Please sign in.' }, { status: 409 });
      }
      const pwdHash = hashPassword(password);
      if (user) {
        await query('UPDATE users SET password_hash = ?, name = COALESCE(NULLIF(?, \'\'), name), updated_at = NOW() WHERE id = ?', [
          pwdHash,
          name,
          user.id,
        ]);
      } else {
        const inserted = await query(
          'INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?) RETURNING id, email, name, avatar_url',
          [email, name || email.split('@')[0], pwdHash]
        );
        user = inserted[0];
      }
    } else {
      if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
        return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
      }
    }

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name || user.email.split('@')[0],
      avatarUrl: user.avatar_url || null,
      gmailConnected: false,
      gmailAddress: null,
    });

    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE_NAME, token, getCookieOptions());
    return response;
  } catch (err) {
    return NextResponse.json({ error: err?.message || 'Authentication failed' }, { status: 500 });
  }
}
