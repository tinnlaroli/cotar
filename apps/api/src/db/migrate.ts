// Aplica db/migrations en orden. Usa el rol dueño, nunca los de la aplicación.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const DIR = new URL('../../../../db/migrations/', import.meta.url);

export async function migrate(connectionString: string): Promise<string[]> {
  const db = new pg.Client({ connectionString });
  await db.connect();
  const applied: string[] = [];
  try {
    await db.query('SELECT pg_advisory_lock(727001)');
    await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Map((await db.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
    for (const name of (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort()) {
      const sql = (await readFile(new URL(name, DIR), 'utf8')).replaceAll('\r\n', '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = done.get(name);
      if (previous === checksum) continue;
      if (previous) throw new Error(`${name} cambió después de aplicarse. Crea una migración nueva.`);
      await db.query(sql);
      await db.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]);
      applied.push(name);
    }
  } finally {
    await db.end();
  }
  return applied;
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL_ADMIN;
  if (!url) throw new Error('Falta DATABASE_URL_ADMIN');
  const applied = await migrate(url);
  console.log(applied.length ? `Aplicadas: ${applied.join(', ')}` : 'La base ya está al día');
}
