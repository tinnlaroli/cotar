import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { copyAll, restoreAll } from '../src/jobs/copy.ts';
import { startTestDb } from './helpers.ts';

test('la segunda copia se completa, detecta daños y devuelve todo a una base vacía', async () => {
  const [source, target] = [await startTestDb(), await startTestDb()];
  const dir = await mkdtemp(join(tmpdir(), 'cotar-copia-'));
  const open = async (url: string) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
  const [from, to] = [await open(source.adminUrl), await open(target.adminUrl)];
  try {
    const jpg = (text: string) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from(text.padEnd(30, '.'))]);
    const cloud = new Map<string, Buffer>([['t/uno', jpg('uno')], ['t/dos', jpg('dos')], ['t/recibo', jpg('recibo')]]);
    const hash = (b: Buffer) => createHash('sha256').update(b).digest();
    const user = (await from.query("INSERT INTO users (name, email) VALUES ('Ana', 'ana@example.test') RETURNING id")).rows[0].id;
    const project = (await from.query("INSERT INTO projects (owner_id, name) VALUES ($1, 'Casa Ñandú') RETURNING id", [user])).rows[0].id;
    const stage = (await from.query("INSERT INTO stages (project_id, name) VALUES ($1, 'Techo') RETURNING id", [project])).rows[0].id;
    for (const id of ['t/uno', 't/dos']) {
      await from.query(`INSERT INTO photos (stage_id, cloudinary_public_id, url, type, taken_at, taken_at_source, is_original, bytes, width, height, content_hash)
        VALUES ($1, $2, 'https://res.cloudinary.com/x', 'BEFORE', now(), 'EXIF', true, 32, 1, 1, $3)`, [stage, id, hash(cloud.get(id)!)]);
    }
    await from.query("INSERT INTO photo_pairs (stage_id, before_photo_id, after_photo_id) SELECT $1, min(id::text)::uuid, max(id::text)::uuid FROM photos", [stage]);
    await from.query("INSERT INTO purchases (stage_id, name, quantity, total_cents, purchased_on, image_public_id, image_bytes) VALUES ($1, 'Cemento', 2.5, 12345, '2026-12-01', 't/recibo', 32)", [stage]);

    const good = cloud.get('t/dos')!;
    cloud.set('t/dos', jpg('alterada'));
    const fetchOriginal = async (id: string) => cloud.get(id)!;
    assert.deepEqual(await copyAll(from, { fetchOriginal }, dir), { copied: 2, already: 0, failed: 1 });
    const marked = async () => (await from.query('SELECT cloudinary_public_id AS id FROM photos WHERE copied_at IS NOT NULL ORDER BY 1')).rows.map((r) => r.id);
    assert.deepEqual(await marked(), ['t/uno'], 'una copia dañada no cuenta como copia');
    cloud.set('t/dos', good);
    assert.deepEqual(await copyAll(from, { fetchOriginal }, dir), { copied: 1, already: 2, failed: 0 });
    assert.deepEqual(await marked(), ['t/dos', 't/uno']);
    await rm(join(dir, 'fotos', 't__uno.jpg'));
    const lost = new Map(cloud); lost.delete('t/uno');
    await copyAll(from, { fetchOriginal: async (id) => lost.get(id) ?? Promise.reject(new Error('no está')) }, dir);
    assert.deepEqual(await marked(), ['t/dos'], 'si el archivo desaparece de la carpeta, deja de contar');
    await copyAll(from, { fetchOriginal }, dir);
    assert.equal((await readdir(join(dir, 'fotos'))).length, 3);

    // Cloudinary perdió dos archivos y la base entera.
    const again = new Map<string, Buffer>([['t/uno', cloud.get('t/uno')!]]);
    const cloudinary = {
      getResource: async (id: string) => (again.has(id) ? ({} as never) : null),
      upload: async (id: string, data: Buffer) => { again.set(id, data); },
    };
    const result = await restoreAll(to, cloudinary, dir);
    assert.deepEqual([result.uploaded, result.present, result.failed], [2, 1, 0]);
    for (const [id, data] of cloud) assert.ok(again.get(id)!.equals(data), id);
    for (const table of ['users', 'projects', 'stages', 'photos', 'purchases', 'photo_pairs']) {
      const read = async (c: pg.Client) => (await c.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
      const [a, b] = [await read(from), await read(to)];
      assert.ok(a.length > 0);
      assert.deepEqual(b, a, table);
    }
    await assert.rejects(restoreAll(to, cloudinary, dir), /ya tiene datos/);
  } finally {
    await from.end(); await to.end();
    await Promise.all([source.stop(), target.stop()]);
    await rm(dir, { recursive: true, force: true });
  }
});
