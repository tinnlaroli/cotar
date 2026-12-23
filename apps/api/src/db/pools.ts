import pg from 'pg';
import type { Config } from '../config.ts';

export type Tx = pg.PoolClient;

const createPool = (connectionString: string) => {
  const pool = new pg.Pool({
    connectionString, max: 5, idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000, query_timeout: 15_000,
  });
  // Sin este manejador, una conexión inactiva que se cae detendría el proceso.
  pool.on('error', (err) => console.error('Conexión inactiva perdida:', err.message));
  return pool;
};

async function transaction<T>(pool: pg.Pool, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  let broken: Error | undefined;
  try {
    await tx.query('BEGIN');
    const result = await fn(tx);
    await tx.query('COMMIT');
    return result;
  } catch (err) {
    // Si ni siquiera se puede revertir, la conexión se descarta en vez de volver al pool.
    await tx.query('ROLLBACK').catch((e: Error) => { broken = e; });
    throw err;
  } finally {
    tx.release(broken);
  }
}

export function createDb(config: Pick<Config, 'DATABASE_URL_APP' | 'DATABASE_URL_PUBLIC' | 'DATABASE_URL_SYSTEM'>) {
  const app = createPool(config.DATABASE_URL_APP);
  const pub = createPool(config.DATABASE_URL_PUBLIC);
  const system = createPool(config.DATABASE_URL_SYSTEM);
  return {
    /** Rutas con sesión. La identidad dura solo esta transacción; el resto lo decide RLS. */
    withUser: <T>(userId: string, fn: (tx: Tx) => Promise<T>) =>
      transaction(app, async (tx) => {
        await tx.query("SELECT set_config('app.user_id', $1, true)", [userId]);
        return fn(tx);
      }),
    /** Solo login, sesiones y purga. */
    withSystem: <T>(fn: (tx: Tx) => Promise<T>) => transaction(system, fn),
    /** Solo /api/public/*: su rol no puede leer ninguna tabla. */
    publicPool: pub,
    close: () => Promise.all([app.end(), pub.end(), system.end()]),
  };
}

export type Db = ReturnType<typeof createDb>;
