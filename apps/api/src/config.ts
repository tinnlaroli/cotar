import { z } from 'zod';

const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default('127.0.0.1'),
  /** Origen exacto de la web; toda petición que modifica datos debe venir de aquí. */
  APP_ORIGIN: z.url(),
  /** Proxies de confianza delante de la API (Render: 3). Define qué IP cuenta para los límites. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  DATABASE_URL_APP: z.string().min(1),
  DATABASE_URL_PUBLIC: z.string().min(1),
  DATABASE_URL_SYSTEM: z.string().min(1),
  CODE_PEPPER: z.string().min(32),
  CLOUDINARY_CLOUD_NAME: z.string().min(1),
  CLOUDINARY_API_KEY: z.string().min(1),
  CLOUDINARY_API_SECRET: z.string().min(1),
  /** Separa los archivos de cada entorno dentro de la misma cuenta. */
  CLOUDINARY_PREFIX: z.string().regex(/^[a-z0-9-]+$/).default('cotar-dev'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10_000_000),
  USER_QUOTA_BYTES: z.coerce.number().int().positive().default(10_000_000_000),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  /** Correos que pueden crear cuenta, separados por coma. */
  ALLOWED_EMAILS: z.string().default('').transform(
    (v) => v.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
  OPEN_SIGNUP: flag,
}).superRefine((c, ctx) => {
  if (c.NODE_ENV !== 'production') return;
  const need = (ok: unknown, path: string, message: string) => {
    if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
  };
  need(c.APP_ORIGIN.startsWith('https://'), 'APP_ORIGIN', 'debe usar https');
  need(c.RESEND_API_KEY, 'RESEND_API_KEY', 'es obligatorio en producción');
  need(c.MAIL_FROM, 'MAIL_FROM', 'es obligatorio en producción');
  need(c.ALLOWED_EMAILS.length > 0 || c.OPEN_SIGNUP, 'ALLOWED_EMAILS',
    'define quién puede entrar, o usa OPEN_SIGNUP=true a propósito');
  // Con otro usuario (el dueño de la base, por ejemplo) todo funcionaría, pero sin el aislamiento por cuenta.
  for (const [key, role] of [['DATABASE_URL_APP', 'cotar_app'], ['DATABASE_URL_PUBLIC', 'cotar_public'], ['DATABASE_URL_SYSTEM', 'cotar_system']] as const) {
    need(URL.canParse(c[key]) && new URL(c[key]).username === role, key, `debe entrar como ${role}; copia la de .env.produccion`);
  }
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const filled = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  // Render publica aquí la dirección del servicio; con dominio propio se define APP_ORIGIN.
  if (filled.RENDER_EXTERNAL_URL) filled.APP_ORIGIN ??= filled.RENDER_EXTERNAL_URL;
  const result = schema.safeParse(filled);
  if (!result.success) {
    // Solo nombres y motivo: nunca el valor recibido.
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Configuración incompleta:\n${lines.join('\n')}`);
  }
  return result.data;
}
