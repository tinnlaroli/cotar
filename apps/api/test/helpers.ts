import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startLocalDb } from '../src/db/embedded.ts';

const freePort = () => new Promise<number>((resolve, reject) => {
  const server = createServer().on('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = server.address() as AddressInfo;
    server.close(() => resolve(port));
  });
});

/** PostgreSQL real, vacío y desechable, con las migraciones aplicadas. */
export async function startTestDb() {
  const dir = await mkdtemp(join(tmpdir(), 'cotar-test-'));
  const db = await startLocalDb({
    dir: join(dir, 'pg'), port: await freePort(), password: randomBytes(12).toString('hex'), persistent: true,
  });
  return {
    ...db,
    stop: async () => {
      await db.stop();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
