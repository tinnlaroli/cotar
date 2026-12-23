import type { projectDetail } from '@cotar/shared';
import { stageSummary } from '@cotar/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams, useViewTransitionState } from 'react-router';
import type { z } from 'zod';
import { queryClient } from '../../app/query.ts';
import { Go } from '../../components/Go.tsx';
import { StagesSkeleton } from '../../components/skeletons.tsx';
import { BottomSheet, EmptyState, ErrorState, FormError, MenuButton, order, Photo } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { formatMoney, plural, STATUS_LABEL } from '../../lib/format.ts';
import { setDirection } from '../../lib/motion.ts';
import { photosQuery, projectQuery, projectsQuery, purchasesQuery, stageQuery } from '../../lib/queries.ts';
import { refresh, sendToTrash } from '../../lib/trash.ts';
import { ShareSheet } from '../share/ShareSheet.tsx';
import { DownloadSheet } from './DownloadSheet.tsx';

export function ProjectPage() {
  const { id = '' } = useParams();
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const { data: project, error, refetch } = useQuery(projectQuery(id));
  // Lo que Home ya sabe se muestra al instante; solo las etapas esperan.
  const known = queryClient.getQueryData(projectsQuery.queryKey)?.items.find((p) => p.id === id);
  if (error && !project) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const name = project?.name ?? known?.name;
  const location = project?.location ?? known?.location;
  const cover = known?.coverUrl ?? project?.stages.find((s) => s.coverUrl)?.coverUrl;
  const total = project?.stages.length ?? known?.stagesTotal;
  const done = project?.stages.filter((s) => s.status === 'DONE').length ?? known?.stagesDone;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Go to="/" back className="btn-text -ml-2">← Tus proyectos</Go>
        {project && (
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-quiet min-h-11" onClick={() => setSharing(true)}>Compartir</button>
            <MenuButton label="Opciones del proyecto" onClick={() => setMenu(true)} />
          </div>
        )}
      </div>
      {cover && <div className="vt-cover mt-2 aspect-[5/2] overflow-hidden rounded-2xl sm:aspect-[4/1]"><Photo src={cover} alt="" /></div>}
      <div className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          {name ? <h1 className="vt-project-title w-fit max-w-full text-3xl break-words">{name}</h1> : <div className="skeleton h-9 w-56 rounded-lg" />}
          {total === undefined ? <div className="skeleton mt-2 h-5 w-40 rounded-lg" /> : (
            <p className="tabular mt-1 text-muted">
              {location && `${location} · `}{done} de {plural(total, 'etapa terminada', 'etapas terminadas')}
            </p>
          )}
          {project?.description && <p className="mt-2 max-w-prose break-words whitespace-pre-line">{project.description}</p>}
        </div>
        {!!project?.stages.length && <button type="button" className="btn btn-quiet rise" onClick={() => setAdding(true)}>Agregar etapa</button>}
      </div>
      {!project ? <StagesSkeleton count={total || undefined} /> : project.stages.length === 0 ? (
        <EmptyState title="Divide la obra en etapas" body="Por ejemplo: Techo, Entrada o Pintura. Cada una guarda sus propias fotos.">
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Agregar etapa</button>
        </EmptyState>
      ) : (
        <ol className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface">
          {project.stages.map((stage, i) => (
            <li key={stage.id} className="rise" style={order(i)}><StageRow stage={stage} projectId={id} projectName={project.name} /></li>
          ))}
        </ol>
      )}
      {!!project?.stages.length && <PurchasesLink project={project} />}
      {project && <BottomSheet open={menu} onClose={() => setMenu(false)} title="Proyecto"><ProjectMenu project={project} onDone={() => setMenu(false)} onDownload={() => { setMenu(false); setDownloading(true); }} /></BottomSheet>}
      {project && <BottomSheet open={sharing} onClose={() => setSharing(false)} title={`Compartir ${project.name}`}><ShareSheet projectId={id} /></BottomSheet>}
      {project && <BottomSheet open={downloading} onClose={() => setDownloading(false)} title="Descargar obra"><DownloadSheet projectId={id} /></BottomSheet>}
      <BottomSheet open={adding} onClose={() => setAdding(false)} title="Agregar etapa">
        <NewStageForm projectId={id} onDone={() => setAdding(false)} />
      </BottomSheet>
    </>
  );
}

