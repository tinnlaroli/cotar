import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { crc32 } from 'node:zlib';
import pg from 'pg';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createDb } from '../src/db/pools.ts';
import { AppError } from '../src/errors.ts';
import { createCloudinary, type Cloudinary, type CloudinaryResource } from '../src/integrations/cloudinary.ts';
import { purge } from '../src/jobs/purge.ts';
import { safePath } from '../src/app.ts';
import { startTestDb } from './helpers.ts';

const ORIGIN = 'http://localhost:5173';
const baseEnv = {
  NODE_ENV: 'test', APP_ORIGIN: ORIGIN, CODE_PEPPER: 'p'.repeat(32), CLOUDINARY_CLOUD_NAME: 'demo',
  CLOUDINARY_API_KEY: '123', CLOUDINARY_API_SECRET: 'secreto-de-prueba', MAX_UPLOAD_BYTES: '1000', USER_QUOTA_BYTES: '5000',
};

let pgServer: Awaited<ReturnType<typeof startTestDb>>;
let db: ReturnType<typeof createDb>;
let admin: pg.Client;
let app: Awaited<ReturnType<typeof buildApp>>;
const codes = new Map<string, string>();
const stored = new Map<string, CloudinaryResource>();
const destroyed: string[] = [];
const originals = new Map<string, Buffer>();
let outage = false;

before(async () => {
  pgServer = await startTestDb();
  const config = loadConfig({ ...baseEnv, ...pgServer.env });
  db = createDb(config);
  admin = new pg.Client({ connectionString: pgServer.adminUrl });
  await admin.connect();
  const cloudinary: Cloudinary = {
    ...createCloudinary(config),
    async getResource(id) {
      if (outage) throw new AppError(503, 'STORAGE_UNAVAILABLE', 'caído');
      return stored.get(id) ?? null;
    },
    async destroy(id) { if (outage) throw new AppError(503, 'STORAGE_UNAVAILABLE', 'caído'); destroyed.push(id); stored.delete(id); },
    async fetchOriginal(id) {
      const data = originals.get(id);
      if (!data) throw new AppError(503, 'STORAGE_UNAVAILABLE', 'caído');
      return data;
    },
    async fetchView(id, size, webp) { return { type: webp ? 'image/webp' : 'image/jpeg', body: Buffer.from(`${size}:${id}`) }; },
  };
  app = await buildApp({ config, db, cloudinary, mailer: { async sendCode(to, code) { codes.set(to, code); } } });
});
after(async () => {
  await app?.close(); await db?.close(); await admin?.end(); await pgServer?.stop();
});
beforeEach(() => { outage = false; });

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
let ip = 0;
async function call(method: Method, path: string, body?: unknown, cookie?: string, headers: Record<string, string> = {}) {
  const res = await app.inject({
    method, url: `/api${path}`, remoteAddress: `10.0.${ip >> 8}.${ip & 255}`,
    headers: {
      ...(method === 'GET' ? {} : { origin: ORIGIN, 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}), ...headers,
    },
    ...(method === 'GET' ? {} : { payload: JSON.stringify(body ?? {}) }),
  });
  return { status: res.statusCode, body: res.body ? res.json() : null, headers: res.headers, cookies: res.cookies };
}
async function login(email = `${randomUUID()}@example.test`) {
  ip++;
  assert.equal((await call('POST', '/auth/code', { email })).status, 202);
  const res = await call('POST', '/auth/verify', { email, code: codes.get(email), name: 'Prueba' });
  assert.equal(res.status, 200);
  return { email, cookie: `cotar_session=${res.cookies[0]!.value}`, setCookie: res.cookies[0]! };
}
async function workspace() {
  const user = await login();
  const project = await call('POST', '/projects', { name: 'Casa', stages: ['Techo', 'Pintura'] }, user.cookie);
  assert.equal(project.status, 201);
  const detail = await call('GET', `/projects/${project.body.id}`, undefined, user.cookie);
  return { ...user, projectId: project.body.id as string, stages: detail.body.stages as { id: string; name: string }[] };
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const file = (content: string, extra = {}) => ({ clientId: 'c1', mime: 'image/jpeg', bytes: 100, sha256: sha(content), ...extra });
const meta = { type: 'BEFORE', takenAt: '2026-12-01T10:00:00.000Z', takenAtSource: 'EXIF', isOriginal: true };
function arrive(publicId: string, extra: Partial<CloudinaryResource> = {}) {
  stored.set(publicId, {
    public_id: publicId, type: 'authenticated', format: 'jpg', bytes: 100, width: 40, height: 30,
    secure_url: `https://res.cloudinary.com/demo/image/authenticated/v1/${publicId}.jpg`, ...extra,
  });
}
async function upload(ws: { cookie: string }, stageId: string, content: string, extra = {}, info = {}) {
  const res = await call('POST', `/stages/${stageId}/uploads`, { files: [file(content, extra)] }, ws.cookie);
  assert.equal(res.status, 201);
  const ticket = res.body.uploads[0];
  arrive(ticket.fields.public_id);
  const done = await call('POST', `/uploads/${ticket.uploadId}/confirm`, { ...meta, ...info }, ws.cookie);
  assert.equal(done.status, 201);
  return { ticket, photo: done.body };
}

// ── Acceso ──
test('pide el nombre solo a cuentas nuevas y el código sirve una vez', async () => {
  ip++;
  const email = `${randomUUID()}@example.test`;
  await call('POST', '/auth/code', { email });
  const code = codes.get(email);
  assert.equal((await call('POST', '/auth/verify', { email, code })).body.error.code, 'NAME_REQUIRED');
  assert.equal((await call('POST', '/auth/verify', { email, code, name: 'Ana' })).status, 200);
  assert.equal((await call('POST', '/auth/verify', { email, code, name: 'Ana' })).status, 401);
});

test('cinco intentos por código, también en paralelo', async () => {
  ip++;
  const email = `${randomUUID()}@example.test`;
  await call('POST', '/auth/code', { email });
  const good = codes.get(email)!;
  const bad = good === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 8 }, () => call('POST', '/auth/verify', { email, code: bad, name: 'X' })));
  const { rows } = await admin.query('SELECT attempts FROM login_codes WHERE email = $1', [email]);
  assert.equal(rows[0].attempts, 5);
  assert.equal((await call('POST', '/auth/verify', { email, code: good, name: 'X' })).status, 401);
});

