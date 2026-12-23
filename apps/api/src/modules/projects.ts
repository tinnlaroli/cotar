import type { FastifyInstance } from 'fastify';
import {
  createProjectBody, createStageBody, idParams, projectDetail, projectsResponse, projectSummary,
  stageDetail, stageSummary, updateProjectBody, updateStageBody,
} from '@cotar/shared';
import type { Deps } from '../app.ts';
import type { Tx } from '../db/pools.ts';
import { patchRow, purchaseTotals } from '../db/sql.ts';
import { AppError, notFound } from '../errors.ts';

const MAX_PROJECTS = 200;
const MAX_STAGES = 100;

export function projectRoutes(app: FastifyInstance, { db, cloudinary, requireSession }: Deps) {
  const auth = { preHandler: requireSession };
  const thumb = (publicId: string | null) => (publicId ? cloudinary.deliveryUrl(publicId, 'thumb') : null);

  const summaries = async (tx: Tx, id: string | null) => (await tx.query(
    `SELECT s.*, ph.cloudinary_public_id AS cover FROM project_summaries s
     LEFT JOIN photos ph ON ph.id = s.cover_photo_id
     WHERE $1::uuid IS NULL OR s.id = $1 ORDER BY s.created_at DESC, s.id`, [id])).rows
    .map((r) => projectSummary.parse({
      id: r.id, name: r.name, location: r.location, createdAt: r.created_at.toISOString(),
      stagesTotal: r.stages_total, stagesDone: r.stages_done, photosTotal: r.photos_total, coverUrl: thumb(r.cover),
    }));

  app.get('/projects', auth, async (req) =>
    projectsResponse.parse({ items: await db.withUser(req.userId, (tx) => summaries(tx, null)) }));

  app.post('/projects', auth, async (req, reply) => {
    const body = createProjectBody.parse(req.body);
    const project = await db.withUser(req.userId, async (tx) => {
      const { n } = (await tx.query('SELECT count(*)::int AS n FROM projects')).rows[0];
      if (n >= MAX_PROJECTS) throw new AppError(409, 'LIMIT_REACHED', `Llegaste al máximo de ${MAX_PROJECTS} proyectos.`);
      const { id } = (await tx.query(
        'INSERT INTO projects (owner_id, name, description, location) VALUES ($1, $2, $3, $4) RETURNING id',
        [req.userId, body.name, body.description || null, body.location || null])).rows[0];
      if (body.stages?.length) {
        await tx.query(
          `INSERT INTO stages (project_id, name, sort_order)
           SELECT $1, t.name, t.ord - 1 FROM unnest($2::text[]) WITH ORDINALITY AS t(name, ord)`, [id, body.stages]);
      }
      return (await summaries(tx, id))[0];
    });
    return reply.code(201).send(project);
  });

  app.get('/projects/:id', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    return db.withUser(req.userId, async (tx) => {
      const project = (await tx.query(
        'SELECT id, name, description, location FROM projects WHERE id = $1 AND deleted_at IS NULL', [id])).rows[0];
      if (!project) throw notFound();
      const stages = await tx.query(
        `SELECT s.id, s.name, s.status, n.total, c.cloudinary_public_id AS cover
         FROM stages s
         CROSS JOIN LATERAL (SELECT count(*)::int AS total FROM photos
                             WHERE stage_id = s.id AND deleted_at IS NULL) n
         LEFT JOIN LATERAL (SELECT cloudinary_public_id FROM photos
                            WHERE stage_id = s.id AND deleted_at IS NULL
                            ORDER BY is_featured DESC, taken_at DESC, id LIMIT 1) c ON true
         WHERE s.project_id = $1 AND s.deleted_at IS NULL
         ORDER BY s.sort_order, s.created_at, s.id`, [id]);
      return projectDetail.parse({
        ...project, purchases: await purchaseTotals(tx, 's.project_id = $1', id),
        stages: stages.rows.map((s) => ({ ...s, photosTotal: s.total, coverUrl: thumb(s.cover) })),
      });
    });
  });

  app.post('/projects/:id/stages', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const { name } = createStageBody.parse(req.body);
    const stage = await db.withUser(req.userId, async (tx) => {
      // El bloqueo evita que dos etapas simultáneas reciban la misma posición.
      const project = await tx.query('SELECT 1 FROM projects WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
      if (!project.rowCount) throw notFound();
      const { n } = (await tx.query('SELECT count(*)::int AS n FROM stages WHERE project_id = $1', [id])).rows[0];
      if (n >= MAX_STAGES) throw new AppError(409, 'LIMIT_REACHED', `Llegaste al máximo de ${MAX_STAGES} etapas.`);
      return (await tx.query(
        `INSERT INTO stages (project_id, name, sort_order)
         SELECT $1, $2, coalesce(max(sort_order) + 1, 0) FROM stages WHERE project_id = $1
         RETURNING id, name, status`, [id, name])).rows[0];
    });
    return reply.code(201).send(stageSummary.parse({ ...stage, photosTotal: 0, coverUrl: null }));
  });

  app.get('/stages/:id', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const row = await db.withUser(req.userId, async (tx) => {
      const stage = (await tx.query(
      `SELECT s.id, s.project_id, p.name AS project_name, s.name, s.status, s.notes,
         (count(f.id) FILTER (WHERE f.type = 'BEFORE'))::int   AS before,
         (count(f.id) FILTER (WHERE f.type = 'PROGRESS'))::int AS progress,
         (count(f.id) FILTER (WHERE f.type = 'AFTER'))::int    AS after
       FROM stages s JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL
       LEFT JOIN photos f ON f.stage_id = s.id AND f.deleted_at IS NULL
       WHERE s.id = $1 AND s.deleted_at IS NULL GROUP BY s.id, p.id`, [id])).rows[0];
      if (!stage) throw notFound();
      return { ...stage, purchases: await purchaseTotals(tx, 's.id = $1', id) };
    });
    return stageDetail.parse({
      ...row, projectId: row.project_id, projectName: row.project_name,
      counts: { BEFORE: row.before, PROGRESS: row.progress, AFTER: row.after },
    });
  });

  app.patch('/projects/:id', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const body = updateProjectBody.parse(req.body);
    const changed = await db.withUser(req.userId, (tx) => patchRow(tx, 'projects', id, {
      name: body.name, description: body.description, location: body.location,
    }));
    if (!changed) throw notFound();
    return reply.code(204).send();
  });

  app.patch('/stages/:id', auth, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const body = updateStageBody.parse(req.body);
    const changed = await db.withUser(req.userId, (tx) => patchRow(tx, 'stages', id, {
      name: body.name, status: body.status, notes: body.notes,
    }));
    if (!changed) throw notFound();
    return reply.code(204).send();
  });
}
