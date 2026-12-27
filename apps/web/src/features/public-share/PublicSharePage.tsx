import { PHOTO_TYPES, type publicProject, type PublicPhoto } from '@cotar/shared';
import { Images, Link2Off } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useParams } from 'react-router';
import type { z } from 'zod';
import { Loader } from '../../components/Loader.tsx';
import { Logo } from '../../components/Logo.tsx';
import { StatusTag } from '../../components/icons.tsx';
import { EmptyState, ErrorState, order, Photo } from '../../components/ui.tsx';
import { ApiError } from '../../lib/api.ts';
import { formatDateTime, STATUS_LABEL, TYPE_LABEL } from '../../lib/format.ts';
import { morph } from '../../lib/motion.ts';
import { publicQuery } from '../../lib/queries.ts';
import { BeforeAfterSlider } from '../compare/BeforeAfterSlider.tsx';
import { PhotoViewer } from '../photos/PhotoViewer.tsx';

export default function PublicSharePage() {
  const { token = '' } = useParams();
  const { data, error, refetch } = useQuery(publicQuery(token));
  useEffect(() => { if (data) document.title = `${data.name} · Cotar`; }, [data]);
  if (!data && !error) return <Loader full label="Abriendo la obra" />;
  return (
    <>
      <header className="border-b border-subtle">
        <div className="mx-auto flex max-w-5xl items-center px-4 py-2 sm:px-6"><Logo className="h-9 w-auto" /></div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pt-6 pb-16 sm:px-6">
        {data ? <Project project={data} token={token} />
          : error instanceof ApiError && error.status === 404
            ? <EmptyState icon={Link2Off} title="Este enlace ya no está disponible" body="Pide uno nuevo a quien te lo compartió." />
            : <ErrorState error={error} onRetry={() => void refetch()} />}
      </main>
    </>
  );
}

type Project = z.infer<typeof publicProject>;

function Project({ project, token }: { project: Project; token: string }) {
  const stages = project.stages.filter((s) => s.photos.length);
  return (
    <>
      <h1 className="text-3xl break-words">{project.name}</h1>
      {project.description && <p className="mt-2 max-w-prose break-words whitespace-pre-line">{project.description}</p>}
      {!stages.length && <div className="mt-6"><EmptyState icon={Images} title="Todavía no hay fotos" body="Vuelve a abrir este enlace más adelante." /></div>}
      {stages.map((stage, i) => <Stage key={i} stage={stage} token={token} />)}
    </>
  );
}

function Stage({ stage, token }: { stage: Project['stages'][number]; token: string }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  const toView = (p: PublicPhoto) => {
    const url = `/api/public/share/${encodeURIComponent(token)}/photos/${p.ref}`;
    return { ...p, id: p.ref, thumbUrl: `${url}/thumb`, viewUrl: `${url}/view` };
  };
  // Mismo orden que en pantalla, para que deslizar siga a la vista.
  const photos = PHOTO_TYPES.flatMap((type) => stage.photos.filter((p) => p.type === type)).map(toView);
  const index = photos.findIndex((p) => p.id === activeId);
  const active = photos[index];
  const thumb = () => section.current?.querySelector<HTMLElement>(`[data-photo="${activeId}"]`);
  useLayoutEffect(() => { if (!open) thumb()?.focus({ preventScroll: true }); }, [open]);
  const show = (id: string) => { flushSync(() => setActiveId(id)); morph(() => setOpen(true)); };
  return (
    <section ref={section} className="mt-10">
      <h2 className="text-2xl break-words">{stage.name}</h2>
      <p className="text-muted"><StatusTag status={stage.status} label={STATUS_LABEL[stage.status]} /></p>
      {stage.pairs.length > 0 && (
        <ul className="mx-auto mt-5 grid max-w-3xl gap-8">
          {stage.pairs.map((pair) => {
            const [before, after] = [pair.beforeRef, pair.afterRef].map((ref) => photos.find((p) => p.id === ref));
            return before && after && <li key={pair.beforeRef + pair.afterRef}><BeforeAfterSlider before={before} after={after} title={pair.title} /></li>;
          })}
        </ul>
      )}
      {PHOTO_TYPES.map((type) => {
        const group = photos.filter((p) => p.type === type);
        return group.length > 0 && (
          <div key={type} className="mt-5">
            <h3 className="tabular mb-2 text-lg">{TYPE_LABEL[type]} {group.length}</h3>
            <ul className="photo-grid">
              {group.map((p, i) => (
                <li key={p.id} className="rise photo-cell aspect-square" style={order(i)}>
                  <button type="button" data-photo={p.id} onClick={() => show(p.id)} className="press group relative block size-full overflow-hidden rounded-lg"
                    style={{ viewTransitionName: activeId === p.id && !open ? 'photo' : undefined }}>
                    <Photo src={p.thumbUrl} alt={p.caption || `${TYPE_LABEL[p.type]}, ${formatDateTime(p.takenAt)}`} className="card-photo" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {open && active && (
        <PhotoViewer photos={photos} index={index} total={photos.length} onIndex={(i) => setActiveId(photos[i]!.id)}
          onClose={() => { thumb()?.scrollIntoView({ block: 'nearest' }); morph(() => setOpen(false)); }}
          details={<p>{TYPE_LABEL[active.type]} · {formatDateTime(active.takenAt)}</p>} />
      )}
    </section>
  );
}