test('un código nuevo invalida el anterior, uno vencido no entra y hay máximo de tres', async () => {
  ip++;
  const email = `${randomUUID()}@example.test`;
  await call('POST', '/auth/code', { email });
  const first = codes.get(email)!;
  await call('POST', '/auth/code', { email });
  const second = codes.get(email)!;
  if (first !== second) assert.equal((await call('POST', '/auth/verify', { email, code: first, name: 'X' })).status, 401);
  await admin.query("UPDATE login_codes SET expires_at = now() - interval '1 second' WHERE email = $1", [email]);
  assert.equal((await call('POST', '/auth/verify', { email, code: second, name: 'X' })).status, 401);
  await call('POST', '/auth/code', { email });
  const third = codes.get(email);
  assert.equal((await call('POST', '/auth/code', { email })).status, 202, 'el límite no se delata');
  assert.equal(codes.get(email), third);
});

test('la cookie es HttpOnly, la base no guarda el token y salir lo invalida', async () => {
  const user = await login();
  assert.equal(user.setCookie.httpOnly, true);
  assert.equal(user.setCookie.sameSite, 'Lax');
  const { rows } = await admin.query("SELECT encode(token_hash, 'hex') AS h FROM sessions");
  assert.ok(rows.some((r) => r.h === sha(user.setCookie.value)));
  assert.equal((await call('GET', '/me', undefined, user.cookie)).status, 200);
  await call('POST', '/auth/logout', {}, user.cookie);
  assert.equal((await call('GET', '/me', undefined, user.cookie)).status, 401);
});

test('salir de todos los dispositivos y vencimiento por inactividad', async () => {
  const a = await login();
  const b = await login(a.email);
  assert.equal((await call('POST', '/auth/logout-all', {}, a.cookie)).status, 204);
  assert.equal((await call('GET', '/me', undefined, b.cookie)).status, 401);
  const c = await login();
  await admin.query(`UPDATE sessions SET last_seen_at = now() - interval '31 days'
    WHERE token_hash = $1`, [createHash('sha256').update(c.setCookie.value).digest()]);
  assert.equal((await call('GET', '/me', undefined, c.cookie)).status, 401);
});

