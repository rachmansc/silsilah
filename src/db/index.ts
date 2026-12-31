import { drizzle } from 'drizzle-orm/node-postgres';
import pg, { type Pool as PgPool, type PoolConfig } from 'pg';
import * as schema from './schema.js';

const { Pool } = pg;

declare global {
  var _postgresPool: PgPool | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(
    process.env['DATABASE_URL'] ||
      process.env['POSTGRES_URL'] ||
      process.env['POSTGRES_PRISMA_URL'] ||
      (process.env['SQL_HOST'] && process.env['SQL_DB_NAME']),
  );
}

function buildPoolConfig(): PoolConfig {
  const connectionString =
    process.env['DATABASE_URL'] ||
    process.env['POSTGRES_URL'] ||
    process.env['POSTGRES_PRISMA_URL'];

  if (connectionString) {
    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1') ||
      connectionString.includes('sslmode=disable');

    return {
      connectionString,
      max: Number(process.env['PG_POOL_MAX']) || 10,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 15000,
      ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
    };
  }

  return {
    host: process.env['SQL_HOST'],
    port: process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : 5432,
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    max: Number(process.env['PG_POOL_MAX']) || 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 15000,
    ...(process.env['SQL_SSL'] === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
