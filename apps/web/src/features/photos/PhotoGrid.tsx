import { originalResponse, photo as photoSchema, type PhotoType } from '@cotar/shared';
import { CloudCheck, Download, LockKeyhole, Pencil, Star, Trash2 } from 'lucide-react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { TYPE_ICON } from '../../components/icons.tsx';
import { PhotosSkeleton } from '../../components/skeletons.tsx';
import { EmptyState, ErrorState, order, Photo } from '../../components/ui.tsx';
import { api, messageOf } from '../../lib/api.ts';
import { formatDateTime, SOURCE_LABEL, TYPE_LABEL } from '../../lib/format.ts';
import { morph } from '../../lib/motion.ts';
import { photosQuery } from '../../lib/queries.ts';
import { showToast } from '../../lib/toast.ts';
import { refresh, sendToTrash } from '../../lib/trash.ts';
import { EditPhotoSheet } from './EditPhotoSheet.tsx';
import { PhotoViewer } from './PhotoViewer.tsx';

const EMPTY: Record<PhotoType, [string, string]> = {
  BEFORE: ['Aún no hay fotos del antes', 'Tómalas antes de empezar. Después ya no se podrá.'],
  PROGRESS: ['Aún no hay fotos de durante la obra', 'Registra lo que quedará tapado: tuberías, cables, impermeabilizante.'],
  AFTER: ['Aún no hay fotos del después', 'Intenta repetir el mismo ángulo de tus fotos del antes.'],
};

export function PhotoGrid({ stageId, type, projectId, expected }: {
  stageId: string; type: PhotoType; projectId?: string; expected?: number;
}) {
  // `activeId` es la miniatura que se transforma en la foto grande, y de regreso.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const grid = useRef<HTMLUListElement>(null);
  const query = useInfiniteQuery(photosQuery(stageId, type));
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const photos = query.data?.pages.flatMap((page) => page.items) ?? [];
  const index = photos.findIndex((p) => p.id === activeId);
  const active = photos[index];
  const feature = useMutation({
    mutationFn: () => api(photoSchema, 'PATCH', `/photos/${active!.id}`, { isFeatured: !active!.isFeatured }),
    onSuccess: () => refresh(),
    onError: (err) => showToast(messageOf(err)),
  });

  const download = useMutation({
    mutationFn: () => api(originalResponse, 'GET', `/photos/${active!.id}/original`),
    // Llega como archivo adjunto: la página no cambia.
    onSuccess: ({ url }) => window.location.assign(url),
    onError: (err) => showToast(messageOf(err)),
  });

  useEffect(() => {
    if (open && index >= photos.length - 3 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [open, index, photos.length, hasNextPage, isFetchingNextPage]);
  const thumb = () => grid.current?.querySelector<HTMLElement>(`[data-photo="${activeId}"]`);
  // Al cerrar, el foco vuelve a la miniatura de la última foto vista.
  useLayoutEffect(() => { if (!open) thumb()?.focus({ preventScroll: true }); }, [open]);
  // Cambió de momento o de etapa mientras se veía: ya no pertenece a esta lista.
  useEffect(() => { if (open && !active) { setOpen(false); setEditing(false); } }, [open, active]);

  if (query.isPending) return <PhotosSkeleton count={expected} />;
  if (!query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!photos.length) return <EmptyState icon={TYPE_ICON[type]} title={EMPTY[type][0]} body={EMPTY[type][1]} />;

  const show = (id: string) => { flushSync(() => setActiveId(id)); morph(() => setOpen(true)); };
  const close = () => {
    thumb()?.scrollIntoView({ block: 'nearest' });
    morph(() => setOpen(false));
  };
  const action = 'press grid min-h-15 min-w-0 flex-1 place-content-center place-items-center gap-1 rounded-xl border border-white/30 px-1 text-xs font-semibold focus-visible:outline-white disabled:opacity-50';
  return (
    <>
      <ul ref={grid} className="photo-grid">
        {photos.map((p, i) => (
          <li key={p.id} className="rise photo-cell aspect-square" style={order(i % 50)}>
            <button type="button" data-photo={p.id} className="press group relative block size-full overflow-hidden rounded-lg" onClick={() => show(p.id)}
              style={{ viewTransitionName: activeId === p.id && !open ? 'photo' : undefined }}>
              <Photo src={p.thumbUrl} alt={p.caption || `${TYPE_LABEL[p.type]}, ${formatDateTime(p.takenAt)}`} className="card-photo" />
              {(p.isFeatured || p.isPrivate) && (
                <span className="absolute bottom-1.5 left-1.5 flex gap-1 text-xs font-semibold text-ink">
                  {p.isFeatured && <span className="pop rounded-md bg-selected p-1"><Star className="size-3.5 fill-current" /><span className="sr-only">Destacada</span></span>}
                  {p.isPrivate && <span className="pop rounded-md bg-surface p-1"><LockKeyhole className="size-3.5" /><span className="sr-only">Privada</span></span>}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <div className="mt-6 text-center">
          <button type="button" className="btn btn-quiet" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {isFetchingNextPage ? 'Cargando…' : 'Ver más fotos'}
          </button>
        </div>
      )}
      {open && active && (
        <PhotoViewer photos={photos} index={index} total={Math.max(expected ?? 0, photos.length)}
          onIndex={(i) => setActiveId(photos[i]!.id)} onClose={close} details={(
            <>
              <p>{formatDateTime(active.takenAt)} · {SOURCE_LABEL[active.takenAtSource]}{active.isPrivate && ' · Privada'}</p>
              <p className="flex items-start gap-1"><CloudCheck className="mt-0.5 size-4" /><span>{active.isOriginal ? 'Guardada' : 'Guardada en tamaño reducido'} el {formatDateTime(active.uploadedAt)}{active.hasSecondCopy && ' · con segunda copia'}</span></p>
            </>
          )} actions={(
            <>
              <button type="button" aria-pressed={active.isFeatured} disabled={feature.isPending} onClick={() => feature.mutate()}
                className={`${action} ${active.isFeatured ? 'border-selected! bg-selected text-ink' : ''}`}><Star key={String(active.isFeatured)} className={active.isFeatured ? 'spin-pop fill-current' : ''} />{active.isFeatured ? 'Destacada' : 'Destacar'}</button>
              <button type="button" className={action} onClick={() => setEditing(true)}><Pencil />Editar</button>
              <button type="button" className={action} aria-label={active.isOriginal ? 'Descargar original' : 'Descargar foto'} disabled={download.isPending} onClick={() => download.mutate()}><Download />Descargar</button>
              {/* Se cierra el visor para que "Deshacer" quede a la vista. */}
              <button type="button" className={action} onClick={() => void sendToTrash(`/photos/${active.id}`, 'Foto en la papelera.', close)}><Trash2 />Borrar</button>
            </>
          )} />
      )}
      {editing && active && <EditPhotoSheet photo={active} projectId={projectId} onClosed={() => setEditing(false)} />}
    </>
  );
}
