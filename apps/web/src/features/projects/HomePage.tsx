import type { ProjectSummary } from '@cotar/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useViewTransitionState } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { Go } from '../../components/Go.tsx';
import { ProjectsSkeleton } from '../../components/skeletons.tsx';
import { EmptyState, ErrorState, order, Photo, Progress } from '../../components/ui.tsx';
import { plural } from '../../lib/format.ts';
import { projectQuery, projectsQuery } from '../../lib/queries.ts';
import { NewProjectSheet } from './NewProjectSheet.tsx';

export function HomePage() {
  const [creating, setCreating] = useState(false);
  const { data, isPending, error, refetch } = useQuery(projectsQuery);
  return (
    <>
      <div className="mb-6 flex min-h-12 flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Tus proyectos</h1>
        {!!data?.items.length && (
          <button type="button" className="btn btn-primary rise" onClick={() => setCreating(true)}>Nuevo proyecto</button>
        )}
      </div>
      {isPending ? <ProjectsSkeleton /> : !data ? <ErrorState error={error} onRetry={() => void refetch()} />
        : data.items.length === 0 ? (
          <EmptyState title="Empieza con tu primera obra" body="Crea un proyecto y agrega las fotos de cómo está hoy.">
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>Crear proyecto</button>
          </EmptyState>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((p, i) => <li key={p.id} className="rise" style={order(i)}><ProjectCard summary={p} /></li>)}
          </ul>
        )}
      {!isPending && <p className="mt-10 text-center"><Go to="/papelera" className="btn-text">Papelera</Go></p>}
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
        <Photo src={p.coverUrl} alt="" className="card-photo" />
      </div>
      <div className="p-4">
        <h2 className={`w-fit max-w-full truncate text-lg ${travels ? 'vt-project-title' : ''}`}>{p.name}</h2>
        {p.location && <p className="truncate text-sm text-muted">{p.location}</p>}
        <p className="tabular mt-2 text-sm">
          {p.stagesDone} de {plural(p.stagesTotal, 'etapa', 'etapas')} · {plural(p.photosTotal, 'foto', 'fotos')}
        </p>
        <Progress className="mt-2 h-1.5 rounded-full" value={p.stagesTotal ? p.stagesDone / p.stagesTotal : 0} />
      </div>
    </Go>
  );
}
