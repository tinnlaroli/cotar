// npm run copia [-- carpeta]      guarda originales y datos fuera de Cloudinary
// npm run restaurar [-- carpeta]  los regresa a una base vacía
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createCloudinary } from '../apps/api/src/integrations/cloudinary.ts';
import { directUrl } from '../apps/api/src/db/roles.ts';
import { copyAll, restoreAll } from '../apps/api/src/jobs/copy.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
// Las variables que ya vienen definidas (copia:produccion) no se pisan.
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
const args = process.argv.slice(2);
const restoring = args[0] === 'restaurar';
const dir = resolve(args[restoring ? 1 : 0] ?? process.env.COPIA_DIR ?? join(homedir(), process.env.DATABASE_URL_ADMIN ? 'Cotar-copia-produccion' : 'Cotar-copia'));

async function connect() {
  const open = async (connectionString: string) => {
    const client = new pg.Client({ connectionString });
    await client.connect();
    return client;
  };
  if (process.env.DATABASE_URL_ADMIN) return { db: await open(directUrl(process.env.DATABASE_URL_ADMIN)), stop: async () => {} };
  const { dbPassword: password } = JSON.parse(readFileSync(join(root, '.data/dev-secrets.json'), 'utf8')) as { dbPassword: string };
  const running = await open(`postgres://postgres:${password}@127.0.0.1:54329/cotar`).catch(() => null);
  if (running) return { db: running, stop: async () => {} };
  const { startLocalDb } = await import('../apps/api/src/db/embedded.ts');
  const local = await startLocalDb({ dir: join(root, '.data/pg'), port: 54329, password, persistent: true });
  return { db: await open(local.adminUrl), stop: local.stop };
}

const need = (name: string) => process.env[name] || (() => { throw new Error(`Falta ${name} en .env`); })();
const cloudinary = createCloudinary({
  CLOUDINARY_CLOUD_NAME: need('CLOUDINARY_CLOUD_NAME'), CLOUDINARY_API_KEY: need('CLOUDINARY_API_KEY'),
  CLOUDINARY_API_SECRET: need('CLOUDINARY_API_SECRET'),
});
const { db, stop } = await connect();
try {
  if (restoring) {
    const r = await restoreAll(db, cloudinary, dir);
    if (r.failed) process.exitCode = 1;
    console.log(`\n  Datos restaurados de ${r.data}.\n  Archivos: ${r.uploaded} subidos, ${r.present} ya estaban, ${r.failed} con error.\n`);
  } else {
    const r = await copyAll(db, cloudinary, dir);
    if (r.failed) process.exitCode = 1;
    console.log(`\n  Segunda copia en ${dir}\n  ${r.copied} archivos nuevos, ${r.already} ya estaban, ${r.failed} con error.`);
    console.log(r.failed ? '  Vuelve a ejecutarlo para completar lo que falta.\n' : '  Todo tiene segunda copia.\n');
  }
} catch (err) {
  console.error(`\n  ${(err as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await db.end();
  await stop();
}
