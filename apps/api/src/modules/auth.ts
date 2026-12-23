import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  deleteAccountBody, meResponse, requestCodeBody, sessionResponse, updateMeBody, verifyCodeBody,
} from '@cotar/shared';
import { AppError } from '../errors.ts';
import { audit, STORED_BYTES } from '../db/sql.ts';
import type { Deps } from '../app.ts';

const sha256 = (value: string) => createHash('sha256').update(value).digest();
const SESSION_DAYS = 90;

export const cookieName = (production: boolean) => (production ? '__Host-cotar_session' : 'cotar_session');

declare module 'fastify' {
  interface FastifyRequest { userId: string }
}

export function createSessionGuard({ config, db }: Deps) {
  const cookie = cookieName(config.NODE_ENV === 'production');
  return async (req: FastifyRequest) => {
    const token = req.cookies[cookie];
    const userId = token && await db.withSystem(async (tx) => {
      const hash = sha256(token);
      const found = await tx.query<{ user_id: string; stale: boolean }>(
        `SELECT user_id, last_seen_at < now() - interval '1 hour' AS stale FROM sessions
         WHERE token_hash = $1 AND expires_at > now() AND last_seen_at > now() - interval '30 days'`, [hash]);
      const session = found.rows[0];
      if (session?.stale) await tx.query('UPDATE sessions SET last_seen_at = now() WHERE token_hash = $1', [hash]);
      return session?.user_id;
    });
    if (!userId) throw new AppError(401, 'UNAUTHENTICATED', 'Entra a tu cuenta para continuar.');
    req.userId = userId;
  };
}