// ── Peticiones ──
test('rechaza otro origen, contenido que no es JSON y campos desconocidos', async () => {
  const { cookie } = await login();
  assert.equal((await call('POST', '/projects', { name: 'x' }, cookie, { origin: 'https://malo.test' })).status, 403);
  assert.equal((await call('POST', '/projects', { name: 'x' }, cookie, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call('POST', '/projects', { name: 'x', owner_id: randomUUID() }, cookie)).status, 400);
  assert.equal((await call('POST', '/projects', { name: '   ' }, cookie)).status, 400);
});

test('con los tres saltos de Render, el límite cuenta a cada visitante y no cree direcciones inventadas', async () => {
  const config = loadConfig({ ...baseEnv, ...pgServer.env, TRUST_PROXY_HOPS: '3' });
  const behind = await buildApp({ config, db, cloudinary: createCloudinary(config), mailer: { async sendCode() {} } });
  // La conexión llega del último proxy; la cadena trae, en orden: lo que inventó el visitante, el visitante y dos proxies.
  const left = async (forged: string, visitor: string) => {
    const res = await behind.inject({ url: '/api/health', remoteAddress: '10.9.9.9', headers: { 'x-forwarded-for': `${forged}, ${visitor}, 172.70.0.1, 10.1.1.1` } });
    assert.deepEqual(res.json(), { ok: true }); // Ni la IP ni la red interna.
    return Number(res.headers['x-ratelimit-remaining']);
  };
  try {
    const first = await left('203.0.113.1', '198.51.100.1');
    assert.equal(await left('203.0.113.2', '198.51.100.1'), first - 1);
    assert.equal(await left('203.0.113.1', '198.51.100.2'), first);
  } finally { await behind.close(); }
});

test('envía las cabeceras de seguridad', async () => {
  const { headers } = await call('GET', '/health');
  assert.match(String(headers['content-security-policy']), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['referrer-policy'], 'no-referrer');
  assert.equal(headers['cache-control'], 'no-store');
});

// ── Aislamiento ──
test('todas las rutas con sesión responden 401 sin cookie y 404 a otra cuenta', async () => {
  const ana = await workspace();
  const beto = await login();
  const stage = ana.stages[0]!.id;
  const { ticket, photo } = await upload(ana, stage, 'aislamiento');
  const { photo: second } = await upload(ana, stage, 'aislamiento-2');
  const pair = await call('POST', `/stages/${stage}/pairs`, { beforePhotoId: photo.id, afterPhotoId: second.id }, ana.cookie);
  assert.equal(pair.status, 201);
  const buy = await call('POST', `/stages/${stage}/purchases`, { name: 'Cemento', purchasedOn: '2026-12-01' }, ana.cookie);
  assert.equal(buy.status, 201);
  const byId: [Method, string, unknown?][] = [
    ['GET', `/projects/${ana.projectId}`],
    ['POST', `/projects/${ana.projectId}/stages`, { name: 'x' }],
    ['GET', `/stages/${stage}`],
    ['GET', `/stages/${stage}/photos`],
    ['POST', `/stages/${stage}/uploads`, { files: [file('aislamiento')] }],
    ['POST', `/uploads/${ticket.uploadId}/confirm`, meta],
    ['PATCH', `/projects/${ana.projectId}`, { name: 'x' }],
    ['PATCH', `/stages/${stage}`, { status: 'DONE' }],
    ['PATCH', `/photos/${photo.id}`, { caption: 'x' }],
    ['GET', `/photos/${photo.id}/original`],
    ['GET', `/projects/${ana.projectId}/share`],
    ['PUT', `/projects/${ana.projectId}/share`, { enabled: true }],
    ['POST', `/projects/${ana.projectId}/share/rotate`],
    ['GET', `/projects/${ana.projectId}/export/summary`],
    ['GET', `/projects/${ana.projectId}/export`],
    ['GET', `/stages/${stage}/export`],
    ['GET', `/stages/${stage}/pairs`],
    ['POST', `/stages/${stage}/pairs`, { beforePhotoId: photo.id, afterPhotoId: second.id }],
    ['DELETE', `/pairs/${pair.body.id}`],
    ['GET', `/projects/${ana.projectId}/purchases`],
    ['POST', `/stages/${stage}/purchases`, { name: 'x', purchasedOn: '2026-12-01' }],
    ['PATCH', `/purchases/${buy.body.id}`, { name: 'x' }],
    ['POST', `/purchases/${buy.body.id}/image`, { uploadId: ticket.uploadId }],
    ...[`/projects/${ana.projectId}`, `/stages/${stage}`, `/photos/${photo.id}`, `/purchases/${buy.body.id}`]
      .flatMap((path): [Method, string][] => [['DELETE', path], ['POST', `${path}/restore`]]),
  ];
  for (const [method, path, body] of byId) {
    assert.equal((await call(method, path, body, beto.cookie)).status, 404, `${method} ${path} con otra cuenta`);
  }
  const own: [Method, string, unknown?][] = [
    ['GET', '/me'], ['PATCH', '/me', { name: 'x' }], ['GET', '/projects'], ['POST', '/projects', { name: 'x' }],
    ['POST', '/auth/logout-all'], ['GET', '/trash'], ['DELETE', '/me', { email: 'x@example.test' }],
  ];
  for (const [method, path, body] of [...byId, ...own]) {
    assert.equal((await call(method, path, body)).status, 401, `${method} ${path} sin sesión`);
  }
  assert.deepEqual((await call('GET', '/projects', undefined, beto.cookie)).body.items, []);
  assert.equal((await call('GET', '/projects/no-es-uuid', undefined, beto.cookie)).status, 404);
});

test('PATCH /me cambia solo la cuenta propia', async () => {
  const a = await login(); const b = await login();
  await call('PATCH', '/me', { name: 'Nuevo' }, a.cookie);
  assert.equal((await call('GET', '/me', undefined, a.cookie)).body.user.name, 'Nuevo');
  assert.equal((await call('GET', '/me', undefined, b.cookie)).body.user.name, 'Prueba');
});

// ── Subida ──
test('la foto solo existe tras verificarla, y confirmar dos veces devuelve la misma', async () => {
  const ws = await workspace();
  const stage = ws.stages[0]!.id;
  const res = await call('POST', `/stages/${stage}/uploads`, { files: [file('una')] }, ws.cookie);
  const ticket = res.body.uploads[0];
  assert.ok(!JSON.stringify(res.body).includes(baseEnv.CLOUDINARY_API_SECRET));
  const confirm = () => call('POST', `/uploads/${ticket.uploadId}/confirm`, meta, ws.cookie);

  assert.equal((await confirm()).body.error.code, 'NOT_UPLOADED');
  outage = true;
  assert.equal((await confirm()).status, 503);
  outage = false;
  assert.equal((await call('GET', `/stages/${stage}/photos`, undefined, ws.cookie)).body.items.length, 0);

  arrive(ticket.fields.public_id);
  const [a, b] = await Promise.all([confirm(), confirm()]);
  assert.equal(a.body.id, b.body.id);
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  assert.equal((await confirm()).body.id, a.body.id);
  const list = await call('GET', `/stages/${stage}/photos?type=BEFORE`, undefined, ws.cookie);
  assert.equal(list.body.items.length, 1);
  assert.ok(!/publicId|public_ref|"url"/.test(JSON.stringify(list.body)));
});

test('un archivo distinto al declarado se destruye', async () => {
  const ws = await workspace();
  for (const wrong of [{ bytes: 999 }, { format: 'png' }]) {
    const res = await call('POST', `/stages/${ws.stages[0]!.id}/uploads`, { files: [file(JSON.stringify(wrong))] }, ws.cookie);
    const ticket = res.body.uploads[0];
    arrive(ticket.fields.public_id, wrong);
    assert.equal((await call('POST', `/uploads/${ticket.uploadId}/confirm`, meta, ws.cookie)).status, 422);
    assert.ok(destroyed.includes(ticket.fields.public_id));
  }
});

test('avisa de repetidas en todo el proyecto, distingue la papelera y permite insistir', async () => {
  const ws = await workspace();
  const [techo, pintura] = ws.stages as unknown as [{ id: string }, { id: string }];
  const { photo } = await upload(ws, techo.id, 'repetida');
  const again = (extra = {}) => call('POST', `/stages/${pintura.id}/uploads`, { files: [file('repetida', extra)] }, ws.cookie);
  let res = await again();
  assert.equal(res.body.uploads.length, 0);
  assert.deepEqual(res.body.duplicates[0], {
    clientId: 'c1', photoId: photo.id, stageId: techo.id, stageName: 'Techo', inTrash: false,
  });
  await admin.query('UPDATE photos SET deleted_at = now() WHERE id = $1', [photo.id]);
  res = await again();
  assert.equal(res.body.duplicates[0].inTrash, true);
  assert.equal((await again({ allowDuplicate: true })).body.uploads.length, 1);
  const other = await workspace();
  const clean = await call('POST', `/stages/${other.stages[0]!.id}/uploads`, { files: [file('repetida')] }, other.cookie);
  assert.equal(clean.body.duplicates.length, 0, 'no revela fotos de otra cuenta');
});

test('respeta tamaño, tipo, cuota con subidas en paralelo y fechas válidas', async () => {
  const ws = await workspace();
  const path = `/stages/${ws.stages[0]!.id}/uploads`;
  assert.equal((await call('POST', path, { files: [file('g', { bytes: 1001 })] }, ws.cookie)).status, 413);
  assert.equal((await call('POST', path, { files: [file('g', { mime: 'image/svg+xml' })] }, ws.cookie)).status, 400);
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    call('POST', path, { files: [file(`cuota-${i}`, { bytes: 1000 })] }, ws.cookie)));
  assert.equal(many.filter((r) => r.status === 201).length, 5);
  assert.ok(many.filter((r) => r.status !== 201).every((r) => r.body.error.code === 'QUOTA_EXCEEDED'));
  const id = many.find((r) => r.status === 201)!.body.uploads[0].uploadId;
  for (const takenAt of ['1980-01-01T00:00:00Z', '2999-01-01T00:00:00Z', 'ayer']) {
    assert.equal((await call('POST', `/uploads/${id}/confirm`, { ...meta, takenAt }, ws.cookie)).status, 400);
  }
});

