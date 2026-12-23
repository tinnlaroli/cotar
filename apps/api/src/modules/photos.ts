import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  confirmUploadBody, createUploadsBody, createUploadsResponse, idParams, listPhotosQuery, photo, photosResponse,
  originalResponse, updatePhotoBody, type DuplicateInfo, type UploadTicket,
} from '@cotar/shared';
import type { Deps } from '../app.ts';
import type { Tx } from '../db/pools.ts';
import { ACTIVE_STAGE, audit, patchRow, STORED_BYTES } from '../db/sql.ts';
import { AppError, notFound } from '../errors.ts';
import type { Cloudinary } from '../integrations/cloudinary.ts';

const UPLOADS_PER_HOUR = 300;
const FORMATS: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'],
  'image/heic': ['heic', 'heif'], 'image/heif': ['heic', 'heif'],
};
export const PHOTO_COLUMNS = `id, stage_id, type, caption, taken_at, taken_at_source, uploaded_at,
  is_featured, is_private, is_original, copied_at, width, height, cloudinary_public_id`;

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
const encodeCursor = (takenAt: Date, id: string) =>
  Buffer.from(JSON.stringify([takenAt.toISOString(), id])).toString('base64url');
function decodeCursor(value: string) {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString()));
  } catch {
    throw new AppError(400, 'INVALID_CURSOR', 'La página pedida no es válida.');
  }
}

export async function requireActiveStage(tx: Tx, stageId: string): Promise<{ project_id: string }> {
  const stage = (await tx.query(
    `SELECT s.project_id FROM stages s JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL
     WHERE s.id = $1 AND s.deleted_at IS NULL`, [stageId])).rows[0];
  if (!stage) throw notFound();
  return stage;
}

export const photoMapper = (cloudinary: Cloudinary) => (r: Record<string, any>) => photo.parse({
  id: r.id, stageId: r.stage_id, type: r.type, caption: r.caption,
  takenAt: r.taken_at.toISOString(), takenAtSource: r.taken_at_source, uploadedAt: r.uploaded_at.toISOString(),
  isFeatured: r.is_featured, isPrivate: r.is_private, isOriginal: r.is_original, hasSecondCopy: !!r.copied_at,
  width: r.width, height: r.height,
  thumbUrl: cloudinary.deliveryUrl(r.cloudinary_public_id, 'thumb'),
  viewUrl: cloudinary.deliveryUrl(r.cloudinary_public_id, 'view'),
});

