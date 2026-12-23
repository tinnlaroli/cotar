import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { Config } from './config.ts';
import type { Db } from './db/pools.ts';
import { AppError } from './errors.ts';
import type { Cloudinary } from './integrations/cloudinary.ts';
import type { Mailer } from './integrations/mailer.ts';
import { exportRoutes } from './modules/export.ts';
import { authRoutes, cookieName, createSessionGuard } from './modules/auth.ts';
import { pairRoutes } from './modules/pairs.ts';
import { photoRoutes } from './modules/photos.ts';
import { projectRoutes } from './modules/projects.ts';
import { purchaseRoutes } from './modules/purchases.ts';
import { shareRoutes } from './modules/share.ts';
import { trashRoutes } from './modules/trash.ts';

import { publicShareRoutes } from './public/share.ts';

export interface Services { config: Config; db: Db; cloudinary: Cloudinary; mailer: Mailer }
export interface Deps extends Services { requireSession: (req: FastifyRequest) => Promise<void> }

/** El token del enlace público abre la obra: no debe quedar en los registros. */
export const safePath = (url: string) => url.split('?')[0]!.replace(/^(\/api\/public\/share\/|\/s\/)[^/]+/, '$1[redacted]');

const WEB_DIST = fileURLToPath(new URL('../../web/dist/', import.meta.url));

export async function buildApp(services: Services) {
  const { config } = services;
  const production = config.NODE_ENV === 'production';
  const app = Fastify({
    trustProxy: (_address: string, hop: number) => hop < config.TRUST_PROXY_HOPS,
    bodyLimit: 64 * 1024,
    genReqId: () => randomUUID(),
    logger: config.NODE_ENV === 'test' ? false : {
      level: production ? 'info' : 'warn',
      serializers: {
        // Sin query, cuerpo, cookies ni IP: nada de esto debe quedar en los registros.
        req: (req: FastifyRequest) => ({ method: req.method, path: safePath(req.url) }),
      },
    },
  });
  // Solo JSON. text/plain permitiría peticiones entre sitios sin preflight.
  app.removeContentTypeParser('text/plain');

  app.setErrorHandler((err: FastifyError | AppError | ZodError, req, reply) => {
    const send = (status: number, code: string, message: string) =>
      reply.code(status).send({ error: { code, message, requestId: req.id } });
    if (err instanceof AppError) return send(err.status, err.code, err.message);
    if (err instanceof ZodError) {
      // Un id mal formado en la ruta se trata como inexistente.
      if (err.issues.every((i) => i.path[0] === 'id' && i.code === 'invalid_format')) {
        return send(404, 'NOT_FOUND', 'No encontramos lo que buscas.');
      }
      return send(400, 'INVALID_REQUEST', err.issues[0]?.message ?? 'Revisa los datos.');
    }
    if ('statusCode' in err && err.statusCode === 429) {
      return send(429, 'TOO_MANY_REQUESTS', 'Demasiados intentos. Espera un momento.');
    }
    if ('statusCode' in err && err.statusCode && err.statusCode < 500) {
      return send(err.statusCode, 'INVALID_REQUEST', 'La petición no es válida.');
    }
    req.log.error({ err: { message: err.message, code: err.code, stack: err.stack } }, 'unhandled');
    return send(500, 'INTERNAL', 'Algo falló de nuestro lado. Intenta de nuevo.');
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"],
        imgSrc: ["'self'", 'blob:', 'https://res.cloudinary.com'],
        connectSrc: ["'self'", 'https://api.cloudinary.com'],
        manifestSrc: ["'self'"], workerSrc: ["'self'"], baseUri: ["'none'"],
        formAction: ["'self'"], frameAncestors: ["'none'"],
      },
    },
    strictTransportSecurity: production && { maxAge: 31_536_000, includeSubDomains: true },
    referrerPolicy: { policy: 'no-referrer' },
  });
  app.addHook('onSend', async (_req, reply) => {
    reply.header('Permissions-Policy', 'camera=(self), geolocation=(), microphone=()');
  });
  await app.register(cookie);
  const sessionCookie = cookieName(production);
  await app.register(rateLimit, {
    max: 300, timeWindow: '1 minute',
    // Las rutas de acceso y las públicas siempre cuentan por IP: una cookie inventada no abre un cupo nuevo.
    keyGenerator: (req) => (/^\/api\/(auth|public)\//.test(req.url) ? req.ip : req.cookies[sessionCookie] ?? req.ip),
  });

  await app.register(async (api) => {
    api.addHook('onRequest', async (req, reply) => {
      reply.header('Cache-Control', 'no-store');
      if (req.method === 'GET' || req.method === 'HEAD') return;
      if (req.headers.origin !== config.APP_ORIGIN) {
        throw new AppError(403, 'BAD_ORIGIN', 'La petición no viene de Cotar.');
      }
      if (!req.headers['content-type']?.startsWith('application/json')) {
        throw new AppError(415, 'JSON_REQUIRED', 'La petición debe ser JSON.');
      }
    });
    // Devuelve a quien pregunta su propia dirección: así `npm run revisar` valida TRUST_PROXY_HOPS.
    api.get('/health', async (req) => ({ ok: true, ip: req.ip, forwarded: req.headers['x-forwarded-for'] ?? null }));
    const deps: Deps = { ...services, requireSession: createSessionGuard(services as Deps) };
    authRoutes(api, deps);
    projectRoutes(api, deps);
    photoRoutes(api, deps);
    pairRoutes(api, deps);
    purchaseRoutes(api, deps);
    trashRoutes(api, deps);
    shareRoutes(api, deps);
    exportRoutes(api, deps);
    publicShareRoutes(api, services);
  }, { prefix: '/api' });

  const hasWeb = existsSync(WEB_DIST);
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: WEB_DIST, wildcard: false,
      setHeaders: (reply, path) => {
        const hashed = /[\\/]assets[\\/]/.test(path);
        reply.header('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }
  app.setNotFoundHandler((req, reply) => {
    // Un archivo compilado que ya no existe es un 404, no la página de inicio.
    if (req.url.startsWith('/s/')) reply.header('X-Robots-Tag', 'noindex, nofollow');
    if (hasWeb && req.method === 'GET' && !/^\/(api|assets)\//.test(req.url)) return reply.sendFile('index.html');
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'No encontramos lo que buscas.', requestId: req.id } });
  });
  return app;
}
