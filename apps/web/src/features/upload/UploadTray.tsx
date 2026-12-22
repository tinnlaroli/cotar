import { useState } from 'react';
import { plural } from '../../lib/format.ts';
import { isActive, type UploadItem } from './queue.ts';
import { uploads, useUploads } from './uploads.ts';

/** Único lugar que decide el texto de respaldo. */
function backupText(i: UploadItem): string {
  switch (i.state) {
    case 'waiting': return 'En espera';
    case 'uploading': return `Subiendo ${Math.round(i.progress * 100)} %`;
    case 'verifying': return 'Verificando';
    case 'done': return i.isOriginal ? '✓ Respaldada' : '✓ Respaldada en tamaño reducido';
    case 'duplicate': return i.duplicate?.inTrash
      ? `Está en la papelera de ${i.duplicate.stageName} y se borrará. No cuenta como respaldo.`
      : `Ya está en ${i.duplicate?.stageName}`;
    case 'error': return `No se subió. ${i.error ?? ''}`;
  }
}

export function UploadTray() {
  const items = useUploads();
  const [open, setOpen] = useState(true);
  if (!items.length) return null;
  const active = items.filter(isActive).length;
  const done = items.filter((i) => i.state === 'done').length;
  const attention = items.length - active - done;
  const title = active ? `Subiendo: ${done} de ${items.length} respaldadas`
    : attention ? `${plural(attention, 'foto necesita', 'fotos necesitan')} tu atención`
      : plural(done, 'foto respaldada', 'fotos respaldadas');
  return (
    <section aria-label="Subida de fotos" className="fixed inset-x-3 bottom-24 z-20 mx-auto max-w-md rounded-2xl border border-subtle bg-surface shadow-lg">
      <div className="flex items-center justify-between gap-3 px-4 py-2">
        <h2 role="status" className="tabular text-base">{title}</h2>
        {active || attention
          ? <button type="button" className="btn-text" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Ver'}</button>
          : <button type="button" className="btn-text" onClick={() => uploads.clearDone()}>Listo</button>}
      </div>
      <div className="h-1 bg-subtle" aria-hidden="true">
        <div className="h-full bg-brand" style={{ width: `${(items.reduce((n, i) => n + (i.state === 'done' ? 1 : i.progress * 0.9), 0) / items.length) * 100}%` }} />
      </div>
      {open && (
        <div className="max-h-[45dvh] overflow-y-auto px-4 py-3">
          <p className="mb-3 text-sm text-muted">
            {active ? 'Mantén Cotar abierta hasta terminar.' : 'Conserva también las fotos en tu teléfono: aún falta la segunda copia.'}
          </p>
          <ul className="grid gap-3">
            {items.map((i) => (
              <li key={i.key} className="flex items-center gap-3">
                <img src={i.previewUrl} alt="" className="size-11 shrink-0 rounded-lg bg-subtle object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="tabular text-sm font-medium">{backupText(i)}</p>
                  {(i.state === 'error' || i.state === 'duplicate') && (
                    <div className="flex flex-wrap gap-x-3">
                      {i.state === 'error'
                        ? <button type="button" className="btn-text" onClick={() => uploads.retry(i.key)}>Reintentar</button>
                        : <button type="button" className="btn-text" onClick={() => uploads.uploadAnyway(i.key)}>Subir de todos modos</button>}
                      <button type="button" className="btn-text" onClick={() => uploads.remove(i.key)}>{i.state === 'error' ? 'Descartar' : 'Omitir'}</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
