import { projectDetail, stageSummary } from '@cotar/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { Loader } from '../../components/Loader.tsx';
import { BottomSheet, EmptyState, ErrorState, FormError, Photo } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { plural, STATUS_LABEL } from '../../lib/format.ts';

export function ProjectPage() {
  const { id = '' } = useParams();
  const [adding, setAdding] = useState(false);
  const { data: project, isPending, error, refetch } = useQuery({
    queryKey: ['data', 'project', id], queryFn: () => api(projectDetail, 'GET', `/projects/${encodeURIComponent(id)}`),
  });
  if (isPending) return <Loader label="Abriendo la obra" />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const done = project.stages.filter((s) => s.status === 'DONE').length;
  return (
    <>
      <Link to="/" className="btn-text -ml-2">← Tus proyectos</Link>
      <div className="mt-1 mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">{project.name}</h1>
          <p className="tabular mt-1 text-muted">
            {project.location && `${project.location} · `}{done} de {plural(project.stages.length, 'etapa terminada', 'etapas terminadas')}
          </p>
        </div>
        {project.stages.length > 0 && <button type="button" className="btn btn-quiet" onClick={() => setAdding(true)}>Agregar etapa</button>}
      </div>
      {project.stages.length === 0 ? (
        <EmptyState title="Divide la obra en etapas" body="Por ejemplo: Techo, Entrada o Pintura. Cada una guarda sus propias fotos.">
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>Agregar etapa</button>
        </EmptyState>
      ) : (
        <ol className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface">
          {project.stages.map((stage) => (
            <li key={stage.id}>
              <Link to={`/etapas/${stage.id}`} className="flex items-center gap-4 p-3 hover:bg-canvas">
                <div className="size-16 shrink-0 overflow-hidden rounded-xl"><Photo src={stage.coverUrl} alt="" /></div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg">{stage.name}</h2>
                  <p className="tabular text-sm text-muted">{plural(stage.photosTotal, 'foto', 'fotos')} · {STATUS_LABEL[stage.status]}</p>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <BottomSheet open={adding} onClose={() => setAdding(false)} title="Agregar etapa">
        <NewStageForm projectId={id} onDone={() => setAdding(false)} />
      </BottomSheet>
    </>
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