type Project = z.infer<typeof projectDetail>;

function PurchasesLink({ project: { id, purchases } }: { project: Project }) {
  return (
    <Go to={`/proyectos/${id}/compras`} prefetch={() => void queryClient.prefetchQuery(purchasesQuery(id))}
      className="card rise mt-5 flex items-center justify-between gap-4 rounded-2xl border border-subtle bg-surface p-4">
      <span>
        <span className="block font-display text-lg font-bold">Compras de materiales</span>
        <span className="tabular block text-sm text-muted">{purchases.count ? plural(purchases.count, 'compra', 'compras') : 'Guarda qué compraste, dónde y cuánto costó'}</span>
      </span>
      {purchases.count > 0 && <span className="tabular shrink-0 font-display text-lg font-bold">{formatMoney(purchases.totalCents)}</span>}
    </Go>
  );
}

function ProjectMenu({ project, onDone, onDownload }: { project: Project; onDone: () => void; onDownload: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState(project.name);
  const [location, setLocation] = useState(project.location ?? '');
  const [description, setDescription] = useState(project.description ?? '');
  const save = useMutation({
    mutationFn: () => api(null, 'PATCH', `/projects/${project.id}`, { name, location, description }),
    onSuccess: async () => { await refresh(); onDone(); },
  });
  return (
    <form className="grid grid-cols-1 gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <label className="grid gap-1.5 font-medium">Nombre
        <input className="field" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="grid gap-1.5 font-medium">Ubicación (opcional)
        <input className="field" maxLength={300} value={location} onChange={(e) => setLocation(e.target.value)} />
      </label>
      <label className="grid gap-1.5 font-medium">Descripción (opcional)
        <textarea className="field field-sizing-content max-h-60 min-h-20 resize-none py-3" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <FormError error={save.error} />
      <button className="btn btn-primary" disabled={save.isPending || !name.trim()}>Guardar</button>
      <button type="button" className="btn btn-quiet" onClick={onDownload}>Descargar obra (ZIP)</button>
      <button type="button" className="btn btn-quiet" onClick={() => void sendToTrash(`/projects/${project.id}`, `${project.name} está en la papelera.`, () => {
        setDirection('back');
        return navigate('/', { viewTransition: true });
      })}>Enviar proyecto a la papelera</button>
      <p className="text-sm text-muted">Puedes restaurarlo con todo su contenido durante 30 días.</p>
    </form>
  );
}

function StageRow({ stage, projectId, projectName }: { stage: z.infer<typeof stageSummary>; projectId: string; projectName: string }) {
  const to = `/etapas/${stage.id}`;
  const travels = useViewTransitionState(to);
  const prefetch = () => {
    void queryClient.prefetchQuery(stageQuery(stage.id));
    void queryClient.prefetchInfiniteQuery(photosQuery(stage.id, 'BEFORE'));
  };
  return (
    <Go to={to} state={{ name: stage.name, projectName, projectId }} prefetch={prefetch}
      className="group flex items-center gap-4 p-3 transition-colors hover:bg-canvas active:bg-subtle/60">
      <div className="size-16 shrink-0 overflow-hidden rounded-xl"><Photo src={stage.coverUrl} alt="" className="card-photo" /></div>
      <div className="min-w-0 flex-1">
        <h2 className={`w-fit max-w-full truncate text-lg ${travels ? 'vt-stage-title' : ''}`}>{stage.name}</h2>
        <p className="tabular text-sm text-muted">{plural(stage.photosTotal, 'foto', 'fotos')} · {stage.status === 'DONE' ? <span className="font-semibold text-brand">✓ {STATUS_LABEL.DONE}</span> : STATUS_LABEL[stage.status]}</p>
      </div>
      <span aria-hidden="true" className="pr-1 text-xl text-muted transition-transform group-hover:translate-x-1">›</span>
    </Go>
  );
}

function NewStageForm({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => api(stageSummary, 'POST', `/projects/${projectId}/stages`, { name }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['data'] }); onDone(); },
  });
  return (
    <form className="grid gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate(); }}>
      <label className="grid gap-1.5 font-medium">Nombre
        <input className="field" required maxLength={120} data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <FormError error={create.error} />
      <button className="btn btn-primary" disabled={create.isPending}>Agregar etapa</button>
    </form>
  );
}
