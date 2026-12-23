import type { FastifyInstance } from 'fastify';
import { idParams, trashResponse, type TrashKind } from '@cotar/shared';
import type { Deps } from '../app.ts';
import { ACTIVE_STAGE, audit } from '../db/sql.ts';
import { notFound } from '../errors.ts';

export const TRASH_DAYS = 30; // Igual que app.purgeable_photo_ids(), que es quien manda.
const MAX_ITEMS = 500;

/** Borrar solo marca la fila. Lo que está dentro no se toca, y por eso restaurar lo devuelve todo. */
const KINDS: Record<TrashKind, { path: string; table: string; parentAlive: string }> = {
  project: { path: 'projects', table: 'projects', parentAlive: 'true' },
  stage: { path: 'stages', table: 'stages', parentAlive: 'project_id IN (SELECT id FROM projects WHERE deleted_at IS NULL)' },
  photo: { path: 'photos', table: 'photos', parentAlive: ACTIVE_STAGE },
  purchase: { path: 'purchases', table: 'purchases', parentAlive: ACTIVE_STAGE },
};

export function trashRoutes(app: FastifyInstance, { db, cloudinary, requireSession }: Deps) {
  const auth = { preHandler: requireSession };

  for (const [kind, { path, table, parentAlive }] of Object.entries(KINDS)) {
    const mark = (action: 'delete' | 'restore') => async (userId: string, id: string) => {
      await db.withUser(userId, async (tx) => {
        const res = await tx.query(
          // Repetir la acción no reinicia los 30 días ni falla.
          `UPDATE ${table} SET deleted_at = ${action === 'delete' ? 'coalesce(deleted_at, now())' : 'NULL'}
           WHERE id = $1 AND ${parentAlive}`, [id]);
        if (!res.rowCount) throw notFound();
        await audit(tx, userId, `${kind}.${action}d`, id);
      });
    };
    const [remove, restore] = [mark('delete'), mark('restore')];
    app.delete(`/${path}/:id`, auth, async (req, reply) => {
      await remove(req.userId, idParams.parse(req.params).id);
      return reply.code(204).send();
    });
    app.post(`/${path}/:id/restore`, auth, async (req, reply) => {
      await restore(req.userId, idParams.parse(req.params).id);
      return reply.code(204).send();
    });
  }

  app.get('/trash', auth, async (req) => {
    // Lo que está dentro de algo borrado no se lista aparte: vuelve al restaurar lo de arriba.
    const rows = await db.withUser(req.userId, async (tx) => (await tx.query(
      `SELECT t.*, greatest(0, ceil(extract(epoch FROM t.deleted_at + make_interval(days => $1) - now()) / 86400))::int AS days_left
       FROM (
         SELECT 'project' AS kind, id, name, location AS context, deleted_at, NULL AS image
         FROM projects WHERE deleted_at IS NOT NULL
         UNION ALL
         SELECT 'stage', s.id, s.name, p.name, s.deleted_at, NULL
         FROM stages s JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL WHERE s.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'photo', f.id, f.caption, p.name || ' · ' || s.name, f.deleted_at, f.cloudinary_public_id
         FROM photos f JOIN stages s ON s.id = f.stage_id AND s.deleted_at IS NULL
         JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL WHERE f.deleted_at IS NOT NULL
         UNION ALL
         SELECT 'purchase', c.id, c.name, p.name || ' · ' || s.name, c.deleted_at, c.image_public_id
         FROM purchases c JOIN stages s ON s.id = c.stage_id AND s.deleted_at IS NULL
         JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL WHERE c.deleted_at IS NOT NULL
       ) t ORDER BY t.deleted_at DESC, t.id LIMIT ${MAX_ITEMS}`, [TRASH_DAYS])).rows);
    return trashResponse.parse({
      items: rows.map((r) => ({
        ...r, deletedAt: r.deleted_at.toISOString(), daysLeft: r.days_left,
        thumbUrl: r.image && cloudinary.deliveryUrl(r.image, 'thumb'),
      })),
    });
  });
}
