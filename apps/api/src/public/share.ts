// Enlace público de solo lectura. Usa solo publicPool; el lint impide importar módulos con sesión.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { publicProject } from '@cotar/shared';
import type { Services } from '../app.ts';
import { notFound } from '../errors.ts';

const tokenParams = z.object({ token: z.uuid() });
const photoParams = tokenParams.extend({ ref: z.uuid(), size: z.enum(['thumb', 'view']) });

export function publicShareRoutes(app: FastifyInstance, { db, cloudinary }: Pick<Services, 'db' | 'cloudinary'>) {
  const limit = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });
  const hide = (reply: FastifyReply) => reply.header('X-Robots-Tag', 'noindex, nofollow');
  /** Mal formado, inexistente, revocado o caducado: siempre el mismo 404. */
  const parse = <S extends z.ZodType>(schema: S, value: unknown) => {
    const result = schema.safeParse(value);
    if (!result.success) throw notFound();
    return result.data;
  };

  app.get('/public/share/:token', limit(120), async (req, reply) => {
    hide(reply);
    const { token } = parse(tokenParams, req.params);
    const project = (await db.publicPool.query('SELECT share.get_project($1) AS project', [token])).rows[0]?.project;
    if (!project) throw notFound();
    return publicProject.parse(project);
  });

  app.get('/public/share/:token/photos/:ref/:size', limit(600), async (req, reply) => {
    hide(reply);
    const { token, ref, size } = parse(photoParams, req.params);
    const publicId = (await db.publicPool.query('SELECT share.get_photo_asset($1, $2) AS id', [token, ref])).rows[0]?.id;
    if (!publicId) throw notFound();
    const image = await cloudinary.fetchView(publicId, size, !!req.headers.accept?.includes('image/webp'));
    return reply.header('Cache-Control', 'private, max-age=300').header('Vary', 'Accept').type(image.type).send(image.body);
  });
}
