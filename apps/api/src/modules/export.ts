import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { exportQuery, exportSummary, idParams, PHOTO_TYPES } from '@cotar/shared';
import type { Deps } from '../app.ts';
import type { Tx } from '../db/pools.ts';
import { audit } from '../db/sql.ts';
import { AppError, notFound } from '../errors.ts';
import { imageExtension, zip, type ZipFile } from '../lib/zip.ts';

const EXPORTS_PER_DAY = 10;
const FOLDER = { BEFORE: 'Antes', PROGRESS: 'Proceso', AFTER: 'Después' };
const SOURCE = { EXIF: 'Cámara', FILE: 'Archivo', UPLOAD: 'Subida', MANUAL: 'Editada' };

/** Nombre válido en Windows, macOS y Android, y sin rutas que salgan de la carpeta. */
export const safeName = (text: string, fallback: string) =>
  text.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').slice(0, 60)
    .replace(/^[. ]+|[. ]+$/g, '').replace(/^(con|prn|aux|nul|com\d|lpt\d)$/i, '$1_') || fallback;
/** Una celda que empieza con = + - @ se ejecutaría como fórmula en Excel. */
export const csvRow = (cells: unknown[]) => `${cells.map((c) => {
  const text = String(c ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
}).join(',')}\r\n`;

const localStamp = (tz: string) => {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' });
  return (date: Date) => format.format(date); // AAAA-MM-DD HH:mm
};