export function authRoutes(app: FastifyInstance, deps: Deps) {
  const { config, db, mailer, requireSession } = deps;
  const production = config.NODE_ENV === 'production';
  const cookie = cookieName(production);
  const cookieOptions = { path: '/', httpOnly: true, secure: production, sameSite: 'lax' as const };
  const hashCode = (email: string, code: string) =>
    createHmac('sha256', config.CODE_PEPPER).update(`${email}:${code}`).digest();
  const clearCookie = (reply: FastifyReply) => reply.clearCookie(cookie, cookieOptions);

  app.post('/auth/code', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const { email } = requestCodeBody.parse(req.body);
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const created = await db.withSystem(async (tx) => {
      // Serializa por correo: peticiones simultáneas no pueden saltarse el límite.
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [email]);
      if (!config.OPEN_SIGNUP && config.ALLOWED_EMAILS.length && !config.ALLOWED_EMAILS.includes(email)) {
        const known = await tx.query('SELECT 1 FROM users WHERE email = $1', [email]);
        if (!known.rowCount) return false;
      }
      const recent = await tx.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM login_codes
         WHERE email = $1 AND created_at > now() - interval '15 minutes'`, [email]);
      if (recent.rows[0]!.n >= 3) return false;
      await tx.query('UPDATE login_codes SET consumed_at = now() WHERE email = $1 AND consumed_at IS NULL', [email]);
      await tx.query(
        `INSERT INTO login_codes (email, code_hash, expires_at) VALUES ($1, $2, now() + interval '10 minutes')`,
        [email, hashCode(email, code)]);
      return true;
    });
    // Sin esperar el envío: el tiempo de respuesta no debe revelar si el correo existe.
    if (created) mailer.sendCode(email, code).catch((err: Error) => req.log.error({ reason: err.message }, 'code_not_sent'));
    else req.log.warn('code_not_created');
    return reply.code(202).send({});
  });

  app.post('/auth/verify', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (req, reply) => {
    const { email, code, name } = verifyCodeBody.parse(req.body);
    const invalid = new AppError(401, 'INVALID_CODE', 'El código no es correcto o ya venció.');

    // El intento se descuenta y se guarda ANTES de comparar, en un solo UPDATE atómico.
    const attempt = await db.withSystem(async (tx) => (await tx.query<{ id: string; code_hash: Buffer }>(
      `UPDATE login_codes SET attempts = attempts + 1
       WHERE id = (SELECT id FROM login_codes WHERE email = $1 ORDER BY created_at DESC LIMIT 1)
         AND attempts < 5 AND consumed_at IS NULL AND expires_at > now()
       RETURNING id, code_hash`, [email])).rows[0]);
    if (!attempt || !timingSafeEqual(attempt.code_hash, hashCode(email, code))) {
      req.log.warn('code_rejected');
      throw invalid;
    }

    const token = randomBytes(32).toString('base64url');
    const previous = req.cookies[cookie];
    const user = await db.withSystem(async (tx) => {
      const find = () => tx.query<{ id: string; name: string; email: string }>(
        'SELECT id, name, email FROM users WHERE email = $1', [email]);
      let found = (await find()).rows[0];
      // Solo lo ve quien ya demostró tener el correo. El código sigue vigente.
      if (!found && !name) throw new AppError(409, 'NAME_REQUIRED', 'Dinos tu nombre para crear la cuenta.');
      const consumed = await tx.query(
        'UPDATE login_codes SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL', [attempt.id]);
      if (!consumed.rowCount) throw invalid;
      if (!found) {
        await tx.query('INSERT INTO users (name, email) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING', [name, email]);
        found = (await find()).rows[0]!;
      }
      if (previous) await tx.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(previous)]);
      // Entrar antes de los 30 días cancela la eliminación. Sus obras siguen en la papelera.
      await tx.query('UPDATE users SET delete_requested_at = NULL WHERE id = $1 AND delete_requested_at IS NOT NULL', [found.id]);
      await tx.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
        [sha256(token), found.id, SESSION_DAYS]);
      await tx.query("INSERT INTO audit_log (user_id, action) VALUES ($1, 'auth.login')", [found.id]);
      return found;
    });
    reply.setCookie(cookie, token, { ...cookieOptions, maxAge: SESSION_DAYS * 86_400 });
    return sessionResponse.parse({ user });
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[cookie];
    if (token) await db.withSystem((tx) => tx.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]));
    return clearCookie(reply).code(204).send();
  });

  app.post('/auth/logout-all', { preHandler: requireSession }, async (req, reply) => {
    await db.withSystem(async (tx) => {
      await tx.query('DELETE FROM sessions WHERE user_id = $1', [req.userId]);
      await tx.query("INSERT INTO audit_log (user_id, action) VALUES ($1, 'auth.logout_all')", [req.userId]);
    });
    return clearCookie(reply).code(204).send();
  });

  app.get('/me', { preHandler: requireSession }, async (req) => db.withUser(req.userId, async (tx) => {
    const user = (await tx.query('SELECT id, name, email FROM users')).rows[0];
    const usage = await tx.query<{ bytes: string }>(`SELECT ${STORED_BYTES} AS bytes`);
    const copies = (await tx.query(
      `SELECT count(*)::int AS photos, (count(*) FILTER (WHERE copied_at IS NULL))::int AS pending,
              (count(*) FILTER (WHERE NOT is_original))::int AS reduced FROM photos WHERE deleted_at IS NULL`)).rows[0];
    return meResponse.parse({
      user, usage: { bytes: Number(usage.rows[0]!.bytes), limitBytes: config.USER_QUOTA_BYTES },
      maxUploadBytes: config.MAX_UPLOAD_BYTES, copies,
    });
  }));

  app.patch('/me', { preHandler: requireSession }, async (req) => {
    const { name } = updateMeBody.parse(req.body);
    const user = await db.withUser(req.userId, async (tx) =>
      (await tx.query('UPDATE users SET name = $1 RETURNING id, name, email', [name])).rows[0]);
    return sessionResponse.parse({ user });
  });

  /** Todo va a la papelera y el enlace público muere ya; la purga lo borra a los 30 días. */
  app.delete('/me', { preHandler: requireSession }, async (req, reply) => {
    const body = deleteAccountBody.parse(req.body);
    await db.withUser(req.userId, async (tx) => {
      const me = (await tx.query('SELECT email FROM users')).rows[0];
      if (me.email !== body.email) throw new AppError(400, 'EMAIL_MISMATCH', 'Ese no es el correo de tu cuenta.');
      await tx.query('UPDATE projects SET deleted_at = now(), is_share_enabled = false WHERE deleted_at IS NULL');
      await audit(tx, req.userId, 'account.delete_requested');
    });
    await db.withSystem(async (tx) => {
      await tx.query('UPDATE users SET delete_requested_at = now() WHERE id = $1', [req.userId]);
      await tx.query('DELETE FROM sessions WHERE user_id = $1', [req.userId]);
    });
    return clearCookie(reply).code(204).send();
  });
}
