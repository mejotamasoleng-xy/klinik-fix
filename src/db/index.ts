/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const hasSqlConfig = Boolean(
  process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_USER &&
    process.env.SQL_PASSWORD
);

export const createPool = () => {
  if (!hasSqlConfig) {
    return null;
  }
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 5000,
    });

    global._postgresPool.on('error', (err) => {
      // Cloud SQL Proxy / Postgres may close idle sockets; pool replaces them on next checkout
      if (isTransientDbError(err)) {
        console.warn('Idle SQL pool client recycled after connection reset.');
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const TRANSIENT_SQL_CODES = new Set([
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (Cloud SQL waking up)
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '08P01', // protocol_violation
  'ENOENT', // Cloud SQL Auth Proxy Unix socket not mounted yet during cold start
  'EAGAIN',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'ENOTCONN',
  'EAI_AGAIN',
]);

const TRANSIENT_MSG_FRAGMENTS = [
  'connection terminated unexpectedly',
  'connection terminated',
  'terminating connection due to administrator command',
  'client has encountered a connection error',
  'timeout exceeded when trying to connect',
  'sorry, too many clients already',
  'the database system is starting up',
  'server closed the connection unexpectedly',
  'socket hang up',
  'enoent',
  '.s.pgsql',
  'econnreset',
  'econnrefused',
  'etimedout',
  'epipe',
];

export function isTransientDbError(err: unknown, visited = new Set<unknown>(), depth = 0): boolean {
  if (!err || typeof err !== 'object' || depth > 6 || visited.has(err)) {
    return false;
  }
  visited.add(err);
  const current = err as { code?: unknown; message?: unknown; cause?: unknown; errors?: unknown };

  const code = typeof current.code === 'string' ? current.code.toUpperCase() : '';
  if (code && TRANSIENT_SQL_CODES.has(code)) {
    return true;
  }

  const msg = typeof current.message === 'string' ? current.message.toLowerCase() : '';
  if (msg && TRANSIENT_MSG_FRAGMENTS.some((frag) => msg.includes(frag))) {
    return true;
  }

  if (Array.isArray(current.errors)) {
    for (const inner of current.errors) {
      if (isTransientDbError(inner, visited, depth + 1)) {
        return true;
      }
    }
  }

  return current.cause ? isTransientDbError(current.cause, visited, depth + 1) : false;
}

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 6);
  const baseDelayMs = Math.max(20, options.baseDelayMs ?? 250);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isTransientDbError(err)) {
        const delayMs = Math.min(2500, baseDelayMs * Math.pow(2, attempt - 1));
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

let dbInstance: NodePgDatabase<typeof schema> | null = null;

if (hasSqlConfig) {
  try {
    const pool = createPool();
    if (pool) {
      dbInstance = drizzle(pool, { schema });
    }
  } catch (err) {
    console.warn('[AI Studio] Database initialization failed — using in-memory mock:', err);
    dbInstance = null;
  }
} else {
  console.warn('[AI Studio] SQL environment variables not configured — using in-memory database mock');
}

export const db = dbInstance;

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  mode: 'cloudsql' | 'memory';
  error?: string;
}> {
  if (!hasSqlConfig || !global._postgresPool) {
    return { connected: false, mode: 'memory' };
  }
  try {
    await withDbRetry(() => global._postgresPool!.query('SELECT 1'), {
      maxAttempts: 2,
      baseDelayMs: 150,
    });
    return { connected: true, mode: 'cloudsql' };
  } catch (err: any) {
    return {
      connected: false,
      mode: 'cloudsql',
      error: err?.message || 'Database connection check failed',
    };
  }
}
