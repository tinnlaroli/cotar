import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db/pools.ts';
import type { Cloudinary } from '../integrations/cloudinary.ts';

interface PurgeDeps { db: Db; cloudinary: Pick<Cloudinary, 'destroy'>; log: Pick<FastifyBaseLogger, 'info' | 'error'> }

/**
 * Borra para siempre lo que lleva más de 30 días en la papelera. El plazo lo impone la base (RLS).
 * Primero Cloudinary y luego la fila: si algo falla en medio, la siguiente corrida lo repite sin daño.
 */
export async function purge({ db, cloudinary, log }: PurgeDeps) {
  const counts = { files: 0, failed: 0, stages: 0, projects: 0, users: 0 };
  const sources = [
    ['photos', 'cloudinary_public_id', 'id IN (SELECT app.purgeable_photo_ids())'],
    ['purchases', 'image_public_id', 'id IN (SELECT app.purgeable_purchase_ids())'],
    // Subidas que nunca se confirmaron. Las confirmadas ya son fotos: solo se borra el registro.
    ['upload_intents', 'CASE WHEN confirmed_at IS NULL THEN cloudinary_public_id END', "expires_at < now() - interval '1 day'"],
  ] as const;
  for (const [table, file, due] of sources) {
    const rows = await db.withSystem(async (tx) => (await tx.query<{ id: string; file: string | null }>(
      `SELECT id, ${file} AS file FROM ${table} WHERE ${due}`)).rows);
    for (const row of rows) {
      try {
        // Pudo restaurarse desde que se armó la lista: se comprueba justo antes de tocar el archivo.
        const still = await db.withSystem((tx) => tx.query(`SELECT 1 FROM ${table} WHERE id = $1 AND ${due}`, [row.id]));
        if (!still.rowCount) continue;
        if (row.file) await cloudinary.destroy(row.file);
        await db.withSystem((tx) => tx.query(`DELETE FROM ${table} WHERE id = $1 AND ${due}`, [row.id]));
        if (row.file) counts.files++;
      } catch { counts.failed++; }
    }
  }
  await db.withSystem(async (tx) => {
    counts.stages = (await tx.query(
      `DELETE FROM stages s WHERE id IN (SELECT app.purgeable_stage_ids())
       AND NOT EXISTS (SELECT 1 FROM photos WHERE stage_id = s.id) AND NOT EXISTS (SELECT 1 FROM purchases WHERE stage_id = s.id)`)).rowCount ?? 0;
    counts.projects = (await tx.query(
      `DELETE FROM projects p WHERE deleted_at < now() - interval '30 days'
       AND NOT EXISTS (SELECT 1 FROM stages WHERE project_id = p.id)`)).rowCount ?? 0;
    counts.users = (await tx.query(
      `DELETE FROM users u WHERE delete_requested_at < now() - interval '30 days'
       AND NOT EXISTS (SELECT 1 FROM projects WHERE owner_id = u.id)`)).rowCount ?? 0;
    await tx.query("DELETE FROM sessions WHERE expires_at < now() OR last_seen_at < now() - interval '30 days'");
    await tx.query("DELETE FROM login_codes WHERE created_at < now() - interval '1 day'");
    if (Object.values(counts).some(Boolean)) {
      await tx.query("INSERT INTO audit_log (action, metadata) VALUES ('system.purged', $1)", [counts]);
    }
  });
  if (counts.failed) log.error(counts, 'purge_incomplete');
  else log.info(counts, 'purge_done');
  return counts;
}

/** Al minuto de arrancar y cada 24 h: un servidor gratuito se duerme y no llega a una hora fija. */
export function schedulePurge(deps: PurgeDeps) {
  const run = () => void purge(deps).catch((err: Error) => deps.log.error({ reason: err.message }, 'purge_failed'));
  setTimeout(run, 60_000).unref();
  setInterval(run, 24 * 3_600_000).unref();
}