test('pagina sin perder ni repetir fotos con la misma fecha', async () => {
  const ws = await workspace();
  const stage = ws.stages[0]!.id;
  for (let i = 0; i < 5; i++) await upload(ws, stage, `pagina-${i}`);
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const res = await call('GET', `/stages/${stage}/photos?limit=2${cursor ? `&cursor=${cursor}` : ''}`, undefined, ws.cookie);
    seen.push(...res.body.items.map((p: { id: string }) => p.id));
    cursor = res.body.nextCursor;
  } while (cursor);
  assert.equal(new Set(seen).size, 5);
  assert.equal(seen.length, 5);
  assert.equal((await call('GET', `/stages/${stage}/photos?cursor=xx`, undefined, ws.cookie)).status, 400);
});

// ── Corregir, comparar y papelera ──
const get = async (ws: { cookie: string }, path: string) => {
  const res = await call('GET', path, undefined, ws.cookie);
  assert.equal(res.status, 200, path);
  return res.body;
};

test('el avance y las notas se guardan, y un texto vacío borra', async () => {
  const ws = await workspace();
  const stage = `/stages/${ws.stages[0]!.id}`;
  assert.equal((await call('PATCH', stage, { status: 'DONE', notes: ' Falta sellar ' }, ws.cookie)).status, 204);
  let detail = await get(ws, stage);
  assert.deepEqual([detail.status, detail.notes], ['DONE', 'Falta sellar']);
  assert.equal((await get(ws, '/projects')).items[0].stagesDone, 1);
  await call('PATCH', stage, { notes: '' }, ws.cookie);
  detail = await get(ws, stage);
  assert.deepEqual([detail.status, detail.notes], ['DONE', null], 'lo que no viene no cambia');
  for (const bad of [{}, { status: 'LISTA' }, { name: ' ' }, { sort_order: 1 }]) {
    assert.equal((await call('PATCH', stage, bad, ws.cookie)).status, 400);
  }
});

test('corregir la fecha la marca como editada y solo se mueve dentro de la misma obra', async () => {
  const ws = await workspace();
  const [techo, pintura] = ws.stages as unknown as [{ id: string }, { id: string }];
  const { photo } = await upload(ws, techo.id, 'corregir');
  const patch = (body: unknown) => call('PATCH', `/photos/${photo.id}`, body, ws.cookie);
  const res = await patch({ caption: 'Losa', type: 'AFTER', isFeatured: true });
  assert.deepEqual([res.body.caption, res.body.type, res.body.takenAtSource], ['Losa', 'AFTER', 'EXIF']);
  assert.equal((await patch({ takenAt: '2026-11-01T10:00:00Z' })).body.takenAtSource, 'MANUAL');
  assert.equal((await patch({ takenAt: '2999-01-01T00:00:00Z' })).status, 400);
  assert.equal((await patch({ takenAtSource: 'EXIF' })).status, 400, 'el origen de la fecha no se declara');
  assert.equal((await patch({ stageId: pintura.id })).body.stageId, pintura.id);
  const otherProject = await call('POST', '/projects', { name: 'Otra', stages: ['Patio'] }, ws.cookie);
  const patio = (await get(ws, `/projects/${otherProject.body.id}`)).stages[0].id;
  assert.equal((await patch({ stageId: patio })).status, 404);
});

test('las comparaciones exigen dos fotos de la etapa, no se repiten y bloquean mover la foto', async () => {
  const ws = await workspace();
  const [techo, pintura] = ws.stages as unknown as [{ id: string }, { id: string }];
  const a = (await upload(ws, techo.id, 'par-a')).photo;
  const b = (await upload(ws, techo.id, 'par-b')).photo;
  const c = (await upload(ws, pintura.id, 'par-c')).photo;
  const make = (beforePhotoId: string, afterPhotoId: string) =>
    call('POST', `/stages/${techo.id}/pairs`, { beforePhotoId, afterPhotoId }, ws.cookie);
  assert.equal((await make(a.id, a.id)).status, 400);
  assert.equal((await make(a.id, c.id)).status, 404);
  const pair = await make(a.id, b.id);
  assert.deepEqual([pair.status, pair.body.before.id, pair.body.after.id], [201, a.id, b.id]);
  assert.equal((await make(a.id, b.id)).body.error.code, 'PAIR_EXISTS');
  assert.equal((await call('PATCH', `/photos/${a.id}`, { stageId: pintura.id }, ws.cookie)).body.error.code, 'PHOTO_IN_PAIR');
  assert.equal((await call('DELETE', `/pairs/${pair.body.id}`, {}, ws.cookie)).status, 204);
  assert.equal((await call('PATCH', `/photos/${a.id}`, { stageId: pintura.id }, ws.cookie)).status, 200);
});

