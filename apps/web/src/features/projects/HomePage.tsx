import { projectsResponse, type ProjectSummary } from '@cotar/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Loader } from '../../components/Loader.tsx';
import { EmptyState, ErrorState, Photo } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { NewProjectSheet } from './NewProjectSheet.tsx';

export function HomePage() {
  const [creating, setCreating] = useState(false);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['data', 'projects'], queryFn: () => api(projectsResponse, 'GET', '/projects'),
  });
  if (isPending) return <Loader label="Cargando tus proyectos" />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Tus proyectos</h1>
        {data.items.length > 0 && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>Nuevo proyecto</button>
        )}
      </div>
      {data.items.length === 0 ? (
        <EmptyState title="Empieza con tu primera obra" body="Crea un proyecto y agrega las fotos de cómo está hoy.">
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>Crear proyecto</button>
        </EmptyState>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((p) => <li key={p.id}><ProjectCard summary={p} /></li>)}
        </ul>
      )}
      <NewProjectSheet open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function ProjectCard({ summary: p }: { summary: ProjectSummary }) {
  const progress = p.stagesTotal ? p.stagesDone / p.stagesTotal : 0;
  return (
    <Link to={`/proyectos/${p.id}`} className="block overflow-hidden rounded-2xl border border-subtle bg-surface hover:border-muted">
      <div className="aspect-[4/3]"><Photo src={p.coverUrl} alt="" /></div>
      <div className="p-4">
        <h2 className="truncate text-lg">{p.name}</h2>
        {p.location && <p className="truncate text-sm text-muted">{p.location}</p>}
        <p className="tabular mt-2 text-sm">
          {p.stagesDone} de {plural(p.stagesTotal, 'etapa', 'etapas')} · {plural(p.photosTotal, 'foto', 'fotos')}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
          <div className="h-full bg-brand" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    </Link>
  );
}
