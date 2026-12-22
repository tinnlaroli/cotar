import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { migrate } from '../src/db/migrate.ts';
import { startTestDb } from './helpers.ts';

let db: Awaited<ReturnType<typeof startTestDb>>;
before(async () => { db = await startTestDb(); });
after(() => db?.stop());

test('security_test.sql pasa en PostgreSQL real', async () => {
  const sql = await readFile(new URL('../../../db/tests/security_test.sql', import.meta.url), 'utf8');
  const client = new pg.Client({ connectionString: db.adminUrl });
  await client.connect();
  try {
    await client.query(sql.replace(/^\\echo.*$/m, ''));
  } finally {
    await client.end();
  }
});

test('migrar dos veces no repite nada', async () => {
  assert.deepEqual(await migrate(db.adminUrl), []);
});

test('toda tabla de datos tiene RLS y ningún rol de la app la evita', async () => {
  const client = new pg.Client({ connectionString: db.adminUrl });
  await client.connect();
  try {
    const open = await client.query(
      `SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
       AND NOT relrowsecurity AND relname <> 'schema_migrations'`);
    assert.deepEqual(open.rows, []);
    const roles = await client.query(
      `SELECT rolname FROM pg_roles WHERE rolname LIKE 'cotar_%' AND (rolsuper OR rolbypassrls OR rolcreaterole)`);
    assert.deepEqual(roles.rows, []);
    const readable = await client.query(
      `SELECT r FROM unnest(ARRAY['cotar_app','cotar_public','cotar_system']) r
       WHERE has_table_privilege(r, 'schema_migrations', 'SELECT')`);
    assert.deepEqual(readable.rows, []);
  } finally {
    await client.end();
  }
});