test('borrar y restaurar foto, etapa y obra lo recupera todo, incluidas las comparaciones', async () => {
  const ws = await workspace();
  const stage = ws.stages[0]!.id;
  const a = (await upload(ws, stage, 'papelera-a')).photo;
  const b = (await upload(ws, stage, 'papelera-b')).photo;
  await call('POST', `/stages/${stage}/pairs`, { beforePhotoId: a.id, afterPhotoId: b.id }, ws.cookie);
  const buy = (await call('POST', `/stages/${stage}/purchases`, { name: 'Pintura', totalCents: 5000, purchasedOn: '2026-12-01' }, ws.cookie)).body;
  const state = async () => ({
    photos: (await get(ws, `/stages/${stage}/photos`)).items.length,
    pairs: (await get(ws, `/stages/${stage}/pairs`)).items.length,
    purchases: (await get(ws, `/stages/${stage}`)).purchases.count,
  });
  const full = { photos: 2, pairs: 1, purchases: 1 };
  assert.deepEqual(await state(), full);
  const trash = async () => (await get(ws, '/trash')).items.map((i: { kind: string }) => i.kind);

  assert.equal((await call('DELETE', `/photos/${a.id}`, {}, ws.cookie)).status, 204);
  assert.deepEqual(await state(), { photos: 1, pairs: 0, purchases: 1 });
  const [item] = (await get(ws, '/trash')).items;
  assert.deepEqual([item.kind, item.id, item.daysLeft, item.context], ['photo', a.id, 30, 'Casa · Techo']);
  assert.equal((await call('PATCH', `/photos/${a.id}`, { caption: 'x' }, ws.cookie)).status, 404);

  // Dentro de una etapa borrada no se restaura suelto ni se lista aparte.
  await call('DELETE', `/stages/${stage}`, {}, ws.cookie);
  assert.deepEqual(await trash(), ['stage']);
  assert.equal((await call('POST', `/photos/${a.id}/restore`, {}, ws.cookie)).status, 404);
  assert.equal((await call('GET', `/stages/${stage}/pairs`, undefined, ws.cookie)).status, 404);
  await call('DELETE', `/projects/${ws.projectId}`, {}, ws.cookie);
  assert.deepEqual(await trash(), ['project']);
  assert.equal((await call('GET', `/projects/${ws.projectId}/purchases`, undefined, ws.cookie)).status, 404);
  assert.deepEqual((await get(ws, '/projects')).items, []);

  for (const path of [`/projects/${ws.projectId}`, `/stages/${stage}`, `/photos/${a.id}`]) {
    assert.equal((await call('POST', `${path}/restore`, {}, ws.cookie)).status, 204);
  }
  assert.deepEqual(await state(), full);
  await call('DELETE', `/purchases/${buy.id}`, {}, ws.cookie);
  assert.deepEqual(await trash(), ['purchase']);
  assert.equal((await get(ws, `/stages/${stage}`)).purchases.totalCents, 0);
});

test('borrar dos veces no reinicia los 30 días', async () => {
  const ws = await workspace();
  const { photo } = await upload(ws, ws.stages[0]!.id, 'dos-veces');
  await call('DELETE', `/photos/${photo.id}`, {}, ws.cookie);
  await admin.query("UPDATE photos SET deleted_at = now() - interval '10 days' WHERE id = $1", [photo.id]);
  await call('DELETE', `/photos/${photo.id}`, {}, ws.cookie);
  assert.equal((await get(ws, '/trash')).items[0].daysLeft, 20);
});

// ── Compras ──
test('las compras suman al centavo por etapa y por obra, y avisan cuántas no tienen precio', async () => {
  const ws = await workspace();
  const [techo, pintura] = ws.stages as unknown as [{ id: string }, { id: string }];
  const add = (stage: string, body: object) =>
    call('POST', `/stages/${stage}/purchases`, { name: 'Material', purchasedOn: '2026-12-01', ...body }, ws.cookie);
  const first = await add(techo.id, { name: 'Impermeabilizante', details: 'Rojo', quantity: 2.5, unit: 'cubetas', totalCents: 10, store: 'La Esquina' });
  assert.equal(first.status, 201);
  assert.deepEqual([first.body.quantity, first.body.totalCents, first.body.purchasedOn], [2.5, 10, '2026-12-01']);
  await add(techo.id, { totalCents: 20 });
  await add(techo.id, {});
  await add(pintura.id, { totalCents: 125050 });
  assert.deepEqual((await get(ws, `/stages/${techo.id}`)).purchases, { count: 3, totalCents: 30, unpriced: 1 });
  assert.deepEqual((await get(ws, `/projects/${ws.projectId}`)).purchases, { count: 4, totalCents: 125080, unpriced: 1 });
  assert.equal((await get(ws, `/projects/${ws.projectId}/purchases`)).items.length, 4);

  const moved = await call('PATCH', `/purchases/${first.body.id}`, { stageId: pintura.id, quantity: null, details: '' }, ws.cookie);
  assert.deepEqual([moved.body.stageId, moved.body.quantity, moved.body.details, moved.body.totalCents], [pintura.id, null, null, 10]);
  for (const bad of [{ totalCents: -1 }, { totalCents: 1.5 }, { quantity: 0 }, { quantity: 1.23456 }, { purchasedOn: '2026-02-31' }, { purchasedOn: '2999-01-01' }, { name: '' }]) {
    assert.equal((await add(techo.id, bad)).status, 400, JSON.stringify(bad));
  }
});

