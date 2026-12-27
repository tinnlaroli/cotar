import { ChevronDown, CloudUpload, RotateCcw, RotateCw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { Check, Progress } from '../../components/ui.tsx';
import { showToast } from '../../lib/toast.ts';
import { restore } from '../../lib/trash.ts';
import { plural } from '../../lib/format.ts';
import { isActive, type UploadItem } from './queue.ts';
import { uploads, useUploads } from './uploads.ts';

/** Único lugar que decide el texto de cada subida. */
function backupText(i: UploadItem): string {
  switch (i.state) {
    case 'waiting': return 'En espera';
    case 'uploading': return `Subiendo ${Math.round(i.progress * 100)} %`;
    case 'verifying': return 'Comprobando que llegó bien';
    case 'done': return `Guardada en ${i.stageName}${i.isOriginal ? '' : ', en tamaño reducido'}`;
    case 'duplicate': return i.duplicate?.inTrash
      ? `Está en la papelera de ${i.duplicate.stageName} y se borrará. No cuenta como guardada.`
      : `Ya está en ${i.duplicate?.stageName}`;
    case 'error': return `No se subió. ${i.error ?? ''}`;
  }
}

async function restoreDuplicate(i: UploadItem) {
  try {
    await restore(`/photos/${i.duplicate!.photoId}`);
    uploads.remove(i.key);
    showToast('Foto restaurada.');
  } catch {
    showToast('Está dentro de una etapa borrada. Restaura la etapa desde la papelera.');
  }
}

export function UploadTray() {
  const items = useUploads();
  const [open, setOpen] = useState(true);
  const [leaving, setLeaving] = useState(false);
  // La guía cuenta el avance en su propia pantalla; aquí solo aparece si algo falló.
  const guided = useLocation().pathname === '/empezar';
  if (!items.length || (guided && items.every((i) => isActive(i) || i.state === 'done'))) return null;
  const active = items.filter(isActive).length;
  const done = items.filter((i) => i.state === 'done').length;
  const attention = items.length - active - done;
  const title = active ? items.length === 1 ? 'Guardando tu foto' : `Guardando: ${done} de ${items.length} listas`
    : attention ? `${plural(attention, 'foto necesita', 'fotos necesitan')} tu atención`
      : done === 1 ? 'Tu foto ya está guardada' : `Tus ${done} fotos ya están guardadas`;
  return (
    <section aria-label="Subida de fotos" className={`${leaving ? 'tray-out' : 'tray-in'} vt-tray fixed inset-x-3 bottom-24 z-20 mx-auto max-w-md rounded-2xl border border-subtle bg-surface shadow-lg`}
      onAnimationEnd={(e) => { if (leaving && e.target === e.currentTarget) { setLeaving(false); uploads.clearDone(); } }}>
      <div className="flex items-center justify-between gap-3 px-4 py-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <span key={active ? 'subiendo' : attention ? 'atencion' : 'listo'} className={`badge-in grid size-9 shrink-0 place-items-center rounded-full ${active || !attention ? 'bg-brand text-white' : 'bg-selected'}`}>
            {active ? <CloudUpload className="lift" /> : attention ? <TriangleAlert /> : <Check onBrand />}
          </span>
          <h2 role="status" className="tabular text-base">{title}</h2>
        </span>
        {active || attention
          ? <button type="button" aria-label="Detalle de la subida" className="press grid size-11 shrink-0 place-items-center text-brand" aria-expanded={open} onClick={() => setOpen(!open)}>
            <ChevronDown className={`transition-transform duration-300 ${open ? '' : 'rotate-180'}`} /></button>
          : <button type="button" className="btn-text" onClick={() => setLeaving(true)}>Listo</button>}
      </div>
      <Progress className="h-1" value={items.reduce((n, i) => n + (i.state === 'done' ? 1 : i.progress * 0.9), 0) / items.length} />
      <div className={`fold ${open ? 'fold-open' : ''}`} inert={!open}>
        <div className="max-h-[45dvh] min-h-0 overflow-y-auto px-4">
          <p className="mt-3 mb-3 text-sm text-muted">
            {active ? 'Mantén Cotar abierta hasta terminar.' : 'Conserva también las fotos en tu teléfono: aún falta la segunda copia.'}
          </p>
          <ul className="grid gap-3 pb-3">
            {items.map((i) => (
              <li key={i.key} className="rise flex items-center gap-3">
                <img src={i.previewUrl} alt="" className="size-11 shrink-0 rounded-lg bg-subtle object-cover" />
                <div className="min-w-0 flex-1">
                  <p key={i.state} className="swap tabular text-sm font-medium">{i.state === 'done' && <><Check /> </>}{backupText(i)}</p>
                  {(i.state === 'error' || i.state === 'duplicate') && (
                    <div className="flex flex-wrap gap-x-3">
                      {i.state === 'error'
                        ? <button type="button" className="btn-text" onClick={() => uploads.retry(i.key)}><RotateCw />Reintentar</button>
                        : <button type="button" className="btn-text" onClick={() => uploads.uploadAnyway(i.key)}>Subir de todos modos</button>}
                      {i.duplicate?.inTrash && <button type="button" className="btn-text" onClick={() => void restoreDuplicate(i)}><RotateCcw />Restaurar</button>}
                      <button type="button" className="btn-text" onClick={() => uploads.remove(i.key)}>{i.state === 'error' ? 'Descartar' : 'Omitir'}</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
