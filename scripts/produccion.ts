// npm run produccion: migra la base publicada y, la primera vez, crea sus tres accesos.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { migrate } from '../apps/api/src/db/migrate.ts';
import { directUrl, enableRoles, ROLES } from '../apps/api/src/db/roles.ts';

const file = join(fileURLToPath(new URL('..', import.meta.url)), '.env.produccion');
const TEMPLATE = `# Conexiones de la base publicada. Privado: git lo ignora. No lo compartas.
# Pega aquí la "Connection string" de Neon, después del signo =
DATABASE_URL_ADMIN=
`;

async function main() {
  if (!existsSync(file)) writeFileSync(file, TEMPLATE, { mode: 0o600 });
  const text = readFileSync(file, 'utf8');
  const env = parseEnv(text);
  if (!env.DATABASE_URL_ADMIN) {
    throw new Error('Pega la conexión de Neon en .env.produccion, después de DATABASE_URL_ADMIN=, guarda y repite el comando.');
  }
  if (!/^postgres(ql)?:\/\//.test(env.DATABASE_URL_ADMIN)) throw new Error('DATABASE_URL_ADMIN debe empezar con postgresql://');
  const admin = directUrl(env.DATABASE_URL_ADMIN);

  const applied = await migrate(admin);
  console.log(applied.length ? `\n  Migraciones aplicadas: ${applied.join(', ')}` : '\n  La base ya estaba al día.');

  const names = ROLES.map((r) => `DATABASE_URL_${r.toUpperCase()}`);
  let urls: Record<string, string | undefined> = env;
  if (!names.every((n) => env[n])) {
    urls = await enableRoles(admin);
    const kept = text.split(/\r?\n/).filter((l) => !names.some((n) => l.startsWith(`${n}=`))).join('\n').trimEnd();
    writeFileSync(file, `${kept}\n\n# Copia estas tres en Render\n${names.map((n) => `${n}=${urls[n]}`).join('\n')}\n`, { mode: 0o600 });
    console.log('  Accesos creados y guardados en .env.produccion.');
  }

  // Cada acceso entra, y ninguno ve obras sin identificarse.
  for (const name of names) {
    const client = new pg.Client({ connectionString: urls[name] });
    await client.connect();
    const role = (await client.query('SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = current_user')).rows[0];
    const seen = await client.query('SELECT 1 FROM purchases LIMIT 1').then((r) => r.rowCount, () => 0);
    await client.end();
    if (role.unsafe || (seen && name !== 'DATABASE_URL_SYSTEM')) throw new Error(`${name} tiene más permisos de los debidos. No publiques.`);
  }
  console.log('  Los tres accesos funcionan y están aislados.\n');
}

// Solo el motivo: la conexión completa lleva la contraseña.
await main().catch((err: Error) => { console.error(`\n  ${err.message || 'No se pudo conectar a la base.'}\n`); process.exitCode = 1; });
