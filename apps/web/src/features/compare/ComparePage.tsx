import { pair as pairSchema, type Photo as PhotoData, type PhotoType } from '@cotar/shared';
import { ArrowLeft, Camera, ImagePlus, Plus, SquareSplitHorizontal, X } from 'lucide-react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { Go } from '../../components/Go.tsx';
import { CompareSkeleton, PhotosSkeleton } from '../../components/skeletons.tsx';
import { BottomSheet, EmptyState, ErrorState, FormError, order, Photo } from '../../components/ui.tsx';
import { api, messageOf } from '../../lib/api.ts';
import { formatDateTime, TYPE_LABEL } from '../../lib/format.ts';
import { pairsQuery, photosQuery, stageQuery } from '../../lib/queries.ts';
import { showToast } from '../../lib/toast.ts';
import { refresh } from '../../lib/trash.ts';
import { BeforeAfterSlider } from './BeforeAfterSlider.tsx';

export function ComparePage() {
  const { id = '' } = useParams();
  const [creating, setCreating] = useState(false);
  const known = useLocation().state as { name?: string } | null;
  const stage = useQuery(stageQuery(id)).data;
  const { data, error, refetch } = useQuery(pairsQuery(id));
  const name = stage?.name ?? known?.name ?? 'Etapa';
  const missing = stage && (!stage.counts.BEFORE ? 'BEFORE' : !stage.counts.AFTER && !stage.counts.PROGRESS ? 'AFTER' : null);
  const remove = useMutation({
    mutationFn: (pairId: string) => api(null, 'DELETE', `/pairs/${pairId}`),
    onSuccess: async (_r, pairId) => {
      const gone = data?.items.find((p) => p.id === pairId);
      await refresh();
      showToast('Comparación quitada. Tus fotos siguen en la etapa.', gone && (async () => {
        await api(pairSchema, 'POST', `/stages/${id}/pairs`, {
          title: gone.title ?? '', beforePhotoId: gone.before.id, afterPhotoId: gone.after.id,
        });
        await refresh();
      }));
    },
    onError: (err) => showToast(messageOf(err)),
  });
  return (
    <>
      <Go to={`/etapas/${id}`} back state={{ name }} className="btn-text -ml-2"><ArrowLeft /><span className="vt-stage-title">{name}</span></Go>
      <h1 className="mt-1 mb-5 text-3xl">Comparar</h1>
      {error && !data ? <ErrorState error={error} onRetry={() => void refetch()} />
        : !data ? <CompareSkeleton />
          : !data.items.length ? (
            missing ? (
              <EmptyState icon={Camera} title={missing === 'BEFORE' ? 'Falta una foto del antes' : 'Falta una foto del después'}
                body={missing === 'BEFORE' ? 'Agrega en esta etapa una foto de cómo estaba.' : 'Cuando avances, agrega una foto del mismo lugar y compárala aquí.'}>
                <Go to={`/etapas/${id}?tab=${missing === 'BEFORE' ? 'antes' : 'despues'}`} back className="btn btn-primary">Ir a las fotos</Go>
              </EmptyState>
            ) : <EmptyState icon={SquareSplitHorizontal} title="Compara el cambio" body="Elige una foto del antes y otra del después del mismo lugar." />
          ) : (
            <ul className="mx-auto grid max-w-3xl gap-10">
              {data.items.map((p, i) => (
                <li key={p.id} className="rise" style={order(i)}>
                  <BeforeAfterSlider before={p.before} after={p.after} title={p.title} />
                  <button type="button" className="btn-text -ml-2" disabled={remove.isPending} aria-label={`Quitar comparación ${p.title ?? ''}`} onClick={() => remove.mutate(p.id)}><X />Quitar</button>
                </li>
              ))}
            </ul>
          )}
      {stage && !missing && (
        <div className="vt-bar fixed inset-x-0 bottom-0 z-10 border-t border-subtle bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" className="btn btn-primary mx-auto flex w-full max-w-md" onClick={() => setCreating(true)}><Plus />Nueva comparación</button>
        </div>
      )}
      {creating && stage && <PairSheet stageId={id} counts={stage.counts} onClosed={() => setCreating(false)} />}
    </>
  );
}