test('la foto de una compra se verifica, no entra a la galería y cuenta en el espacio usado', async () => {
  const ws = await workspace();
  const stage = ws.stages[0]!.id;
  const buy = (await call('POST', `/stages/${stage}/purchases`, { name: 'Loseta', purchasedOn: '2026-12-01' }, ws.cookie)).body;
  const ticket = async (content: string) =>
    (await call('POST', `/stages/${stage}/uploads`, { files: [file(content, { allowDuplicate: true })] }, ws.cookie)).body.uploads[0];
  const attach = (uploadId: string) => call('POST', `/purchases/${buy.id}/image`, { uploadId }, ws.cookie);

  const one = await ticket('recibo-1');
  assert.equal((await attach(one.uploadId)).body.error.code, 'NOT_UPLOADED');
  arrive(one.fields.public_id);
  const done = await attach(one.uploadId);
  assert.equal(done.status, 200);
  assert.match(done.body.thumbUrl, /image\/authenticated\/s--/);
  assert.equal((await attach(one.uploadId)).status, 200, 'repetir no falla');
  assert.equal((await call('POST', `/uploads/${one.uploadId}/confirm`, meta, ws.cookie)).status, 404, 'no se reutiliza como foto de la obra');
  assert.equal((await get(ws, `/stages/${stage}/photos`)).items.length, 0);
  assert.equal((await get(ws, '/me')).usage.bytes, 100);

  const two = await ticket('recibo-2');
  arrive(two.fields.public_id);
  await attach(two.uploadId);
  assert.ok(destroyed.includes(one.fields.public_id), 'la imagen anterior no queda suelta');
  assert.equal((await get(ws, '/me')).usage.bytes, 100);

  // Una foto de la obra ya confirmada no se puede adjuntar como recibo.
  const { ticket: used } = await upload(ws, stage, 'foto-normal');
  assert.equal((await attach(used.uploadId)).status, 404);
});

// ── Compartir ──
const share = (ws: { cookie: string; projectId: string }, body: unknown) => call('PUT', `/projects/${ws.projectId}/share`, body, ws.cookie);

test('el enlace público muestra solo lo permitido y muere al apagarlo, cambiarlo o caducar', async () => {
  const ana = await workspace();
  const stage = ana.stages[0]!.id;
  await call('PATCH', `/projects/${ana.projectId}`, { location: 'CALLE SECRETA', description: 'Azotea' }, ana.cookie);
  await call('PATCH', `/stages/${stage}`, { notes: 'NOTA SECRETA' }, ana.cookie);
  await call('POST', `/stages/${stage}/purchases`, { name: 'COMPRA SECRETA', purchasedOn: '2026-12-01' }, ana.cookie);
  const { photo } = await upload(ana, stage, 'publica');
  const { photo: after } = await upload(ana, stage, 'publica-2', {}, { type: 'AFTER' });
  const { photo: hidden } = await upload(ana, stage, 'privada', {}, { isPrivate: true, caption: 'FOTO SECRETA' });
  await call('POST', `/stages/${stage}/pairs`, { beforePhotoId: photo.id, afterPhotoId: after.id }, ana.cookie);

  const off = await call('GET', `/projects/${ana.projectId}/share`, undefined, ana.cookie);
  assert.deepEqual([off.body.enabled, off.body.publicPhotos, off.body.privatePhotos], [false, 2, 1]);
  const open = (url: string) => call('GET', `/public/share/${url.split('/s/')[1]}`);
  assert.equal((await open(off.body.url)).status, 404, 'apagado por defecto');

  const { body: on } = await share(ana, { enabled: true });
  const seen = await open(on.url);
  assert.equal(seen.status, 200);
  assert.equal(seen.headers['cache-control'], 'no-store');
  assert.equal(seen.headers['x-robots-tag'], 'noindex, nofollow');
  assert.deepEqual(Object.keys(seen.body).sort(), ['description', 'name', 'stages']);
  assert.equal(seen.body.stages[0].photos.length, 2);
  assert.equal(seen.body.stages[0].pairs.length, 1);
  const text = JSON.stringify(seen.body);
  for (const secret of ['SECRETA', ana.projectId, stage, photo.id, hidden.id, 'cloudinary', 'cotar-dev', ana.email]) {
    assert.ok(!text.includes(secret), `la vista pública contiene ${secret}`);
  }

  const image = (url: string, ref: string, size = 'thumb') => app.inject({
    url: `/api/public/share/${url.split('/s/')[1]}/photos/${ref}/${size}`, headers: { accept: 'image/webp' },
  });
  const ref = seen.body.stages[0].photos.find((p: { type: string }) => p.type === 'BEFORE').ref;
  const ok = await image(on.url, ref);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.headers['content-type'], 'image/webp');
  assert.equal(ok.headers['cache-control'], 'private, max-age=300');
  const hiddenRef = (await admin.query('SELECT public_ref FROM photos WHERE id = $1', [hidden.id])).rows[0].public_ref;
  assert.equal((await image(on.url, hiddenRef)).statusCode, 404, 'foto privada');
  assert.equal((await image(on.url, ref, 'original')).statusCode, 404, 'tamaño fuera de la lista');
  await call('PATCH', `/photos/${photo.id}`, { isPrivate: true }, ana.cookie);
  assert.equal((await image(on.url, ref)).statusCode, 404, 'al volverla privada se corta de inmediato');
  await call('PATCH', `/photos/${photo.id}`, { isPrivate: false }, ana.cookie);

  const { body: rotated } = await call('POST', `/projects/${ana.projectId}/share/rotate`, {}, ana.cookie);
  assert.notEqual(rotated.url, on.url);
  assert.equal((await open(on.url)).status, 404, 'enlace anterior');
  assert.equal((await image(on.url, ref)).statusCode, 404, 'imágenes del enlace anterior');
  assert.equal((await open(rotated.url)).status, 200);

  assert.equal((await share(ana, { enabled: true, expiresAt: '2020-01-01T00:00:00Z' })).status, 400);
  await share(ana, { enabled: true, expiresAt: new Date(Date.now() + 60_000).toISOString() });
  await admin.query("UPDATE projects SET share_expires_at = now() - interval '1 second' WHERE id = $1", [ana.projectId]);
  assert.equal((await open(rotated.url)).status, 404, 'caducado');
  assert.equal((await call('GET', `/projects/${ana.projectId}/share`, undefined, ana.cookie)).body.enabled, false);
  assert.equal((await share(ana, { enabled: true })).body.expiresAt, null, 'reactivar no hereda una caducidad vencida');
  await share(ana, { enabled: false });
  assert.equal((await open(rotated.url)).status, 404, 'apagado');

  const [missing, malformed] = [await open(`/s/${randomUUID()}`), await open('/s/no-es-uuid')];
  assert.deepEqual([missing.status, missing.body.error.message], [malformed.status, malformed.body.error.message]);
  assert.equal(malformed.status, 404);
});

