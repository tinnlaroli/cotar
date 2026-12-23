import type { TrashItem, TrashKind } from '@cotar/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Go } from '../../components/Go.tsx';
import { RowsSkeleton } from '../../components/skeletons.tsx';
import { EmptyState, ErrorState, order, Photo } from '../../components/ui.tsx';
import { messageOf } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { trashQuery } from '../../lib/queries.ts';
import { showToast } from '../../lib/toast.ts';
import { restore } from '../../lib/trash.ts';

const KIND: Record<TrashKind, { path: string; label: string }> = {
  project: { path: 'projects', label: 'Proyecto' }, stage: { path: 'stages', label: 'Etapa' },
  photo: { path: 'photos', label: 'Foto' }, purchase: { path: 'purchases', label: 'Compra' },
};

export function TrashPage() {
  const { data, error, refetch } = useQuery(trashQuery);
  return (
    <>
      <Go to="/" back className="btn-text -ml-2">← Tus proyectos</Go>
      <h1 className="mt-1 text-3xl">Papelera</h1>
      <p className="mt-1 mb-6 text-muted">Todo lo que borras se puede restaurar durante 30 días.</p>
      {error && !data ? <ErrorState error={error} onRetry={() => void refetch()} />
        : !data ? <RowsSkeleton label="Cargando la papelera" />
          : !data.items.length ? <EmptyState title="La papelera está vacía" body="Aquí aparecerán las fotos, etapas, compras y proyectos que borres." />
            : (
              <ul className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface">
                {data.items.map((item, i) => <li key={item.id} className="rise" style={order(i)}><Row item={item} /></li>)}
              </ul>
            )}
    </>
  );
}

function Row({ item }: { item: TrashItem }) {
  const { path, label } = KIND[item.kind];
  const name = item.name || label;
  const back = useMutation({
    mutationFn: () => restore(`/${path}/${item.id}`),
    onSuccess: () => showToast(`Restaurado: ${name}.`),
    onError: (err) => showToast(messageOf(err)),
  });
  return (
    <div className="flex items-center gap-3 p-3">
      <div className="size-14 shrink-0 overflow-hidden rounded-xl"><Photo src={item.thumbUrl} alt="" /></div>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base">{name}</h2>
        <p className="truncate text-sm text-muted">{[item.name && label, item.context].filter(Boolean).join(' · ')}</p>
        <p className={`tabular mt-0.5 w-fit text-sm ${item.daysLeft <= 3 ? 'rounded-md bg-selected px-1.5 font-semibold' : 'text-muted'}`}>
          {item.daysLeft ? `Se borra en ${plural(item.daysLeft, 'día', 'días')}` : 'Se borra hoy'}
        </p>
      </div>
      <button type="button" className="btn btn-quiet shrink-0 px-3!" disabled={back.isPending} aria-label={`Restaurar ${name}`} onClick={() => back.mutate()}>Restaurar</button>
    </div>
  );
}