/** Lee un intento propio. `lock` evita que dos confirmaciones a la vez usen el mismo archivo. */
export const readIntent = async (tx: Tx, id: string, lock: boolean) => (await tx.query(
  `SELECT stage_id, cloudinary_public_id, declared_mime, declared_bytes, content_hash, confirmed_at
   FROM upload_intents WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id])).rows[0];

/**
 * Comprueba en Cloudinary que el archivo llegó y es el declarado; si no lo es, lo destruye.
 * Se llama fuera de la transacción: esperar a Cloudinary no debe retener una conexión.
 */
export async function verifyArrival(
  cloudinary: Cloudinary, intent: { cloudinary_public_id: string; declared_bytes: string; declared_mime: string }, log: FastifyBaseLogger,
) {
  const resource = await cloudinary.getResource(intent.cloudinary_public_id);
  if (!resource) throw new AppError(409, 'NOT_UPLOADED', 'La foto todavía no llega al almacenamiento.');
  if (resource.bytes !== Number(intent.declared_bytes) || !FORMATS[intent.declared_mime]?.includes(resource.format)) {
    await cloudinary.destroy(intent.cloudinary_public_id);
    log.warn('upload_mismatch');
    throw new AppError(422, 'UPLOAD_MISMATCH', 'El archivo recibido no coincide con el original. Sube la foto otra vez.');
  }
  return resource;
}

export function photoRoutes(app: FastifyInstance, { config, db, cloudinary, requireSession }: Deps) {
  const auth = { preHandler: requireSession };
  const toPhoto = photoMapper(cloudinary);

  app.get('/stages/:id/photos', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const { type, limit, cursor } = listPhotosQuery.parse(req.query);
    const [at, lastId] = cursor ? decodeCursor(cursor) : [null, null];
    return db.withUser(req.userId, async (tx) => {
      await requireActiveStage(tx, id);
      const { rows } = await tx.query(
        `SELECT ${PHOTO_COLUMNS} FROM photos
         WHERE stage_id = $1 AND deleted_at IS NULL AND ($2::photo_type IS NULL OR type = $2)
           AND ($3::timestamptz IS NULL OR taken_at < $3 OR (taken_at = $3 AND id > $4::uuid))
         ORDER BY taken_at DESC, id LIMIT $5`, [id, type ?? null, at, lastId, limit + 1]);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return photosResponse.parse({
        items: page.map(toPhoto),
        nextCursor: rows.length > limit && last ? encodeCursor(last.taken_at, last.id) : null,
      });
    });
  });

  app.post('/stages/:id/uploads', auth, async (req, reply) => {
    const { id: stageId } = idParams.parse(req.params);
    const { files } = createUploadsBody.parse(req.body);
    if (files.some((f) => f.bytes > config.MAX_UPLOAD_BYTES)) {
      throw new AppError(413, 'FILE_TOO_LARGE', 'La foto supera el tamaño permitido.');
    }
    const result = await db.withUser(req.userId, async (tx) => {
      const { project_id: projectId } = await requireActiveStage(tx, stageId);
      // Serializa por cuenta para que subidas simultáneas no rebasen cuota ni límite.
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [req.userId]);

      const uploads: UploadTicket[] = [];
      const duplicates: DuplicateInfo[] = [];
      const accepted: typeof files = [];
      for (const file of files) {
        const existing = file.allowDuplicate ? undefined : (await tx.query(
          `SELECT f.id, f.stage_id, s.name, (f.deleted_at IS NOT NULL OR s.deleted_at IS NOT NULL) AS in_trash
           FROM photos f JOIN stages s ON s.id = f.stage_id
           WHERE f.content_hash = $1 AND s.project_id = $2
           ORDER BY in_trash, f.uploaded_at LIMIT 1`, [Buffer.from(file.sha256, 'hex'), projectId])).rows[0];
        if (existing) {
          duplicates.push({
            clientId: file.clientId, photoId: existing.id, stageId: existing.stage_id,
            stageName: existing.name, inTrash: existing.in_trash,
          });
        } else accepted.push(file);
      }

      const usage = (await tx.query<{ stored: string; pending: string; recent: number }>(
        `SELECT ${STORED_BYTES} AS stored,
                (SELECT coalesce(sum(declared_bytes), 0) FROM upload_intents
                 WHERE confirmed_at IS NULL AND expires_at > now()) AS pending,
                (SELECT count(*)::int FROM upload_intents WHERE created_at > now() - interval '1 hour') AS recent`)).rows[0]!;
      if (usage.recent + accepted.length > UPLOADS_PER_HOUR) {
        throw new AppError(429, 'UPLOAD_LIMIT', 'Llegaste al máximo de fotos por hora. Continúa más tarde.');
      }
      const needed = accepted.reduce((sum, f) => sum + f.bytes, 0);
      if (accepted.length && Number(usage.stored) + Number(usage.pending) + needed > config.USER_QUOTA_BYTES) {
        throw new AppError(409, 'QUOTA_EXCEEDED', 'Ya no hay espacio en tu cuenta.');
      }

      for (const file of accepted) {
        const publicId = `${config.CLOUDINARY_PREFIX}/${randomUUID()}`;
        const intent = await tx.query<{ id: string }>(
          `INSERT INTO upload_intents (user_id, stage_id, cloudinary_public_id, declared_mime, declared_bytes, content_hash)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [req.userId, stageId, publicId, file.mime, file.bytes, Buffer.from(file.sha256, 'hex')]);
        uploads.push({ clientId: file.clientId, uploadId: intent.rows[0]!.id, ...cloudinary.signUpload(publicId) });
      }
      return { uploads, duplicates };
    });
    return reply.code(201).send(createUploadsResponse.parse(result));
  });

  app.post('/uploads/:id/confirm', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const body = confirmUploadBody.parse(req.body);

    const savedPhoto = async (tx: Tx, publicId: string) => {
      const row = (await tx.query(`SELECT ${PHOTO_COLUMNS} FROM photos WHERE cloudinary_public_id = $1`, [publicId])).rows[0];
      if (!row) throw notFound();
      return toPhoto(row);
    };

    // Repetir la confirmación tras perder señal devuelve la misma foto.
    const first = await db.withUser(req.userId, async (tx) => {
      const intent = await readIntent(tx, id, false);
      if (!intent) throw notFound();
      return { intent, done: intent.confirmed_at ? await savedPhoto(tx, intent.cloudinary_public_id) : null };
    });
    if (first.done) return first.done;

    const resource = await verifyArrival(cloudinary, first.intent, req.log);

    const result = await db.withUser(req.userId, async (tx) => {
      const locked = await readIntent(tx, id, true);
      if (!locked) throw notFound();
      if (locked.confirmed_at) return { created: false, photo: await savedPhoto(tx, locked.cloudinary_public_id) };
      await requireActiveStage(tx, locked.stage_id);
      const { rows } = await tx.query(
        `INSERT INTO photos (stage_id, cloudinary_public_id, url, type, caption, taken_at, taken_at_source,
                             is_private, is_featured, is_original, bytes, width, height, content_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING ${PHOTO_COLUMNS}`,
        [locked.stage_id, locked.cloudinary_public_id, resource.secure_url, body.type, body.caption || null,
          body.takenAt, body.takenAtSource, body.isPrivate ?? false, body.isFeatured ?? false, body.isOriginal,
          resource.bytes, resource.width, resource.height, locked.content_hash]);
      await tx.query('UPDATE upload_intents SET confirmed_at = now() WHERE id = $1', [id]);
      return { created: true, photo: toPhoto(rows[0]) };
    });
    return reply.code(result.created ? 201 : 200).send(result.photo);
  });

  app.get('/photos/:id/original', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const publicId = await db.withUser(req.userId, async (tx) => {
      const row = (await tx.query(
        `SELECT cloudinary_public_id FROM photos WHERE id = $1 AND deleted_at IS NULL AND ${ACTIVE_STAGE}`, [id])).rows[0];
      if (!row) throw notFound();
      await audit(tx, req.userId, 'photo.downloaded', id);
      return row.cloudinary_public_id as string;
    });
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    return originalResponse.parse({ url: cloudinary.downloadUrl(publicId, expiresAt, true), expiresAt: expiresAt.toISOString() });
  });

  app.patch('/photos/:id', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const body = updatePhotoBody.parse(req.body);
    return db.withUser(req.userId, async (tx) => {
      const current = (await tx.query(
        `SELECT f.stage_id, s.project_id FROM photos f
         JOIN stages s ON s.id = f.stage_id AND s.deleted_at IS NULL
         JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL
         WHERE f.id = $1 AND f.deleted_at IS NULL FOR UPDATE OF f`, [id])).rows[0];
      if (!current) throw notFound();
      if (body.stageId && body.stageId !== current.stage_id) {
        const target = await requireActiveStage(tx, body.stageId);
        if (target.project_id !== current.project_id) throw notFound();
        const paired = await tx.query('SELECT 1 FROM photo_pairs WHERE before_photo_id = $1 OR after_photo_id = $1 LIMIT 1', [id]);
        if (paired.rowCount) {
          throw new AppError(409, 'PHOTO_IN_PAIR', 'Esta foto está en una comparación. Quita la comparación antes de moverla.');
        }
      }
      await patchRow(tx, 'photos', id, {
        stage_id: body.stageId, type: body.type, caption: body.caption,
        taken_at: body.takenAt, taken_at_source: body.takenAt && 'MANUAL',
        is_featured: body.isFeatured, is_private: body.isPrivate,
      });
      return toPhoto((await tx.query(`SELECT ${PHOTO_COLUMNS} FROM photos WHERE id = $1`, [id])).rows[0]);
    });
  });
}
