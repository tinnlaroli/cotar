import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDb } from './db/pools.ts';
import { createCloudinary } from './integrations/cloudinary.ts';
import { schedulePurge } from './jobs/purge.ts';
import { createMailer } from './integrations/mailer.ts';

const config = loadConfig();
const db = createDb(config);
const cloudinary = createCloudinary(config);
const app = await buildApp({ config, db, cloudinary, mailer: createMailer(config) });
await app.listen({ port: config.PORT, host: config.HOST });
schedulePurge({ db, cloudinary, log: app.log });

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    void app.close().then(() => db.close()).then(() => process.exit(0));
  });
}
