import { PHOTO_TYPES, type PhotoType, type StageDetail } from '@cotar/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { Go } from '../../components/Go.tsx';
import { BottomSheet, ErrorState, FormError, MenuButton } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatMoney, plural, TYPE_LABEL } from '../../lib/format.ts';
import { setDirection } from '../../lib/motion.ts';
import { meQuery, pairsQuery, photosQuery, projectQuery, purchasesQuery, stageQuery } from '../../lib/queries.ts';
import { refresh, sendToTrash } from '../../lib/trash.ts';
import { PhotoGrid } from '../photos/PhotoGrid.tsx';
import { UploadSheet } from '../upload/UploadSheet.tsx';
import { StageNotes } from './StageNotes.tsx';
import { StageStatus } from './StageStatus.tsx';

const TAB: Record<string, PhotoType> = { antes: 'BEFORE', proceso: 'PROGRESS', despues: 'AFTER' };
const SLUG: Record<PhotoType, string> = { BEFORE: 'antes', PROGRESS: 'proceso', AFTER: 'despues' };
const PILL: Record<PhotoType, string> = { BEFORE: 'bg-before', PROGRESS: 'bg-selected', AFTER: 'bg-brand' };
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

export function StagePage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const type = TAB[params.get('tab') ?? ''] ?? 'BEFORE';
  const index = PHOTO_TYPES.indexOf(type);
  const [slide, setSlide] = useState('');
  const [menu, setMenu] = useState(false);
  const [files, setFiles] = useState<File[] | null>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  // La pantalla anterior ya conocía estos nombres: el encabezado no espera a la red.
  const known = useLocation().state as { name?: string; projectName?: string; projectId?: string } | null;
  const maxUploadBytes = useQuery(meQuery).data?.maxUploadBytes;

  const { data: stage, error, refetch } = useQuery(stageQuery(id));
  const loaded = !!stage;
  useEffect(() => {
    if (loaded) for (const t of PHOTO_TYPES) void queryClient.prefetchInfiniteQuery(photosQuery(id, t));
  }, [id, loaded]);
  if (error && !stage) return <ErrorState error={error} onRetry={() => void refetch()} />;

  const name = stage?.name ?? known?.name;
  const projectName = stage?.projectName ?? known?.projectName;
  const projectId = stage?.projectId ?? known?.projectId;
  const pick = (input: HTMLInputElement) => {
    if (input.files?.length) setFiles([...input.files]);
    input.value = ''; // Permite elegir otra vez el mismo archivo.
  };
  const select = (t: PhotoType) => {
    if (t === type) return;
    setSlide(PHOTO_TYPES.indexOf(t) > index ? 'from-right' : 'from-left');
    setParams({ tab: SLUG[t] }, { replace: true, state: known, preventScrollReset: true });
  };
  return (
    <>
      <div className="flex items-center justify-between gap-3">
      {projectId ? (
        <Go to={`/proyectos/${projectId}`} back className="btn-text -ml-2" prefetch={() => void queryClient.prefetchQuery(projectQuery(projectId))}>
          ← <span className="vt-project-title ml-1">{projectName}</span>
        </Go>
      ) : <div className="skeleton my-2.5 h-6 w-32 rounded-lg" />}
      {stage && <MenuButton label="Opciones de la etapa" onClick={() => setMenu(true)} />}
      </div>
      {name ? <h1 className="vt-stage-title mt-1 mb-4 w-fit max-w-full text-3xl break-words">{name}</h1>
        : <div className="skeleton mt-1 mb-4 h-9 w-48 rounded-lg" />}
      {stage ? (
        <>
          <StageStatus stage={stage} />
          <StageTools stage={stage} />
          <StageNotes key={id} stage={stage} />
        </>
      ) : (
        <div aria-hidden="true">
          <div className="skeleton mb-5 h-11 rounded-full" />
          <div className="mb-5 grid grid-cols-2 gap-3"><div className="skeleton h-24 rounded-2xl" /><div className="skeleton h-24 rounded-2xl" /></div>
          <div className="skeleton mb-6 h-19 rounded-xl" />
        </div>
      )}

      <nav aria-label="Momento de la obra" className="relative mb-5 grid grid-cols-3 rounded-2xl border border-subtle bg-surface p-1">
        <span aria-hidden="true" style={{ translate: `${index * 100}% 0` }}
          className={`tab-pill absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-xl ${PILL[type]}`} />
        {PHOTO_TYPES.map((t) => (
          <button key={t} type="button" aria-current={t === type ? 'page' : undefined} onClick={() => select(t)}
            className={`tabular press relative min-h-11 rounded-xl px-1 font-semibold transition-colors duration-300 ${t !== type ? 'text-muted' : t === 'AFTER' ? 'text-white' : 'text-ink'}`}>
            {TYPE_LABEL[t]} <span key={stage?.counts[t]} className={stage ? 'pop inline-block' : 'opacity-0'}>{stage?.counts[t] ?? 0}</span>
          </button>
        ))}
      </nav>
      <div key={type} className={slide}><PhotoGrid stageId={id} type={type} projectId={projectId} expected={stage?.counts[type]} /></div>

      <div className="vt-bar fixed inset-x-0 bottom-0 z-10 border-t border-subtle bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-md gap-3">
          <button type="button" className="btn btn-quiet flex-1" disabled={!stage} onClick={() => camera.current?.click()}>Tomar foto</button>
          <button type="button" className="btn btn-primary flex-1" disabled={!stage} onClick={() => gallery.current?.click()}>Elegir fotos</button>
        </div>
        <input ref={gallery} type="file" hidden multiple accept={ACCEPT} aria-label="Elegir fotos" onChange={(e) => pick(e.target)} />
        <input ref={camera} type="file" hidden accept="image/*" capture="environment" aria-label="Tomar foto" onChange={(e) => pick(e.target)} />
      </div>
      {stage && <BottomSheet open={menu} onClose={() => setMenu(false)} title="Etapa"><StageMenu stage={stage} onDone={() => setMenu(false)} /></BottomSheet>}
      {files && stage && maxUploadBytes && (
        <UploadSheet files={files} stageId={id} stageName={stage.name} defaultType={type}
          maxBytes={maxUploadBytes} onClosed={() => setFiles(null)} />
      )}
    </>
  );
}

