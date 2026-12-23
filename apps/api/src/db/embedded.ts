// PostgreSQL real para desarrollo y pruebas, sin Docker. Nunca se usa en producción.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { migrate } from './migrate.ts';

export async function startLocalDb(opts: { dir: string; port: number; password: string; persistent: boolean }) {
  const server = new EmbeddedPostgres({
    databaseDir: opts.dir, port: opts.port, user: 'postgres', password: opts.password,
    persistent: opts.persistent, authMethod: 'scram-sha-256',
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // Sin io_workers: en Windows uno podía nacer justo al apagar, quedar huérfano y colgar el cierre.
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'io_method=sync'],
    onLog: () => {}, onError: () => {},
  });
  if (!existsSync(join(opts.dir, 'PG_VERSION'))) await server.initialise();
  await server.start();
  const url = (user: string, password: string, db = 'cotar') =>
    `postgres://${user}:${password}@127.0.0.1:${opts.port}/${db}`;

  const root = new pg.Client({ connectionString: url('postgres', opts.password, 'postgres') });
  await root.connect();
  const exists = await root.query("SELECT 1 FROM pg_database WHERE datname = 'cotar'");
  if (!exists.rowCount) await root.query('CREATE DATABASE cotar');
  await root.end();

  const adminUrl = url('postgres', opts.password);
  await migrate(adminUrl);

  // Contraseñas nuevas en cada arranque: solo viven en la memoria de este proceso.
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const urls: Record<string, string> = {};
  for (const role of ['app', 'public', 'system']) {
    const password = randomBytes(18).toString('hex');
    await admin.query(`ALTER ROLE cotar_${role} LOGIN PASSWORD '${password}'`);
    urls[`DATABASE_URL_${role.toUpperCase()}`] = url(`cotar_${role}`, password);
  }
  await admin.end();
  return {
    adminUrl,
    env: urls as { DATABASE_URL_APP: string; DATABASE_URL_PUBLIC: string; DATABASE_URL_SYSTEM: string },
    stop: () => server.stop(),
  };
}