test('el token del enlace no queda en los registros', () => {
  assert.equal(safePath('/api/public/share/abc/photos/def/thumb?x=1'), '/api/public/share/[redacted]/photos/def/thumb');
  assert.equal(safePath('/s/abc'), '/s/[redacted]');
  assert.equal(safePath('/api/projects/1?x=2'), '/api/projects/1');
});

// ── Descargas ──
/** Lector mínimo e independiente del escritor: recorre el directorio central. */
function unzip(data: Buffer) {
  const end = data.length - 22;
  assert.equal(data.readUInt32LE(end), 0x06054b50);
  const files = new Map<string, Buffer>();
  let at = data.readUInt32LE(end + 16);
  for (let i = 0; i < data.readUInt16LE(end + 10); i++) {
    assert.equal(data.readUInt32LE(at), 0x02014b50);
    const [size, name, extra, local] = [data.readUInt32LE(at + 24), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt32LE(at + 42)];
    const path = data.toString('utf8', at + 46, at + 46 + name);
    assert.equal(data.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    const body = data.subarray(start, start + size);
    assert.equal(crc32(body), data.readUInt32LE(at + 16));
    files.set(path, body);
    at += 46 + name + extra;
  }
  return files;
}
const jpeg = (content: string) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from(content.padEnd(98, '.'))]);
async function uploadReal(ws: { cookie: string }, stageId: string, data: Buffer, info = {}) {
  const res = await upload(ws, stageId, 'x', { sha256: createHash('sha256').update(data).digest('hex') }, info);
  originals.set(res.ticket.fields.public_id, data);
  return { ...res, publicId: res.ticket.fields.public_id as string };
}
const download = (path: string, cookie: string, headers = {}) => app.inject({ url: `/api${path}`, headers: { cookie, ...headers } });

test('el ZIP trae los originales por etapa, hora local, listas seguras y dice qué falta', async () => {
  const ana = await workspace();
  const [techo, pintura] = [ana.stages[0]!.id, ana.stages[1]!.id];
  await call('PATCH', `/projects/${ana.projectId}`, { name: '../Casa: "Ñandú"' }, ana.cookie);
  const empty = await download(`/projects/${ana.projectId}/export`, ana.cookie);
  assert.equal(empty.statusCode, 409);
  const first = jpeg('uno');
  await uploadReal(ana, techo, first, { caption: '=HYPERLINK("http://malo")', takenAt: '2026-12-01T03:30:00.000Z', isPrivate: true });
  const lost = await uploadReal(ana, techo, jpeg('dos'), { type: 'AFTER', caption: 'perdida' });
  const trashed = await uploadReal(ana, techo, jpeg('tres'));
  await uploadReal(ana, pintura, jpeg('cuatro'));
  await call('DELETE', `/photos/${trashed.photo.id}`, {}, ana.cookie);
  await call('POST', `/stages/${techo}/purchases`, { name: 'Cemento', totalCents: 12_345, purchasedOn: '2026-12-01' }, ana.cookie);
  originals.set(lost.publicId, jpeg('otro contenido')); // Mismo tamaño, distinto archivo.

  const summary = await call('GET', `/projects/${ana.projectId}/export/summary`, undefined, ana.cookie);
  assert.deepEqual([summary.body.photos, summary.body.bytes, summary.body.exportsLeft], [3, 300, 10]);
  assert.equal((await download(`/projects/${ana.projectId}/export`, ana.cookie, { 'sec-fetch-site': 'cross-site' })).statusCode, 403);
  assert.equal((await download(`/projects/${ana.projectId}/export?tz=Marte/Base`, ana.cookie)).statusCode, 400);

  const res = await download(`/projects/${ana.projectId}/export?tz=America/Mexico_City`, ana.cookie);
  assert.equal(res.statusCode, 200);
  assert.match(String(res.headers['content-disposition']), /filename\*=UTF-8''Casa%20%20?%C3%91and%C3%BA\.zip|filename\*=UTF-8''Casa%20%C3%91and%C3%BA\.zip/);
  const files = unzip(res.rawPayload);
  assert.deepEqual([...files.keys()], [
    'Casa Ñandú/01 Techo/Antes/2026-11-30_2130_001.jpg', 'Casa Ñandú/02 Pintura/Antes/2026-12-01_0400_001.jpg',
    'Casa Ñandú/fotos.csv', 'Casa Ñandú/compras.csv', 'Casa Ñandú/faltantes.txt',
  ]);
  assert.ok(files.get('Casa Ñandú/01 Techo/Antes/2026-11-30_2130_001.jpg')!.equals(first));
  const csv = files.get('Casa Ñandú/fotos.csv')!.toString();
  assert.ok(csv.startsWith('\ufeff') && csv.includes(`"'=HYPERLINK(""http://malo"")"`) && csv.includes('NO SE PUDO LEER'));
  assert.match(files.get('Casa Ñandú/compras.csv')!.toString(), /"Cemento".*"123\.45"/);
  assert.match(files.get('Casa Ñandú/faltantes.txt')!.toString(), /INCOMPLETA[\s\S]*perdida/);

  const one = unzip((await download(`/stages/${pintura}/export`, ana.cookie)).rawPayload);
  assert.deepEqual([...one.keys()], ['Casa Ñandú/02 Pintura/Antes/2026-12-01_0400_001.jpg', 'Casa Ñandú/fotos.csv']);
  await admin.query(`INSERT INTO audit_log (user_id, action) SELECT owner_id, 'stage.exported' FROM projects, generate_series(1, 8) WHERE id = $1`, [ana.projectId]);
  assert.equal((await download(`/stages/${pintura}/export`, ana.cookie)).statusCode, 429);
});

