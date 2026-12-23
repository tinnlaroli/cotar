import type { Tx } from './pools.ts';

/** Todo lo que ocupa espacio en la cuenta, también lo que está en la papelera. */
export const STORED_BYTES = `((SELECT coalesce(sum(bytes), 0) FROM photos)
  + (SELECT coalesce(sum(image_bytes), 0) FROM purchases))`;

/** Bitácora de seguridad. Sin tokens, correos ni URLs firmadas. */
export const audit = (tx: Tx, userId: string, action: string, entityId?: string) =>
  tx.query('INSERT INTO audit_log (user_id, action, entity_id) VALUES ($1, $2, $3)', [userId, action, entityId ?? null]);

type Table = 'projects' | 'stages' | 'photos' | 'purchases';

/**
 * Cambia solo las columnas con valor; '' se guarda como NULL. Las columnas salen siempre
 * del código, nunca de la petición. Devuelve false si no existe, es ajena o está en la papelera.
 */
export async function patchRow(tx: Tx, table: Table, id: string, values: Record<string, unknown>): Promise<boolean> {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined);
  const set = entries.map(([column], i) => `${column} = $${i + 2}`).join(', ');
  const alive = {
    projects: 'true',
    stages: 'project_id IN (SELECT id FROM projects WHERE deleted_at IS NULL)',
    photos: ACTIVE_STAGE, purchases: ACTIVE_STAGE,
  }[table];
  const res = await tx.query(
    `UPDATE ${table} SET ${set} WHERE id = $1 AND deleted_at IS NULL AND ${alive}`,
    [id, ...entries.map(([, v]) => (v === '' ? null : v))]);
  return res.rowCount === 1;
}

/** La etapa y su obra siguen activas: nada dentro de algo borrado se edita ni se restaura suelto. */
export const ACTIVE_STAGE = `stage_id IN (SELECT s.id FROM stages s JOIN projects p ON p.id = s.project_id
  WHERE s.deleted_at IS NULL AND p.deleted_at IS NULL)`;

export async function purchaseTotals(tx: Tx, where: 's.id = $1' | 's.project_id = $1', id: string) {
  const row = (await tx.query(
    `SELECT count(*)::int AS count, coalesce(sum(c.total_cents), 0) AS total,
            (count(*) FILTER (WHERE c.total_cents IS NULL))::int AS unpriced
     FROM purchases c JOIN stages s ON s.id = c.stage_id AND s.deleted_at IS NULL
     WHERE ${where} AND c.deleted_at IS NULL`, [id])).rows[0];
  return { count: row.count as number, totalCents: Number(row.total), unpriced: row.unpriced as number };
}
