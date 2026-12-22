import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { createCloudinary } from '../src/integrations/cloudinary.ts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const c = createCloudinary({ CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' } as Config);
const reply = (status: number, body: unknown) => { globalThis.fetch = async () => Response.json(body, { status }); };
const good = {
  public_id: 'a/b', type: 'authenticated', format: 'jpg', bytes: 5, width: 1, height: 1,
  secure_url: 'https://res.cloudinary.com/demo/x.jpg',
};

test('una foto borrada que sigue en el backup no cuenta como existente', async () => {
  reply(200, { ...good, bytes: 0, placeholder: true, backup: true });
  assert.equal(await c.getResource('a/b'), null);
});
test('solo 404 significa "no existe"; una respuesta rara o caída se niega', async () => {
  reply(404, {});
  assert.equal(await c.getResource('a/b'), null);
  for (const [status, body] of [[500, {}], [401, {}], [200, null], [200, { ...good, type: 'upload' }], [200, { ...good, public_id: 'otra' }]] as const) {
    reply(status, body);
    await assert.rejects(c.getResource('a/b'), { status: 503 });
  }
  globalThis.fetch = async () => { throw new Error('red'); };
  await assert.rejects(c.getResource('a/b'), { status: 503 });
});
