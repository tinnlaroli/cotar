import type { ProjectSummary } from '@cotar/shared';
import { Footprints, HardHat, House, Images, ListChecks, MapPin, Plus, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useViewTransitionState } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { Go } from '../../components/Go.tsx';
import { KindIcon, Stat } from '../../components/icons.tsx';
import { ProjectsSkeleton } from '../../components/skeletons.tsx';
import { EmptyState, ErrorState, order, Photo, Progress } from '../../components/ui.tsx';
import { guideSeen } from '../../lib/device.ts';
import { plural } from '../../lib/format.ts';
import { projectQuery, projectsQuery } from '../../lib/queries.ts';
import { AddPhotoBar } from '../add-photo/AddPhotoBar.tsx';
import { NewProjectSheet } from './NewProjectSheet.tsx';

export function HomePage() {
  const [creating, setCreating] = useState(false);
  const { data, isPending, error, refetch } = useQuery(projectsQuery);
  const empty = data?.items.length === 0;
  if (empty && !guideSeen()) return <Navigate to="/empezar" replace />;
  return (
    <>
      <div className="mb-6 flex min-h-12 flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Tus obras</h1>
        {!!data?.items.length && (
          <button type="button" className="btn btn-quiet rise" aria-label="Nueva obra" onClick={() => setCreating(true)}><Plus />Obra</button>
        )}
      </div>
      {isPending ? <ProjectsSkeleton /> : !data ? <ErrorState error={error} onRetry={() => void refetch()} />
        : empty ? (
          <EmptyState icon={HardHat} title="Empieza con tu primera obra" body="Te guiamos en tres pasos hasta guardar tu primera foto.">
            <Go to="/empezar" className="btn btn-primary"><Footprints />Empezar paso a paso</Go>
            <button type="button" className="btn-text mx-auto mt-3 flex" onClick={() => setCreating(true)}>Crearla por mi cuenta</button>
          </EmptyState>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((p, i) => <li key={p.id} className="rise" style={order(i)}><ProjectCard summary={p} /></li>)}
          </ul>
        )}
      {!isPending && <p className="mt-10 text-center"><Go to="/papelera" className="btn-text"><Trash2 />Papelera</Go></p>}
      {!!data?.items.length && <AddPhotoBar />}
      <NewProjectSheet open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function ProjectCard({ summary: p }: { summary: ProjectSummary }) {
  const to = `/proyectos/${p.id}`;
  // Solo la tarjeta tocada viaja hacia el encabezado de la obra, y de regreso.
  const travels = useViewTransitionState(to);
  return (
    <Go to={to} prefetch={() => void queryClient.prefetchQuery(projectQuery(p.id))}
      className="card group block overflow-hidden rounded-2xl border border-subtle bg-surface">
      <div className={`aspect-[4/3] overflow-hidden ${travels ? 'vt-cover' : ''}`}>
        <Photo src={p.coverUrl} alt="" className="card-photo" fallback={<KindIcon name={p.name} fallback={House} className="size-14" />} />
      </div>
      <div className="p-4">
        <h2 className={`w-fit max-w-full truncate text-lg ${travels ? 'vt-project-title' : ''}`}>{p.name}</h2>
        {p.location && <p className="flex items-center gap-1 text-sm text-muted"><MapPin className="size-4" /><span className="truncate">{p.location}</span></p>}
        <p className="mt-2 flex gap-4 text-sm font-medium">
          <Stat icon={ListChecks} value={`${p.stagesDone}/${p.stagesTotal}`} label={`${p.stagesDone} de ${plural(p.stagesTotal, 'etapa terminada', 'etapas terminadas')}`} />
          <Stat icon={Images} value={p.photosTotal} label={plural(p.photosTotal, 'foto', 'fotos')} />
        </p>
        <Progress className="mt-2 h-1.5 rounded-full" value={p.stagesTotal ? p.stagesDone / p.stagesTotal : 0} />
      </div>
    </Go>
  );
}
