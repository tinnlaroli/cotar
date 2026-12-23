import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createDb } from '../src/db/pools.ts';
import { AppError } from '../src/errors.ts';
import { createCloudinary, type Cloudinary, type CloudinaryResource } from '../src/integrations/cloudinary.ts';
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
    async destroy(id) { destroyed.push(id); stored.delete(id); },
  };
  app = await buildApp({ config, db, cloudinary, mailer: { async sendCode(to, code) { codes.set(to, code); } } });
});
after(async () => {
  await app?.close(); await db?.close(); await admin?.end(); await pgServer?.stop();
});
beforeEach(() => { outage = false; });

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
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
    ['POST', '/auth/logout-all'], ['GET', '/trash'],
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

// ── Configuración ──
test('producción no arranca sin correo, https ni lista de acceso, y no muestra valores', () => {
  assert.throws(() => loadConfig({ ...baseEnv, ...pgServer.env, NODE_ENV: 'production' }), (err: Error) => {
    for (const key of ['APP_ORIGIN', 'RESEND_API_KEY', 'MAIL_FROM', 'ALLOWED_EMAILS']) assert.match(err.message, new RegExp(key));
    assert.ok(!err.message.includes(baseEnv.CLOUDINARY_API_SECRET));
    return true;
  });
});
