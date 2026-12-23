// npm run dev: PostgreSQL local, API y web, sin Docker ni cuentas adicionales.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const data = join(root, '.data');
if (!existsSync(join(root, '.env'))) throw new Error('Falta .env. Copia .env.example y llena los valores.');
process.loadEnvFile(join(root, '.env'));

// Dos copias chocarían en los mismos puertos; PostgreSQL solo diría "undefined".
const inUse = (port: number, host: string) => new Promise<boolean>((resolve) => {
  const socket = connect({ port, host, timeout: 1000 });
  const done = (used: boolean) => { socket.destroy(); resolve(used); };
  socket.once('connect', () => done(true)).once('error', () => done(false)).once('timeout', () => done(false));
});
const busy: number[] = [];
for (const port of [5173, 3000, 54329]) {
  if (await inUse(port, '127.0.0.1') || await inUse(port, '::1')) busy.push(port);
}
if (busy.length) {
  console.error(busy.length === 3
    ? '\n  Cotar ya está encendido. Ábrelo en http://localhost:5173\n  Para usar esta terminal, apaga primero el otro.\n'
    : `\n  No se puede iniciar: otro programa usa el puerto ${busy.join(', ')}.\n  Ciérralo y vuelve a intentar.\n`);
  process.exit(1);
}

mkdirSync(data, { recursive: true });
const secretsFile = join(data, 'dev-secrets.json');
if (!existsSync(secretsFile)) {
  writeFileSync(secretsFile, JSON.stringify({
    dbPassword: randomBytes(18).toString('hex'), codePepper: randomBytes(32).toString('hex'),
  }), { mode: 0o600 });
}
const secrets = JSON.parse(readFileSync(secretsFile, 'utf8')) as { dbPassword: string; codePepper: string };

console.log('Iniciando PostgreSQL local…');
const { startLocalDb } = await import('../apps/api/src/db/embedded.ts');
const db = await startLocalDb({ dir: join(data, 'pg'), port: 54329, password: secrets.dbPassword, persistent: true });

const viteDir = dirname(createRequire(join(root, 'apps/web/package.json')).resolve('vite/package.json'));
const env = {
  ...process.env, ...db.env, NODE_ENV: 'development', PORT: '3000',
  APP_ORIGIN: 'http://localhost:5173', CODE_PEPPER: secrets.codePepper,
};
const run = (args: string[], cwd: string, childEnv: NodeJS.ProcessEnv) =>
  spawn(process.execPath, args, { cwd, env: childEnv, stdio: 'inherit' });
const children: ChildProcess[] = [
  run(['--watch', '--watch-preserve-output', 'apps/api/src/server.ts'], root, env),
  // Vite no recibe secretos.
  run([join(viteDir, 'bin/vite.js'), '--port', '5173', '--strictPort'], join(root, 'apps/web'),
    { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP }),
];
console.log('\n  Cotar: http://localhost:5173  (Ctrl+C para detener)\n');

let stopping = false;
const stop = async (code: number) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  await db.stop().catch(() => {});
  process.exit(code);
};
for (const child of children) child.on('exit', (code) => void stop(code ?? 0));
process.on('SIGINT', () => void stop(0));
process.on('SIGTERM', () => void stop(0));
