import { randomBytes } from 'node:crypto';
import pg from 'pg';

export const ROLES = ['app', 'public', 'system'] as const;
export type RoleUrls = { DATABASE_URL_APP: string; DATABASE_URL_PUBLIC: string; DATABASE_URL_SYSTEM: string };

/**
 * Conexión directa y con el certificado verificado. Neon entrega por defecto la dirección con
 * pooler, que no sirve para migrar: el candado de la migración vive en la sesión.
 */
export function directUrl(value: string): string {
  const url = new URL(value);
  url.hostname = url.hostname.replace(/-pooler(?=\.)/, '');
  url.searchParams.delete('channel_binding');
  if (url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'verify-full');
  return url.href;
}

/** Da a cada rol de la aplicación una contraseña nueva y devuelve sus conexiones. */
export async function enableRoles(adminUrl: string): Promise<RoleUrls> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const urls: Record<string, string> = {};
    for (const role of ROLES) {
      const url = new URL(adminUrl);
      url.username = `cotar_${role}`;
      url.password = randomBytes(24).toString('hex'); // Hexadecimal: no necesita escaparse en el SQL.
      await admin.query(`ALTER ROLE cotar_${role} LOGIN PASSWORD '${url.password}'`);
      urls[`DATABASE_URL_${role.toUpperCase()}`] = url.href;
    }
    return urls as RoleUrls;
  } finally {
    await admin.end();
  }
}