function StageTools({ stage }: { stage: StageDetail }) {
  const pairs = useQuery(pairsQuery(stage.id)).data?.items;
  const first = pairs?.[0];
  const card = 'card grid min-h-24 content-end overflow-hidden rounded-2xl border border-subtle bg-surface p-3';
  const { purchases } = stage;
  return (
    <div className="mb-5 grid grid-cols-2 gap-3">
      <Go to={`/etapas/${stage.id}/comparar`} state={{ name: stage.name }} className={`${card} relative`}
        prefetch={() => void queryClient.prefetchQuery(pairsQuery(stage.id))}>
        {first && (
          <span aria-hidden="true" className="absolute inset-0">
            <img src={first.after.thumbUrl} alt="" className="absolute inset-0 size-full object-cover" />
            <img src={first.before.thumbUrl} alt="" className="absolute inset-0 size-full object-cover [clip-path:inset(0_50%_0_0)]" />
            <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-surface" />
          </span>
        )}
        <span className={first ? 'relative w-fit rounded-lg bg-surface px-2 py-0.5' : ''}>
          <span className="block font-display font-bold">Comparar</span>
          <span className="tabular block text-sm text-muted">{pairs?.length ? plural(pairs.length, 'comparación', 'comparaciones') : 'Antes y después'}</span>
        </span>
      </Go>
      <Go to={`/proyectos/${stage.projectId}/compras?etapa=${stage.id}`} className={card}
        prefetch={() => void queryClient.prefetchQuery(purchasesQuery(stage.projectId))}>
        {purchases.count > 0 && <span className="tabular block truncate font-display text-lg font-bold">{formatMoney(purchases.totalCents)}</span>}
        <span className="block font-display font-bold">Compras</span>
        <span className="tabular block text-sm text-muted">{purchases.count ? plural(purchases.count, 'compra', 'compras') : 'Materiales de esta etapa'}</span>
      </Go>
    </div>
  );
}

function StageMenu({ stage, onDone }: { stage: StageDetail; onDone: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState(stage.name);
  const rename = useMutation({
    mutationFn: () => api(null, 'PATCH', `/stages/${stage.id}`, { name }),
    onSuccess: async () => { await refresh(); onDone(); },
  });
  return (
    <form className="grid gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); rename.mutate(); }}>
      <label className="grid gap-1.5 font-medium">Nombre
        <input className="field" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <FormError error={rename.error} />
      <button className="btn btn-primary" disabled={rename.isPending || !name.trim() || name.trim() === stage.name}>Guardar</button>
      <button type="button" className="btn btn-quiet" onClick={() => void sendToTrash(`/stages/${stage.id}`, `${stage.name} está en la papelera.`, () => {
        setDirection('back');
        return navigate(`/proyectos/${stage.projectId}`, { viewTransition: true });
      })}>Enviar etapa a la papelera</button>
      <p className="text-sm text-muted">Se van con ella sus fotos, compras y comparaciones. Puedes restaurarla durante 30 días.</p>
    </form>
  );
}
