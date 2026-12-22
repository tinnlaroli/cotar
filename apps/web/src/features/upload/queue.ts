import type { ConfirmUpload, DuplicateInfo, PhotoType, TakenAtSource, UploadMime, UploadTicket } from '@cotar/shared';

export type UploadState = 'waiting' | 'uploading' | 'verifying' | 'done' | 'duplicate' | 'error';

export interface NewUpload {
  stageId: string; stageName: string; file: Blob; mime: UploadMime; sha256: string; isOriginal: boolean;
  type: PhotoType; caption: string; takenAt: string; takenAtSource: TakenAtSource; previewUrl: string;
}
export interface UploadItem extends NewUpload {
  key: string; state: UploadState; progress: number;
  error?: string; duplicate?: DuplicateInfo; allowDuplicate?: boolean;
  /** Se conserva entre reintentos: repetir con el mismo intento no puede duplicar la foto. */
  ticket?: UploadTicket; ticketAt?: number;
}
interface QueueError { code?: string; transient?: boolean; message?: string }

export interface QueueDeps {
  createUpload(item: UploadItem): Promise<{ uploads: UploadTicket[]; duplicates: DuplicateInfo[] }>;
  sendFile(ticket: UploadTicket, file: Blob, onProgress: (fraction: number) => void): Promise<void>;
  confirm(uploadId: string, body: ConfirmUpload): Promise<unknown>;
  onBackedUp(item: UploadItem): void;
  wait(attempt: number): Promise<void>;
  now?(): number;
}

const CONCURRENCY = 3;
const MAX_ATTEMPTS = 4;
const TICKET_MS = 50 * 60_000; // La firma de Cloudinary vence a la hora.

export function createUploadQueue(deps: QueueDeps) {
  const now = deps.now ?? Date.now;
  let items: readonly UploadItem[] = [];
  let running = 0;
  let nextKey = 1;
  const listeners = new Set<() => void>();

  const publish = (next: readonly UploadItem[]) => { items = next; for (const l of listeners) l(); };
  const patch = (key: string, change: Partial<UploadItem>) =>
    publish(items.map((i) => (i.key === key ? { ...i, ...change } : i)));
  const get = (key: string) => items.find((i) => i.key === key);

  async function attempt(key: string): Promise<void> {
    const item = get(key);
    if (!item) return;
    const confirm = async (ticket: UploadTicket) => {
      patch(key, { state: 'verifying', progress: 1 });
      await deps.confirm(ticket.uploadId, {
        type: item.type, ...(item.caption ? { caption: item.caption } : {}),
        takenAt: item.takenAt, takenAtSource: item.takenAtSource, isOriginal: item.isOriginal,
      });
      // Único lugar que marca una foto como respaldada.
      patch(key, { state: 'done', error: undefined });
      const done = get(key);
      if (done) deps.onBackedUp(done);
    };

    let ticket = item.ticket;
    if (ticket) {
      // Quizá el archivo sí llegó y solo se perdió la respuesta: preguntar antes de volver a subir.
      try {
        return await confirm(ticket);
      } catch (err) {
        if ((err as QueueError).code !== 'NOT_UPLOADED') throw err;
        if (now() - (item.ticketAt ?? 0) > TICKET_MS) ticket = undefined;
      }
    }
    patch(key, { state: 'uploading', progress: 0 });
    if (!ticket) {
      const res = await deps.createUpload(item);
      const duplicate = res.duplicates[0];
      if (duplicate) return patch(key, { state: 'duplicate', duplicate });
      ticket = res.uploads[0]!;
      patch(key, { ticket, ticketAt: now() });
    }
    await deps.sendFile(ticket, item.file, (progress) => patch(key, { progress }));
    await confirm(ticket);
  }

  async function run(key: string) {
    for (let n = 1; ; n++) {
      try {
        return await attempt(key);
      } catch (err) {
        const { code, transient, message } = err as QueueError;
        // El servidor destruyó o rechazó ese archivo: el siguiente intento empieza de cero.
        if (code === 'UPLOAD_MISMATCH' || code === 'REJECTED' || code === 'NOT_FOUND') patch(key, { ticket: undefined });
        if ((transient || code === 'NOT_UPLOADED') && n < MAX_ATTEMPTS) {
          patch(key, { state: 'waiting' });
          await deps.wait(n);
          if (!get(key)) return;
          continue;
        }
        return patch(key, { state: 'error', error: message || 'No se subió.' });
      }
    }
  }

  const claimed = new Set<string>();
  function pump() {
    while (running < CONCURRENCY) {
      const next = items.find((i) => i.state === 'waiting' && !claimed.has(i.key));
      if (!next) return;
      running++;
      claimed.add(next.key);
      void run(next.key).finally(() => { running--; claimed.delete(next.key); pump(); });
    }
  }
  const drop = (gone: (i: UploadItem) => boolean) => {
    for (const i of items) if (gone(i)) URL.revokeObjectURL(i.previewUrl);
    publish(items.filter((i) => !gone(i)));
  };

  return {
    getSnapshot: () => items,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    add(uploads: NewUpload[]) {
      publish([...items, ...uploads.map((u): UploadItem => ({ ...u, key: String(nextKey++), state: 'waiting', progress: 0 }))]);
      pump();
    },
    retry(key: string) {
      if (get(key)?.state === 'error') { patch(key, { state: 'waiting', error: undefined }); pump(); }
    },
    uploadAnyway(key: string) {
      if (get(key)?.state === 'duplicate') {
        patch(key, { state: 'waiting', allowDuplicate: true, duplicate: undefined }); pump();
      }
    },
    remove(key: string) { drop((i) => i.key === key && (i.state === 'duplicate' || i.state === 'error')); },
    clearDone() { drop((i) => i.state === 'done'); },
    /** Al cerrar sesión: nada de la cuenta anterior queda en memoria. */
    reset() { drop(() => true); },
  };
}

export const isActive = (i: UploadItem) => i.state === 'waiting' || i.state === 'uploading' || i.state === 'verifying';