function PairSheet({ stageId, counts, onClosed }: { stageId: string; counts: Record<PhotoType, number>; onClosed: () => void }) {
  const [open, setOpen] = useState(true);
  const [side, setSide] = useState<'before' | 'after'>('before');
  const [afterType, setAfterType] = useState<PhotoType>(counts.AFTER ? 'AFTER' : 'PROGRESS');
  const [picked, setPicked] = useState<{ before?: PhotoData; after?: PhotoData }>({});
  const [title, setTitle] = useState('');
  const create = useMutation({
    mutationFn: () => api(pairSchema, 'POST', `/stages/${stageId}/pairs`, {
      title, beforePhotoId: picked.before!.id, afterPhotoId: picked.after!.id,
    }),
    onSuccess: async () => { await refresh(); setOpen(false); },
  });
  const pick = (photo: PhotoData) => {
    setPicked({ ...picked, [side]: photo });
    if (side === 'before' && !picked.after) setSide('after');
  };
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} onClosed={onClosed} title="Nueva comparación">
      <div className="grid grid-cols-1 gap-4">
        <div className="grid grid-cols-2 gap-3">
          {(['before', 'after'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}
              className={`press relative aspect-[4/3] overflow-hidden rounded-xl border-2 bg-canvas ${side === s ? 'border-brand' : 'border-subtle'}`}>
              {picked[s] && <span key={picked[s].id} className="pop absolute inset-0"><Photo src={picked[s].thumbUrl} alt="" /></span>}
              <span className={`absolute top-2 left-2 rounded-md px-2 py-0.5 text-sm font-semibold ${s === 'before' ? 'bg-before' : 'bg-surface'}`}>{s === 'before' ? 'Antes' : 'Después'}</span>
              {!picked[s] && <span className="grid place-items-center gap-1 text-sm text-muted"><ImagePlus className="size-6" />Elige abajo</span>}
            </button>
          ))}
        </div>
        {side === 'after' && counts.AFTER > 0 && counts.PROGRESS > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {(['AFTER', 'PROGRESS'] as const).map((t) => (
              <button key={t} type="button" aria-pressed={afterType === t} onClick={() => setAfterType(t)}
                className={`press min-h-11 rounded-xl border font-semibold ${afterType === t ? 'border-ink bg-ink text-white' : 'border-subtle'}`}>{TYPE_LABEL[t]}</button>
            ))}
          </div>
        )}
        <div key={side + afterType} className={side === 'after' ? 'from-right' : 'from-left'}>
          <Picker stageId={stageId} type={side === 'before' ? 'BEFORE' : afterType} selected={picked[side]?.id} onPick={pick} />
        </div>
        <label className="grid gap-1.5 font-medium">Título (opcional)
          <input className="field" maxLength={120} placeholder="Azotea, lado norte" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <FormError error={create.error} />
        <button type="button" className="btn btn-primary sticky bottom-0" disabled={!picked.before || !picked.after || create.isPending} onClick={() => create.mutate()}><SquareSplitHorizontal />Comparar</button>
      </div>
    </BottomSheet>
  );
}

function Picker({ stageId, type, selected, onPick }: { stageId: string; type: PhotoType; selected?: string; onPick: (photo: PhotoData) => void }) {
  const { data, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery(photosQuery(stageId, type));
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <PhotosSkeleton count={6} />;
  return (
    <>
      <ul className="grid grid-cols-4 gap-1.5">
        {data.pages.flatMap((page) => page.items).map((p) => (
          <li key={p.id} className="aspect-square">
            <button type="button" aria-pressed={selected === p.id} aria-label={p.caption || `${TYPE_LABEL[p.type]}, ${formatDateTime(p.takenAt)}`} onClick={() => onPick(p)}
              className={`press size-full overflow-hidden rounded-lg ${selected === p.id ? 'ring-3 ring-brand ring-offset-2' : ''}`}><Photo src={p.thumbUrl} alt="" /></button>
          </li>
        ))}
      </ul>
      {hasNextPage && <button type="button" className="btn-text mt-2" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>Ver más</button>}
    </>
  );
}
