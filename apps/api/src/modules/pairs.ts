import type { FastifyInstance } from 'fastify';
import { createPairBody, idParams, pair, pairsResponse } from '@cotar/shared';
import type { Deps } from '../app.ts';
import type { Tx } from '../db/pools.ts';
import { AppError, notFound } from '../errors.ts';
import { PHOTO_COLUMNS, photoMapper, requireActiveStage } from './photos.ts';

const MAX_PAIRS = 100;

export function pairRoutes(app: FastifyInstance, { db, cloudinary, requireSession }: Deps) {
  const auth = { preHandler: requireSession };
  const toPhoto = photoMapper(cloudinary);

  /** Una comparación con una foto en la papelera no se muestra; al restaurarla, vuelve sola. */
  const read = async (tx: Tx, stageId: string) => {
    const pairs = (await tx.query(
      `SELECT id, stage_id, title, before_photo_id, after_photo_id FROM photo_pairs
       WHERE stage_id = $1 ORDER BY created_at DESC, id`, [stageId])).rows;
    const photos = new Map((await tx.query(
      `SELECT ${PHOTO_COLUMNS} FROM photos WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL`,
      [pairs.flatMap((p) => [p.before_photo_id, p.after_photo_id])])).rows.map((r) => [r.id as string, toPhoto(r)]));
    return pairs.flatMap((p) => {
      const before = photos.get(p.before_photo_id);
      const after = photos.get(p.after_photo_id);
      return before && after ? [pair.parse({ id: p.id, stageId: p.stage_id, title: p.title, before, after })] : [];
    });
  };

  app.get('/stages/:id/pairs', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    return db.withUser(req.userId, async (tx) => {
      await requireActiveStage(tx, id);
      return pairsResponse.parse({ items: await read(tx, id) });
    });
  });

  app.post('/stages/:id/pairs', auth, async (req, reply) => {
    const { id: stageId } = idParams.parse(req.params);
    const body = createPairBody.parse(req.body);
    const created = await db.withUser(req.userId, async (tx) => {
      await requireActiveStage(tx, stageId);
      const ids = [body.beforePhotoId, body.afterPhotoId];
      const found = await tx.query(
        'SELECT 1 FROM photos WHERE id = ANY($1::uuid[]) AND stage_id = $2 AND deleted_at IS NULL', [ids, stageId]);
      if (found.rowCount !== 2) throw notFound();
      const { n } = (await tx.query('SELECT count(*)::int AS n FROM photo_pairs WHERE stage_id = $1', [stageId])).rows[0];
      if (n >= MAX_PAIRS) throw new AppError(409, 'LIMIT_REACHED', `Llegaste al máximo de ${MAX_PAIRS} comparaciones.`);
      const res = await tx.query(
        `INSERT INTO photo_pairs (stage_id, title, before_photo_id, after_photo_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (before_photo_id, after_photo_id) DO NOTHING RETURNING id`, [stageId, body.title || null, ...ids]);
      if (!res.rowCount) throw new AppError(409, 'PAIR_EXISTS', 'Ya tienes esa comparación.');
      return (await read(tx, stageId)).find((p) => p.id === res.rows[0].id);
    });
    return reply.code(201).send(created);
  });

  /** Quita la comparación, no las fotos. Se puede volver a crear, así que no pasa por la papelera. */
  app.delete('/pairs/:id', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const res = await db.withUser(req.userId, (tx) => tx.query('DELETE FROM photo_pairs WHERE id = $1', [id]));
    if (!res.rowCount) throw notFound();
    return reply.code(204).send();
  });
}
