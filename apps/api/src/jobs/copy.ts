// Segunda copia de los originales y de los datos, en una carpeta fuera de Cloudinary. Y su regreso.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';
import type { Cloudinary } from '../integrations/cloudinary.ts';
import { imageExtension } from '../lib/zip.ts';

// En orden de dependencias. Sin sesiones, códigos ni bitácora: no hacen falta para recuperar una obra.
const TABLES = ['users', 'projects', 'stages', 'photos', 'purchases', 'photo_pairs'] as const;
const FILES = `
  SELECT 'photos' AS source, id, cloudinary_public_id AS file, bytes, CASE WHEN is_original THEN content_hash END AS hash FROM photos
  UNION ALL
  SELECT 'purchases', id, image_public_id, image_bytes, NULL FROM purchases WHERE image_public_id IS NOT NULL`;
interface FileRow { source: string; id: string; file: string; bytes: string; hash: Buffer | null }

const stem = (publicId: string) => publicId.replaceAll('/', '__');
const intact = (data: Buffer, row: FileRow) => data.length === Number(row.bytes)
  && (!row.hash || createHash('sha256').update(data).digest().equals(row.hash));
const write = async (path: string, data: Buffer | string) => {
  await writeFile(`${path}.tmp`, data, { mode: 0o600 });
  await rename(`${path}.tmp`, path); // Un corte a la mitad no deja un archivo a medias con nombre bueno.
};
const listCopies = async (dir: string) => new Map((await readdir(dir)).filter((f) => !f.endsWith('.tmp'))
  .map((f) => [f.replace(/\.[^.]+$/, ''), join(dir, f)]));

/** Incremental. Nunca borra de la carpeta: si la base se dañara, borrar aquí perdería la única copia. */
export async function copyAll(db: pg.Client, cloudinary: Pick<Cloudinary, 'fetchOriginal'>, dir: string) {
  const photos = join(dir, 'fotos');
  await mkdir(photos, { recursive: true });
  const have = await listCopies(photos);
  const result = { copied: 0, already: 0, failed: 0 };
  for (const row of (await db.query<FileRow>(FILES)).rows) {
    const existing = have.get(stem(row.file));
    let ok = !!existing && (await stat(existing)).size === Number(row.bytes);
    if (ok) result.already++;
    else {
      const data = await cloudinary.fetchOriginal(row.file).catch(() => null);
      ok = !!data && intact(data, row);
      if (ok) await write(join(photos, `${stem(row.file)}.${imageExtension(data!)}`), data!);
      result[ok ? 'copied' : 'failed']++;
    }
    if (row.source === 'photos') {
      await db.query(`UPDATE photos SET copied_at = ${ok ? 'coalesce(copied_at, now())' : 'NULL'} WHERE id = $1`, [row.id]);
    }
  }
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const data: Record<string, unknown> = {};
  for (const table of TABLES) {
    data[table] = (await db.query(`SELECT coalesce(json_agg(t), '[]')::text AS rows FROM ${table} t`)).rows[0].rows;
  }
  await db.query('COMMIT');
  const file = join(dir, `datos-${new Date().toISOString().slice(0, 10)}.json`);
  await write(file, `{${TABLES.map((t) => `"${t}":${data[t]}`).join(',\n')}}`);
  return result;
}

/** Solo sobre una base recién migrada y vacía: mezclar con datos vivos podría pisarlos. */
export async function restoreAll(db: pg.Client, cloudinary: Pick<Cloudinary, 'getResource' | 'upload'>, dir: string) {
  if ((await db.query('SELECT 1 FROM users LIMIT 1')).rowCount) throw new Error('La base ya tiene datos. Restaura solo en una base vacía.');
  const latest = (await readdir(dir)).filter((f) => /^datos-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().at(-1);
  if (!latest) throw new Error(`No hay ningún archivo datos-*.json en ${dir}`);
  const text = await readFile(join(dir, latest), 'utf8');
  await db.query('BEGIN');
  try {
    for (const table of TABLES) {
      await db.query(`INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table}, $1::json -> $2)`, [text, table]);
    }
    await db.query('COMMIT');
  } catch (err) { await db.query('ROLLBACK'); throw err; }

  const have = await listCopies(join(dir, 'fotos'));
  const result = { data: latest, uploaded: 0, present: 0, failed: 0 };
  for (const row of (await db.query<FileRow>(FILES)).rows) {
    try {
      if (await cloudinary.getResource(row.file)) { result.present++; continue; }
      const data = await readFile(have.get(stem(row.file))!);
      if (!intact(data, row)) throw new Error('dañado');
      await cloudinary.upload(row.file, data);
      result.uploaded++;
    } catch { result.failed++; }
  }
  return result;
}
