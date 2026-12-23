import type { FastifyInstance } from 'fastify';
import { idParams, shareResponse, updateShareBody } from '@cotar/shared';
import type { Deps } from '../app.ts';
import type { Tx } from '../db/pools.ts';
import { audit } from '../db/sql.ts';
import { notFound } from '../errors.ts';

export function shareRoutes(app: FastifyInstance, { config, db, requireSession }: Deps) {
  const auth = { preHandler: requireSession };

  const read = async (tx: Tx, id: string) => {
    const row = (await tx.query(
      `SELECT p.share_token, p.is_share_enabled AND (p.share_expires_at IS NULL OR p.share_expires_at > now()) AS enabled,
              p.share_expires_at,
              (count(f.id) FILTER (WHERE NOT f.is_private))::int AS public, (count(f.id) FILTER (WHERE f.is_private))::int AS private
       FROM projects p
       LEFT JOIN stages s ON s.project_id = p.id AND s.deleted_at IS NULL
       LEFT JOIN photos f ON f.stage_id = s.id AND f.deleted_at IS NULL
       WHERE p.id = $1 AND p.deleted_at IS NULL GROUP BY p.id`, [id])).rows[0];
    if (!row) throw notFound();
    return shareResponse.parse({
      enabled: row.enabled, url: `${config.APP_ORIGIN}/s/${row.share_token}`,
      expiresAt: row.enabled ? row.share_expires_at?.toISOString() ?? null : null,
      publicPhotos: row.public, privatePhotos: row.private,
    });
  };

  app.get('/projects/:id/share', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    return db.withUser(req.userId, (tx) => read(tx, id));
  });

  app.put('/projects/:id/share', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const { enabled, expiresAt } = updateShareBody.parse(req.body);
    return db.withUser(req.userId, async (tx) => {
      const res = await tx.query(
        'UPDATE projects SET is_share_enabled = $2, share_expires_at = $3 WHERE id = $1 AND deleted_at IS NULL',
        [id, enabled, enabled ? expiresAt ?? null : null]);
      if (!res.rowCount) throw notFound();
      await audit(tx, req.userId, enabled ? 'share.enabled' : 'share.disabled', id);
      return read(tx, id);
    });
  });

  app.post('/projects/:id/share/rotate', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    return db.withUser(req.userId, async (tx) => {
      const res = await tx.query('UPDATE projects SET share_token = DEFAULT WHERE id = $1 AND deleted_at IS NULL', [id]);
      if (!res.rowCount) throw notFound();
      await audit(tx, req.userId, 'share.rotated', id);
      return read(tx, id);
    });
  });
}
