import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUploadQueue, type NewUpload, type QueueDeps } from '../src/features/upload/queue.ts';
import { sniffMime } from '../src/features/upload/sniff.ts';
import { parseExifDate, resolveTakenAt } from '../src/features/upload/taken-at.ts';

const NOW = Date.UTC(2026, 11, 22, 12);

test('fecha: usa la cámara y respeta su zona horaria', () => {
  const r = resolveTakenAt({ DateTimeOriginal: '2026:12:14 10:32:00', OffsetTimeOriginal: '-06:00' }, NOW, NOW);
  assert.equal(r.source, 'EXIF');
  assert.equal(r.date.toISOString(), '2026-12-14T16:32:00.000Z');
});
test('fecha: descarta imposibles, futuras y anteriores a 1990', () => {
  assert.equal(parseExifDate('0000:00:00 00:00:00'), null);
  assert.equal(parseExifDate('2026:02:31 10:00:00'), null);
  const old = NOW - 86_400_000;
  for (const bad of ['2099:01:01 00:00:00', '1980:01:01 00:00:00', undefined, 5]) {
    assert.equal(resolveTakenAt({ DateTimeOriginal: bad }, old, NOW).source, 'FILE');
  }
  assert.equal(resolveTakenAt({ DateTimeOriginal: 'x', CreateDate: '2026:12:01 09:00:00' }, old, NOW).source, 'EXIF');
  assert.equal(resolveTakenAt(null, NOW, NOW).source, 'UPLOAD');
});
test('tipo: se decide por contenido', () => {
  const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  assert.equal(sniffMime(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg');
  assert.equal(sniffMime(bytes('\0\0\0\x18ftypheic')), 'image/heic');
  assert.equal(sniffMime(bytes('\0\0\0\x18ftypavif')), null);
  assert.equal(sniffMime(bytes('<svg xmlns=')), null);
});

const fail = (code: string, transient = false) => Object.assign(new Error(code), { code, transient });
const upload: NewUpload = {
  stageId: 's', stageName: 'Techo', file: new Blob(['x']), mime: 'image/jpeg', sha256: 'a', isOriginal: true,
  type: 'BEFORE', caption: '', takenAt: 'x', takenAtSource: 'EXIF', previewUrl: 'blob:x',
};
/** Almacenamiento simulado: solo se puede confirmar lo que de verdad llegó. */
function rig(over: Partial<QueueDeps> = {}) {
  const log: string[] = []; const arrived = new Set<string>(); let n = 0;
  const queue = createUploadQueue({
    async createUpload(i) {
      log.push('create'); const id = `u${++n}`;
      return { uploads: [{ clientId: i.key, uploadId: id, uploadUrl: '', fields: {} }], duplicates: [] };
    },
    async sendFile(t) { log.push('send'); arrived.add(t.uploadId); },
    async confirm(id) { log.push('confirm'); if (!arrived.has(id)) throw fail('NOT_UPLOADED'); },
    onBackedUp() { log.push('done'); }, async wait() {}, ...over,
  });
  const settle = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); };
  return { queue, log, arrived, settle, state: () => queue.getSnapshot()[0]?.state };
}

test('cola: no marca respaldada mientras el servidor no confirme', async () => {
  let release = () => {};
  const r = rig({ confirm: () => new Promise<void>((ok) => { release = ok; }) });
  r.queue.add([upload]); await r.settle();
  assert.equal(r.state(), 'verifying');
  release(); await r.settle();
  assert.equal(r.state(), 'done');
});
test('cola: si la foto llegó pero se perdió la respuesta, no la sube otra vez', async () => {
  let first = true;
  const r = rig({ async sendFile(t) { r.log.push('send'); r.arrived.add(t.uploadId); if (first) { first = false; throw fail('NETWORK', true); } } });
  r.queue.add([upload]); await r.settle();
  assert.equal(r.state(), 'done');
  assert.deepEqual(r.log, ['create', 'send', 'confirm', 'done']);
});
test('cola: corte a media subida reintenta con el mismo intento', async () => {
  let first = true;
  const r = rig({ async sendFile(t) { if (first) { first = false; throw fail('NETWORK', true); } r.arrived.add(t.uploadId); } });
  r.queue.add([upload]); await r.settle();
  assert.equal(r.state(), 'done');
  assert.equal(r.log.filter((l) => l === 'create').length, 1);
});
test('cola: se rinde con error, nunca con ✓, y permite reintentar', async () => {
  let down = true;
  const r = rig({ async sendFile(t) { if (down) throw fail('NETWORK', true); r.arrived.add(t.uploadId); } });
  r.queue.add([upload]); await r.settle();
  assert.equal(r.state(), 'error');
  assert.ok(!r.log.includes('done'));
  down = false; r.queue.retry(r.queue.getSnapshot()[0]!.key); await r.settle();
  assert.equal(r.state(), 'done');
});
test('cola: una repetida espera a la persona', async () => {
  const seen: unknown[] = [];
  const r = rig({ async createUpload(i) {
    seen.push(i.allowDuplicate);
    return i.allowDuplicate ? { uploads: [{ clientId: '1', uploadId: 'u', uploadUrl: '', fields: {} }], duplicates: [] }
      : { uploads: [], duplicates: [{ clientId: '1', photoId: 'p', stageId: 's', stageName: 'Techo', inTrash: true }] };
  } });
  r.queue.add([upload]); await r.settle();
  assert.equal(r.state(), 'duplicate');
  r.queue.uploadAnyway(r.queue.getSnapshot()[0]!.key); await r.settle();
  assert.equal(r.state(), 'done');
  assert.deepEqual(seen, [undefined, true]);
});
test('cola: máximo tres a la vez y una falla no detiene a las demás', async () => {
  let now = 0, max = 0;
  const r = rig({ async sendFile(t) {
    max = Math.max(max, ++now); await new Promise((ok) => setImmediate(ok)); now--;
    if (t.uploadId === 'u2') throw fail('REJECTED'); r.arrived.add(t.uploadId);
  } });
  r.queue.add(Array.from({ length: 8 }, () => upload)); await r.settle();
  assert.equal(max, 3);
  assert.equal(r.queue.getSnapshot().filter((i) => i.state === 'done').length, 7);
  assert.equal(r.queue.getSnapshot().filter((i) => i.state === 'error').length, 1);
});
