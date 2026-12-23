import mysql from 'mysql2/promise';
import { Pool } from 'pg';

const globalForDb = globalThis;

/**
 * Detects which database driver is configured from environment variables.
 * Supports PostgreSQL (DATABASE_URL=postgresql://...) and MySQL (DATABASE_URL=mysql://... or DB_HOST).
 */
export function getDbConfig() {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    if (databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://')) {
      return { configured: true, dialect: 'postgres', connectionString: databaseUrl };
    }
    if (databaseUrl.startsWith('mysql://')) {
      return { configured: true, dialect: 'mysql', connectionString: databaseUrl };
    }
  }

  if (process.env.DB_HOST && process.env.DB_NAME && process.env.DB_USER) {
    return {
      configured: true,
      dialect: 'mysql',
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASS || '',
    };
  }

  return { configured: false, dialect: null };
}

function normalizePostgresUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    // Supabase Session Mode (port 5432) caps total connections at 15 across all Vercel instances.
    // Automatically switch pooler hosts to Transaction Mode (port 6543) for serverless stability.
    if (parsed.hostname.endsWith('.pooler.supabase.com') && (!parsed.port || parsed.port === '5432')) {
      parsed.port = '6543';
      return parsed.toString();
    }
  } catch {
    // Fallback to raw URL
  }
  return rawUrl;
}

function getPgPool(connectionString) {
  const normalizedUrl = normalizePostgresUrl(connectionString);
  if (!globalForDb.__pgPool || globalForDb.__pgPoolUrl !== normalizedUrl) {
    if (globalForDb.__pgPool) {
      globalForDb.__pgPool.end().catch(() => {});
    }
    globalForDb.__pgPoolUrl = normalizedUrl;
    globalForDb.__pgPool = new Pool({
      connectionString: normalizedUrl,
      max: 2,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: true,
      ssl: normalizedUrl.includes('localhost') || normalizedUrl.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
    });
  }
  return globalForDb.__pgPool;
}

function getMysqlPool(config) {
  if (!globalForDb.__mysqlPool) {
    globalForDb.__mysqlPool = config.connectionString
      ? mysql.createPool(config.connectionString)
      : mysql.createPool({
          host: config.host,
          port: config.port,
          database: config.database,
          user: config.user,
          password: config.password,
          waitForConnections: true,
          connectionLimit: 5,
        });
  }
  return globalForDb.__mysqlPool;
}

/**
 * Converts `?` positional placeholders into `$1, $2, ...` for PostgreSQL.
 */
function toPgPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

/**
 * Executes a parameterized query against the configured database.
 */
export async function query(sql, params = []) {
  const config = getDbConfig();
  if (!config.configured) {
    throw new Error('Database is not configured.');
  }

  if (config.dialect === 'postgres') {
    const pool = getPgPool(config.connectionString);
    const result = await pool.query(toPgPlaceholders(sql), params);
    return result.rows;
  }

  const pool = getMysqlPool(config);
  const [rows] = await pool.execute(sql, params);
  return rows;
}

/**
 * Returns the count of tables in the active database schema.
 */
export async function getDatabaseHealth() {
  const config = getDbConfig();
  if (!config.configured) {
    return {
      configured: false,
      connected: false,
      dialect: null,
      tableCount: 0,
      error: 'DATABASE_URL is not set',
    };
  }

  try {
    let rows;
    if (config.dialect === 'postgres') {
      rows = await query(
        "SELECT tablename AS table_name FROM pg_tables WHERE schemaname = 'public'"
      );
    } else {
      rows = await query('SHOW TABLES');
    }
    const tableCount = Array.isArray(rows) ? rows.length : 0;
    return {
      configured: true,
      connected: true,
      dialect: config.dialect,
      tableCount,
      ready: tableCount >= 11,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      dialect: config.dialect,
      tableCount: 0,
      ready: false,
      error: err.message,
    };
  }
}
