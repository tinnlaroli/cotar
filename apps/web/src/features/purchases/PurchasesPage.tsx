import type { Purchase } from '@cotar/shared';
import { ArrowLeft, Layers, Package, Plus, Search, ShoppingCart } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { Go } from '../../components/Go.tsx';
import { CountUp } from '../../components/CountUp.tsx';
import { KindIcon } from '../../components/icons.tsx';
import { RowsSkeleton } from '../../components/skeletons.tsx';
import { EmptyState, ErrorState, order, Photo } from '../../components/ui.tsx';
import { formatDay, formatMoney, formatQuantity, plural } from '../../lib/format.ts';
import { projectQuery, projectsQuery, purchasesQuery } from '../../lib/queries.ts';
import { groupByStage, matches, sumCents } from './group.ts';
import { PurchaseSheet } from './PurchaseSheet.tsx';

const SEARCH_FROM = 6; // Con pocas compras, un buscador solo estorba.

export function PurchasesPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Purchase | 'new' | null>(null);
  const project = useQuery(projectQuery(id));
  const purchases = useQuery(purchasesQuery(id));
  const failed = [project, purchases].find((q) => q.error && !q.data);
  if (failed) return <ErrorState error={failed.error} onRetry={() => { void project.refetch(); void purchases.refetch(); }} />;

  const stages = project.data?.stages ?? [];
  const all = purchases.data?.items ?? [];
  const stage = stages.find((s) => s.id === params.get('etapa'));
  const inStage = stage ? all.filter((p) => p.stageId === stage.id) : all;
  const shown = search.trim() ? inStage.filter((p) => matches(p, search.trim())) : inStage;
  const unpriced = shown.filter((p) => p.totalCents === null).length;
  const name = project.data?.name ?? queryClient.getQueryData(projectsQuery.queryKey)?.items.find((p) => p.id === id)?.name;
  const ready = !!project.data && !!purchases.data;
  const filter = (stageId?: string) => setParams(stageId ? { etapa: stageId } : {}, { replace: true, preventScrollReset: true });
  const chip = (active: boolean) =>
    `press min-h-11 shrink-0 rounded-full border px-4 font-semibold ${active ? 'border-ink bg-ink text-white' : 'border-subtle bg-surface'}`;

  return (
    <>
      {stage
        ? <Go to={`/etapas/${stage.id}`} back state={{ name: stage.name, projectName: name, projectId: id }} className="btn-text -ml-2"><ArrowLeft /><span className="vt-stage-title">{stage.name}</span></Go>
        : <Go to={`/proyectos/${id}`} back className="btn-text -ml-2"><ArrowLeft /><span className="vt-project-title">{name ?? 'Obra'}</span></Go>}
      <h1 className="mt-1 text-3xl">Compras</h1>
      {!ready ? <div className="mt-5"><RowsSkeleton label="Cargando compras" /></div> : (
        <>
          <p className="tabular mt-3 font-display text-3xl font-bold break-words min-[390px]:text-4xl"><CountUp value={sumCents(shown)} format={formatMoney} /></p>
          <p className="tabular mt-1 mb-5 text-muted">
            {plural(shown.length, 'compra', 'compras')}{unpriced > 0 && ` · ${unpriced} sin precio, no ${unpriced === 1 ? 'está' : 'están'} en el total`}
          </p>
          {stages.length > 1 && (
            <div role="group" aria-label="Filtrar por etapa" className="scroll-row -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
              <button type="button" aria-pressed={!stage} className={chip(!stage)} onClick={() => filter()}>Todas</button>
              {stages.map((s) => <button key={s.id} type="button" aria-pressed={s === stage} className={chip(s === stage)} onClick={() => filter(s.id)}>{s.name}</button>)}
            </div>
          )}
          {all.length >= SEARCH_FROM && (
            <div className="relative mb-5"><Search className="absolute top-3.5 left-4 text-muted" /><input type="search" className="field pl-12" aria-label="Buscar compras" placeholder="Buscar material, marca o tienda" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          )}
          {!stages.length ? <EmptyState icon={Layers} title="Primero agrega una etapa" body="Cada compra se guarda en la etapa donde se usó." />
            : !shown.length ? (search.trim()
              ? <EmptyState icon={Search} title="No encontramos esa compra" body="Prueba con otra palabra o revisa la etapa elegida." />
              : <EmptyState icon={ShoppingCart} title="Aún no hay compras" body="Guarda el material, la marca y dónde lo compraste. Te servirá cuando necesites más." />)
              : (
                <div key={stage?.id} className="grid grid-cols-1 gap-6">
                  {groupByStage(shown, stages).map((g) => (
                    <section key={g.stage.id}>
                      {!stage && (
                        <div className="mb-2 flex items-baseline justify-between gap-3">
                          <h2 className="flex min-w-0 items-center gap-2 text-lg"><KindIcon name={g.stage.name} /><span className="truncate">{g.stage.name}</span></h2>
                          <p className="tabular shrink-0 font-semibold text-muted">{formatMoney(g.totalCents)}</p>
                        </div>
                      )}
                      <ul className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface">
                        {g.items.map((p, i) => <li key={p.id} className="rise" style={order(i)}><Row purchase={p} onOpen={() => setEditing(p)} /></li>)}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
        </>
      )}
      <div className="vt-bar fixed inset-x-0 bottom-0 z-10 border-t border-subtle bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button type="button" className="btn btn-primary mx-auto flex w-full max-w-md" disabled={!ready || !stages.length} onClick={() => setEditing('new')}><Plus />Agregar compra</button>
      </div>
      {editing && (
        <PurchaseSheet key={editing === 'new' ? 'new' : editing.id} purchase={editing === 'new' ? null : editing}
          stages={stages} defaultStageId={stage?.id} onClosed={() => setEditing(null)} />
      )}
    </>
  );
}

function Row({ purchase: p, onOpen }: { purchase: Purchase; onOpen: () => void }) {
  const amount = p.quantity !== null && `${formatQuantity(p.quantity)} ${p.unit ?? ''}`.trim();
  return (
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-canvas active:bg-subtle/60">
      <span className="size-14 shrink-0 overflow-hidden rounded-xl"><Photo src={p.thumbUrl} alt="" className="card-photo" fallback={<Package className="size-6" />} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="max-w-full font-display text-base font-bold break-words">{p.name}</span>
          <span className={`tabular ml-auto shrink-0 ${p.totalCents === null ? 'text-sm text-muted' : 'font-semibold'}`}>{p.totalCents === null ? 'Sin precio' : formatMoney(p.totalCents)}</span>
        </span>
        {(p.details || amount) && <span className="block truncate text-sm">{[amount, p.details].filter(Boolean).join(' · ')}</span>}
        <span className="tabular block truncate text-sm text-muted">{[p.store, formatDay(p.purchasedOn)].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  );
}
