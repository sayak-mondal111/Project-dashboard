const encoder = new TextEncoder();
const decoder = new TextDecoder();

const globalForCrypto = globalThis;

function getSecretSource() {
  const configured =
    process.env.TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    '';

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('TOKEN_ENCRYPTION_KEY is required in production.');
  }

  // In local development only, derive a stable fallback so OAuth can be tested before setting TOKEN_ENCRYPTION_KEY.
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (clientSecret) {
    return `projecthub-dev:${clientSecret}`;
  }

  if (!globalForCrypto.__projecthubDevSecret) {
    globalForCrypto.__projecthubDevSecret = `projecthub-ephemeral-${randomBase64Url(24)}`;
  }
  return globalForCrypto.__projecthubDevSecret;
}

async function getAesKey() {
  const secret = getSecretSource();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return globalThis.crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBase64Url(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function sha256Base64Url(value) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

/**
 * Encrypts a UTF-8 string using AES-256-GCM and returns a versioned compact token.
 */
export async function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const key = await getAesKey();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(String(plaintext))
  );
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

/**
 * Decrypts an AES-256-GCM token produced by encryptSecret.
 */
export async function decryptSecret(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return null;
  }

  try {
    const key = await getAesKey();
    const iv = base64UrlToBytes(parts[1]);
    const ciphertext = base64UrlToBytes(parts[2]);
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    return decoder.decode(decrypted);
  } catch {
    return null;
  }
}

/**
 * Encrypts a JSON-serializable object into an authenticated token.
 */
export async function encryptPayload(payload) {
  return encryptSecret(JSON.stringify(payload));
}

/**
 * Decrypts and parses an authenticated JSON token. Returns null on tampering or error.
 */
export async function decryptPayload(token) {
  const raw = await decryptSecret(token);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
