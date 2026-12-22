import { PHOTO_TYPES, photosResponse, stageDetail, type Photo as PhotoData, type PhotoType } from '@cotar/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Loader } from '../../components/Loader.tsx';
import { BottomSheet, EmptyState, ErrorState, Photo } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatDateTime, SOURCE_LABEL, TYPE_LABEL } from '../../lib/format.ts';
import { UploadSheet } from '../upload/UploadSheet.tsx';

const TAB: Record<string, PhotoType> = { antes: 'BEFORE', proceso: 'PROGRESS', despues: 'AFTER' };
const SLUG: Record<PhotoType, string> = { BEFORE: 'antes', PROGRESS: 'proceso', AFTER: 'despues' };
const EMPTY: Record<PhotoType, [string, string]> = {
  BEFORE: ['Aún no hay fotos del antes', 'Tómalas antes de empezar. Después ya no se podrá.'],
  PROGRESS: ['Aún no hay fotos del proceso', 'Registra lo que quedará tapado: tuberías, cables, impermeabilizante.'],
  AFTER: ['Aún no hay fotos del después', 'Intenta repetir el mismo ángulo de tus fotos del antes.'],
};
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

export function StagePage({ maxUploadBytes }: { maxUploadBytes: number }) {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const type = TAB[params.get('tab') ?? ''] ?? 'BEFORE';
  const [files, setFiles] = useState<File[] | null>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const stage = useQuery({
    queryKey: ['data', 'stage', id], queryFn: () => api(stageDetail, 'GET', `/stages/${encodeURIComponent(id)}`),
  });
  if (stage.isPending) return <Loader label="Abriendo la etapa" />;
  if (stage.error) return <ErrorState error={stage.error} onRetry={() => void stage.refetch()} />;

  const pick = (input: HTMLInputElement) => {
    if (input.files?.length) setFiles([...input.files]);
    input.value = ''; // Permite elegir otra vez el mismo archivo.
  };
  return (
    <>
      <Link to={`/proyectos/${stage.data.projectId}`} className="btn-text -ml-2">← {stage.data.projectName}</Link>
      <h1 className="mt-1 mb-5 text-3xl break-words">{stage.data.name}</h1>

      <nav aria-label="Momento de la obra" className="mb-5 grid grid-cols-3 rounded-2xl border border-subtle bg-surface p-1">
        {PHOTO_TYPES.map((t) => (
          <button key={t} type="button" aria-current={t === type ? 'page' : undefined}
            onClick={() => setParams({ tab: SLUG[t] }, { replace: true })}
            className={`tabular min-h-11 rounded-xl px-1 font-semibold ${t !== type ? 'text-muted' : t === 'BEFORE' ? 'bg-before' : t === 'AFTER' ? 'bg-brand text-white' : 'bg-selected'}`}>
            {TYPE_LABEL[t]} {stage.data.counts[t]}
          </button>
        ))}
      </nav>
      <PhotoGrid key={type} stageId={id} type={type} />

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-subtle bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-md gap-3">
          <button type="button" className="btn btn-quiet flex-1" onClick={() => camera.current?.click()}>Tomar foto</button>
          <button type="button" className="btn btn-primary flex-1" onClick={() => gallery.current?.click()}>Elegir fotos</button>
        </div>
        <input ref={gallery} type="file" hidden multiple accept={ACCEPT} aria-label="Elegir fotos" onChange={(e) => pick(e.target)} />
        <input ref={camera} type="file" hidden accept="image/*" capture="environment" aria-label="Tomar foto" onChange={(e) => pick(e.target)} />
      </div>
      {files && (
        <UploadSheet files={files} stageId={id} stageName={stage.data.name} defaultType={type}
          maxBytes={maxUploadBytes} onClose={() => setFiles(null)} />
      )}
    </>
  );
}

function PhotoGrid({ stageId, type }: { stageId: string; type: PhotoType }) {
  const [viewing, setViewing] = useState<PhotoData | null>(null);
  const photos = useInfiniteQuery({
    queryKey: ['data', 'photos', stageId, type],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api(photosResponse, 'GET',
      `/stages/${encodeURIComponent(stageId)}/photos?type=${type}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (page) => page.nextCursor,
  });
  if (photos.isPending) return <Loader label="Cargando fotos" />;
  if (photos.error && !photos.data) return <ErrorState error={photos.error} onRetry={() => void photos.refetch()} />;
  const items = photos.data.pages.flatMap((p) => p.items);
  if (!items.length) return <EmptyState title={EMPTY[type][0]} body={EMPTY[type][1]} />;
  return (
    <>
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
        {items.map((p) => (
          <li key={p.id} className="aspect-square">
            <button type="button" className="block size-full overflow-hidden rounded-lg" onClick={() => setViewing(p)}>
              <Photo src={p.thumbUrl} alt={p.caption || `${TYPE_LABEL[p.type]}, ${formatDateTime(p.takenAt)}`} />
            </button>
          </li>
        ))}
      </ul>
      {photos.hasNextPage && (
        <div className="mt-6 text-center">
          <button type="button" className="btn btn-quiet" disabled={photos.isFetchingNextPage} onClick={() => void photos.fetchNextPage()}>Ver más fotos</button>
        </div>
      )}
      <BottomSheet open={!!viewing} onClose={() => setViewing(null)} title={viewing ? TYPE_LABEL[viewing.type] : ''}>
        {viewing && (
          <>
            <img src={viewing.viewUrl} alt={viewing.caption ?? ''} width={viewing.width} height={viewing.height}
              className="max-h-[65dvh] w-full rounded-xl bg-canvas object-contain" />
            {viewing.caption && <p className="mt-4 break-words">{viewing.caption}</p>}
            <dl className="tabular mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Tomada</dt>
              <dd>{formatDateTime(viewing.takenAt)} <span className="text-muted">({SOURCE_LABEL[viewing.takenAtSource]})</span></dd>
              <dt className="text-muted">Subida</dt><dd>{formatDateTime(viewing.uploadedAt)}</dd>
              <dt className="text-muted">Respaldo</dt>
              <dd>✓ {viewing.isOriginal ? 'Respaldada' : 'Respaldada en tamaño reducido'}</dd>
            </dl>
          </>
        )}
      </BottomSheet>
    </>
  );
}