test('el original se descarga con una dirección firmada que caduca en 5 minutos', async () => {
  const ana = await workspace();
  const { photo } = await upload(ana, ana.stages[0]!.id, 'original');
  const { body } = await call('GET', `/photos/${photo.id}/original`, undefined, ana.cookie);
  const expires = Number(new URL(body.url).searchParams.get('expires_at')) * 1000;
  assert.ok(expires > Date.now() + 290_000 && expires <= Date.now() + 300_000);
  assert.ok(new URL(body.url).searchParams.get('signature'));
  assert.ok(!body.url.includes(baseEnv.CLOUDINARY_API_SECRET));
});

// ── Purga y cuenta ──
const quiet = { info() {}, error() {} };
const age = (table: string, column: string, id: string, days: number) =>
  admin.query(`UPDATE ${table} SET ${column} = now() - make_interval(days => $2) WHERE id = $1`, [id, days]);
const exists = async (table: string, id: string) => !!(await admin.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id])).rowCount;

test('la purga borra solo lo vencido, primero en Cloudinary, y se repite si falla', async () => {
  const cloudinary = { async destroy(id: string) { if (outage) throw new Error('caído'); destroyed.push(id); } };
  const ana = await workspace();
  const [techo, pintura] = [ana.stages[0]!.id, ana.stages[1]!.id];
  const old = await uploadReal(ana, techo, jpeg('vieja'));
  const recent = await uploadReal(ana, techo, jpeg('reciente'));
  const alive = await uploadReal(ana, techo, jpeg('viva'));
  const inside = await uploadReal(ana, pintura, jpeg('dentro'));
  await age('photos', 'deleted_at', old.photo.id, 31);
  await age('photos', 'deleted_at', recent.photo.id, 29);
  await age('stages', 'deleted_at', pintura, 31);
  const pending = await call('POST', `/stages/${techo}/uploads`, { files: [file('huerfana')] }, ana.cookie);
  await age('upload_intents', 'expires_at', pending.body.uploads[0].uploadId, 2);

  outage = true;
  assert.ok((await purge({ db, cloudinary, log: quiet })).failed >= 3);
  assert.ok(await exists('photos', old.photo.id), 'sin confirmar el borrado en Cloudinary, la fila se queda');
  outage = false;
  await purge({ db, cloudinary, log: quiet });
  for (const id of [old.publicId, inside.publicId, pending.body.uploads[0].fields.public_id]) assert.ok(destroyed.includes(id));
  for (const id of [recent.publicId, alive.publicId]) assert.ok(!destroyed.includes(id));
  assert.deepEqual([await exists('photos', old.photo.id), await exists('stages', pintura)], [false, false]);
  assert.deepEqual([await exists('photos', recent.photo.id), await exists('photos', alive.photo.id), await exists('stages', techo)], [true, true, true]);
});

test('eliminar la cuenta la cierra, corta el enlace, se puede cancelar y se borra a los 30 días', async () => {
  const cloudinary = { async destroy(id: string) { destroyed.push(id); } };
  const ana = await workspace();
  const { publicId } = await uploadReal(ana, ana.stages[0]!.id, jpeg('cuenta'));
  const { body: link } = await share(ana, { enabled: true });
  assert.equal((await call('DELETE', '/me', { email: 'otro@example.test' }, ana.cookie)).status, 400);
  assert.equal((await call('DELETE', '/me', { email: ana.email }, ana.cookie)).status, 204);
  assert.equal((await call('GET', '/me', undefined, ana.cookie)).status, 401);
  assert.equal((await call('GET', `/public/share/${link.url.split('/s/')[1]}`)).status, 404);

  const back = await login(ana.email);
  const userId = (await call('GET', '/me', undefined, back.cookie)).body.user.id;
  assert.equal((await admin.query('SELECT delete_requested_at FROM users WHERE id = $1', [userId])).rows[0].delete_requested_at, null);
  assert.equal((await call('POST', `/projects/${ana.projectId}/restore`, {}, back.cookie)).status, 204);

  await call('DELETE', '/me', { email: ana.email }, back.cookie);
  await purge({ db, cloudinary, log: quiet });
  assert.ok(await exists('users', userId), 'antes de 30 días no se borra nada');
  await age('users', 'delete_requested_at', userId, 31);
  await age('projects', 'deleted_at', ana.projectId, 31);
  await purge({ db, cloudinary, log: quiet });
  assert.deepEqual([await exists('users', userId), await exists('projects', ana.projectId)], [false, false]);
  assert.ok(destroyed.includes(publicId));
});

// ── Configuración ──
test('producción no arranca sin correo, https ni lista de acceso, y no muestra valores', () => {
  assert.throws(() => loadConfig({ ...baseEnv, ...pgServer.env, NODE_ENV: 'production' }), (err: Error) => {
    for (const key of ['APP_ORIGIN', 'RESEND_API_KEY', 'MAIL_FROM', 'ALLOWED_EMAILS']) assert.match(err.message, new RegExp(key));
    assert.ok(!err.message.includes(baseEnv.CLOUDINARY_API_SECRET));
    return true;
  });
});

test('producción no arranca con la llave maestra de la base ni con accesos cruzados', () => {
  const env = {
    ...baseEnv, ...pgServer.env, NODE_ENV: 'production', APP_ORIGIN: 'https://cotar.example.test',
    RESEND_API_KEY: 're_x', MAIL_FROM: 'Cotar <a@example.test>', ALLOWED_EMAILS: 'a@example.test',
  };
  assert.doesNotThrow(() => loadConfig(env));
  const wrong: Record<string, string> = { DATABASE_URL_APP: pgServer.adminUrl, DATABASE_URL_PUBLIC: env.DATABASE_URL_APP, DATABASE_URL_SYSTEM: 'no-es-una-direccion' };
  for (const [key, value] of Object.entries(wrong)) {
    assert.throws(() => loadConfig({ ...env, [key]: value }), (err: Error) => err.message.includes(key) && !err.message.includes(value));
  }
});
