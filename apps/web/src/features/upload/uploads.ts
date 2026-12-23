import { useSyncExternalStore } from 'react';
import { createUploadsResponse, photo, type UploadTicket } from '@cotar/shared';
import { queryClient } from '../../app/query.ts';
import { api, ApiError } from '../../lib/api.ts';
import { createUploadQueue, isActive } from './queue.ts';

export function sendFile(ticket: UploadTicket, file: Blob, onProgress: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(ticket.fields)) form.append(name, value);
    form.append('file', file);
    // XMLHttpRequest y no fetch: fetch no informa el avance de una subida.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', ticket.uploadUrl);
    xhr.timeout = 5 * 60_000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    const lost = () => reject(new ApiError(0, 'NETWORK', 'Se perdió la conexión.'));
    xhr.onerror = lost;
    xhr.ontimeout = lost;
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else if (xhr.status >= 500 || xhr.status === 420 || xhr.status === 429) reject(new ApiError(503, 'STORAGE', 'El almacenamiento no responde.'));
      else reject(new ApiError(xhr.status, 'REJECTED', 'El almacenamiento rechazó la foto.'));
    };
    xhr.send(form);
  });
}

/** Espera creciente; sin conexión, hasta que vuelva la señal. */
async function wait(attempt: number) {
  if (!navigator.onLine) await new Promise((resolve) => window.addEventListener('online', resolve, { once: true }));
  await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt * (0.75 + Math.random() / 2)));
}

export const uploads = createUploadQueue({
  createUpload: (item) => api(createUploadsResponse, 'POST', `/stages/${item.stageId}/uploads`, {
    files: [{
      clientId: item.key, mime: item.mime, bytes: item.file.size, sha256: item.sha256,
      ...(item.allowDuplicate ? { allowDuplicate: true } : {}),
    }],
  }),
  sendFile,
  confirm: (id, body) => api(photo, 'POST', `/uploads/${id}/confirm`, body),
  onBackedUp: () => { void queryClient.invalidateQueries({ queryKey: ['data'] }); },
  wait,
});

window.addEventListener('beforeunload', (e) => {
  if (uploads.getSnapshot().some(isActive)) e.preventDefault();
});

export const useUploads = () => useSyncExternalStore(uploads.subscribe, uploads.getSnapshot);
