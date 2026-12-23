import type { FastifyInstance } from 'fastify';
import {
  createPurchaseBody, idParams, purchase, purchaseImageBody, purchasesResponse, updatePurchaseBody,
} from '@cotar/shared';
import type { Deps } from '../app.ts';
import type { Tx } from '../db/pools.ts';
import { ACTIVE_STAGE, patchRow } from '../db/sql.ts';
import { AppError, notFound } from '../errors.ts';
import { readIntent, requireActiveStage, verifyArrival } from './photos.ts';

const MAX_PURCHASES = 1000; // por obra; la lista completa cabe en una respuesta
// La fecha viaja como texto: convertida a Date cambiaría de día según la zona horaria.
const COLUMNS = `id, stage_id, name, details, quantity, unit, total_cents, store,
  purchased_on::text AS purchased_on, image_public_id`;

export function purchaseRoutes(app: FastifyInstance, { db, cloudinary, requireSession }: Deps) {
  const auth = { preHandler: requireSession };
  const toPurchase = (r: Record<string, any>) => purchase.parse({
    id: r.id, stageId: r.stage_id, name: r.name, details: r.details,
    quantity: r.quantity === null ? null : Number(r.quantity), unit: r.unit,
    totalCents: r.total_cents === null ? null : Number(r.total_cents),
    store: r.store, purchasedOn: r.purchased_on,
    thumbUrl: r.image_public_id && cloudinary.deliveryUrl(r.image_public_id, 'thumb'),
    viewUrl: r.image_public_id && cloudinary.deliveryUrl(r.image_public_id, 'view'),
  });
  const readActive = async (tx: Tx, id: string, lock = false) => {
    const row = (await tx.query(
      `SELECT ${COLUMNS} FROM purchases WHERE id = $1 AND deleted_at IS NULL AND ${ACTIVE_STAGE} ${lock ? 'FOR UPDATE' : ''}`,
      [id])).rows[0];
    if (!row) throw notFound();
    return row;
  };

  app.get('/projects/:id/purchases', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    return db.withUser(req.userId, async (tx) => {
      const project = await tx.query('SELECT 1 FROM projects WHERE id = $1 AND deleted_at IS NULL', [id]);
      if (!project.rowCount) throw notFound();
      const { rows } = await tx.query(
        `SELECT ${COLUMNS} FROM purchases
         WHERE deleted_at IS NULL AND stage_id IN (SELECT id FROM stages WHERE project_id = $1 AND deleted_at IS NULL)
         ORDER BY purchases.purchased_on DESC, created_at DESC, id`, [id]);
      return purchasesResponse.parse({ items: rows.map(toPurchase) });
    });
  });

  app.post('/stages/:id/purchases', auth, async (req, reply) => {
    const { id: stageId } = idParams.parse(req.params);
    const body = createPurchaseBody.parse(req.body);
    const created = await db.withUser(req.userId, async (tx) => {
      const { project_id: projectId } = await requireActiveStage(tx, stageId);
      const { n } = (await tx.query(
        `SELECT count(*)::int AS n FROM purchases c JOIN stages s ON s.id = c.stage_id
         WHERE s.project_id = $1 AND c.deleted_at IS NULL`, [projectId])).rows[0];
      if (n >= MAX_PURCHASES) throw new AppError(409, 'LIMIT_REACHED', `Llegaste al máximo de ${MAX_PURCHASES} compras en esta obra.`);
      return toPurchase((await tx.query(
        `INSERT INTO purchases (stage_id, name, details, quantity, unit, total_cents, store, purchased_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUMNS}`,
        [stageId, body.name, body.details || null, body.quantity ?? null, body.unit || null,
          body.totalCents ?? null, body.store || null, body.purchasedOn])).rows[0]);
    });
    return reply.code(201).send(created);
  });

  app.patch('/purchases/:id', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const body = updatePurchaseBody.parse(req.body);
    return db.withUser(req.userId, async (tx) => {
      const current = await readActive(tx, id, true);
      if (body.stageId && body.stageId !== current.stage_id) {
        const [from, to] = [await requireActiveStage(tx, current.stage_id), await requireActiveStage(tx, body.stageId)];
        if (from.project_id !== to.project_id) throw notFound();
      }
      await patchRow(tx, 'purchases', id, {
        stage_id: body.stageId, name: body.name, details: body.details, quantity: body.quantity, unit: body.unit,
        total_cents: body.totalCents, store: body.store, purchased_on: body.purchasedOn,
      });
      return toPurchase(await readActive(tx, id));
    });
  });

  /** Adjunta un archivo ya subido con la misma firma y verificación que las fotos de la obra. */
  app.post('/purchases/:id/image', auth, async (req) => {
    const { id } = idParams.parse(req.params);
    const { uploadId } = purchaseImageBody.parse(req.body);
    const first = await db.withUser(req.userId, async (tx) => {
      const row = await readActive(tx, id);
      const intent = await readIntent(tx, uploadId, false);
      if (!intent) throw notFound();
      return { row, intent };
    });
    // Repetir tras perder señal devuelve lo mismo.
    if (first.intent.confirmed_at) {
      if (first.row.image_public_id !== first.intent.cloudinary_public_id) throw notFound();
      return toPurchase(first.row);
    }
    const resource = await verifyArrival(cloudinary, first.intent, req.log);
    const { saved, replaced } = await db.withUser(req.userId, async (tx) => {
      const intent = await readIntent(tx, uploadId, true);
      const row = await readActive(tx, id, true);
      if (intent.confirmed_at) {
        if (row.image_public_id !== intent.cloudinary_public_id) throw notFound();
        return { saved: row, replaced: null };
      }
      await tx.query('UPDATE upload_intents SET confirmed_at = now() WHERE id = $1', [uploadId]);
      await patchRow(tx, 'purchases', id, { image_public_id: intent.cloudinary_public_id, image_bytes: resource.bytes });
      return { saved: await readActive(tx, id), replaced: row.image_public_id as string | null };
    });
    // La compra ya apunta a la imagen nueva; si esto falla solo queda un archivo suelto.
    if (replaced) await cloudinary.destroy(replaced).catch(() => req.log.warn('orphan_purchase_image'));
    return toPurchase(saved);
  });
}