export function exportRoutes(app: FastifyInstance, { db, cloudinary, requireSession }: Deps) {
  const auth = { preHandler: requireSession };
  // Uno a la vez por cuenta. En memoria alcanza mientras haya una sola instancia de la API.
  const running = new Set<string>();

  const exportsLeft = async (tx: Tx) => Math.max(0, EXPORTS_PER_DAY - (await tx.query(
    `SELECT count(*)::int AS n FROM audit_log
     WHERE action IN ('project.exported', 'stage.exported') AND created_at > now() - interval '1 day'`)).rows[0].n);

  app.get('/projects/:id/export/summary', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    return db.withUser(req.userId, async (tx) => {
      if (!(await tx.query('SELECT 1 FROM projects WHERE id = $1 AND deleted_at IS NULL', [id])).rowCount) throw notFound();
      const { rows } = await tx.query(
        `SELECT s.id, s.name, count(f.id)::int AS photos, coalesce(sum(f.bytes), 0)::float8 AS bytes
         FROM stages s LEFT JOIN photos f ON f.stage_id = s.id AND f.deleted_at IS NULL
         WHERE s.project_id = $1 AND s.deleted_at IS NULL
         GROUP BY s.id ORDER BY s.sort_order, s.created_at, s.id`, [id]);
      return exportSummary.parse({
        photos: rows.reduce((n, s) => n + s.photos, 0), bytes: rows.reduce((n, s) => n + s.bytes, 0),
        exportsLeft: await exportsLeft(tx), stages: rows,
      });
    });
  });

  const download = (kind: 'project' | 'stage') => async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = idParams.parse(req.params);
    const { tz } = exportQuery.parse(req.query);
    // Es un GET que gasta cupo: otro sitio no debe poder dispararlo con un enlace.
    if (req.headers['sec-fetch-site'] === 'cross-site') throw new AppError(403, 'BAD_ORIGIN', 'La petición no viene de Cotar.');
    if (running.has(req.userId)) throw new AppError(409, 'EXPORT_RUNNING', 'Ya hay una descarga en curso. Espera a que termine.');
    running.add(req.userId);
    const release = () => running.delete(req.userId);
    try {
      // La consulta termina antes de transmitir: una descarga larga no debe retener la conexión.
      const data = await db.withUser(req.userId, async (tx) => {
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 2))', [req.userId]);
        const stages = (await tx.query(
          `SELECT s.id, s.name, s.project_id, p.name AS project,
                  (SELECT count(*) FROM stages o WHERE o.project_id = p.id AND o.deleted_at IS NULL
                   AND (o.sort_order, o.created_at, o.id) <= (s.sort_order, s.created_at, s.id))::int AS position
           FROM stages s JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL
           WHERE ${kind === 'project' ? 'p.id' : 's.id'} = $1 AND s.deleted_at IS NULL ORDER BY position`, [id])).rows;
        if (!stages.length) throw notFound();
        const ids = stages.map((s) => s.id);
        const photos = (await tx.query(
          `SELECT stage_id, type, caption, taken_at, taken_at_source, is_private, is_original, bytes, content_hash, cloudinary_public_id
           FROM photos WHERE stage_id = ANY($1) AND deleted_at IS NULL ORDER BY taken_at, id`, [ids])).rows;
        const purchases = (await tx.query(
          `SELECT stage_id, name, details, quantity, unit, total_cents, store, purchased_on::text, image_public_id, image_bytes
           FROM purchases WHERE stage_id = ANY($1) AND deleted_at IS NULL ORDER BY purchased_on, id`, [ids])).rows;
        if (!photos.length && !purchases.length) throw new AppError(409, 'NOTHING_TO_EXPORT', 'Todavía no hay nada que descargar.');
        if (!await exportsLeft(tx)) throw new AppError(429, 'EXPORT_LIMIT', 'Llegaste al máximo de descargas por hoy. Intenta mañana.');
        await audit(tx, req.userId, `${kind}.exported`, id);
        return { stages, photos, purchases };
      });

      const root = safeName(data.stages[0].project, 'Obra');
      const stamp = localStamp(tz);
      const now = stamp(new Date());
      const missing: string[] = [];

      async function* files(): AsyncGenerator<ZipFile> {
        const photoRows = [csvRow(['Archivo', 'Etapa', 'Momento', 'Fecha', 'Origen de la fecha', 'Descripción', 'Privada', 'Tamaño'])];
        const purchaseRows = [csvRow(['Etapa', 'Material', 'Detalles', 'Cantidad', 'Unidad', 'Total MXN', 'Tienda', 'Fecha', 'Recibo'])];
        const original = async (publicId: string, bytes: string, hash: Buffer | null) => {
          const file = await cloudinary.fetchOriginal(publicId).catch(() => null);
          const intact = file && file.length === Number(bytes) && (!hash || createHash('sha256').update(file).digest().equals(hash));
          return intact ? file : null;
        };
        for (const stage of data.stages) {
          const folder = `${root}/${String(stage.position).padStart(2, '0')} ${safeName(stage.name, 'Etapa')}`;
          for (const type of PHOTO_TYPES) {
            let n = 0;
            for (const p of data.photos) {
              if (p.stage_id !== stage.id || p.type !== type) continue;
              const at = stamp(p.taken_at);
              const base = `${folder}/${FOLDER[type]}/${at.replace(' ', '_').replace(':', '')}_${String(++n).padStart(3, '0')}`;
              const file = await original(p.cloudinary_public_id, p.bytes, p.is_original ? p.content_hash : null);
              const name = file ? `${base}.${imageExtension(file)}` : base;
              if (file) yield { name, data: file, at };
              else missing.push(`${base} · ${p.caption ?? 'sin descripción'}`);
              photoRows.push(csvRow([
                file ? name.slice(root.length + 1) : 'NO SE PUDO LEER', stage.name, FOLDER[type], at,
                SOURCE[p.taken_at_source as keyof typeof SOURCE], p.caption, p.is_private ? 'Sí' : 'No', p.is_original ? 'Original' : 'Reducido',
              ]));
            }
          }
          let n = 0;
          for (const c of data.purchases) {
            if (c.stage_id !== stage.id) continue;
            let receipt = '';
            if (c.image_public_id) {
              const base = `${folder}/Compras/${c.purchased_on}_${String(++n).padStart(3, '0')} ${safeName(c.name, 'Compra')}`;
              const file = await original(c.image_public_id, c.image_bytes, null);
              if (file) {
                receipt = `${base}.${imageExtension(file)}`;
                yield { name: receipt, data: file, at: `${c.purchased_on} 12:00` };
                receipt = receipt.slice(root.length + 1);
              } else { missing.push(base); receipt = 'NO SE PUDO LEER'; }
            }
            purchaseRows.push(csvRow([
              stage.name, c.name, c.details, c.quantity === null ? '' : Number(c.quantity), c.unit,
              c.total_cents === null ? '' : (Number(c.total_cents) / 100).toFixed(2), c.store, c.purchased_on, receipt,
            ]));
          }
        }
        // El BOM hace que Excel lea bien los acentos.
        const text = (name: string, body: string): ZipFile => ({ name: `${root}/${name}`, data: Buffer.from(`\ufeff${body}`), at: now });
        yield text('fotos.csv', photoRows.join(''));
        if (purchaseRows.length > 1) yield text('compras.csv', purchaseRows.join(''));
        if (missing.length) {
          req.log.error({ missing: missing.length }, 'export_incomplete');
          yield text('faltantes.txt', `ESTA DESCARGA ESTÁ INCOMPLETA\r\nNo pudimos leer estos archivos. Vuelve a descargar más tarde:\r\n\r\n${missing.join('\r\n')}\r\n`);
        }
      }

      const name = kind === 'project' ? root : `${root} - ${safeName(data.stages[0].name, 'Etapa')}`;
      const stream = Readable.from(zip(files()), { objectMode: false });
      // `close` llega siempre: al terminar, al fallar y si la persona cancela.
      stream.once('close', release);
      return reply.type('application/zip')
        .header('Content-Disposition', `attachment; filename="cotar.zip"; filename*=UTF-8''${encodeURIComponent(`${name}.zip`).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`)
        .send(stream);
    } catch (err) {
      release();
      throw err;
    }
  };
  app.get('/projects/:id/export', auth, download('project'));
  app.get('/stages/:id/export', auth, download('stage'));
}
