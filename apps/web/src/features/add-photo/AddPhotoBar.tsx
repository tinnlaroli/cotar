import type { PhotoType } from '@cotar/shared';
import { ArrowLeft, Camera, House, Images, Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { KindIcon, Stat, StatusTag } from '../../components/icons.tsx';
import { BottomSheet, ErrorState, Photo } from '../../components/ui.tsx';
import { ApiError } from '../../lib/api.ts';
import { lastStage, suggestedType } from '../../lib/device.ts';
import { plural, STATUS_LABEL } from '../../lib/format.ts';
import { meQuery, projectQuery, projectsQuery, stageQuery } from '../../lib/queries.ts';
import { NewStageForm } from '../stages/NewStageForm.tsx';
import { UploadSheet } from '../upload/UploadSheet.tsx';
import { PickButtons, type Picked } from './PickButtons.tsx';

interface Target { id: string; name: string; type: PhotoType }

/** Agregar una foto desde el inicio o desde la obra, sin tener que entrar primero a la etapa. */
export function AddPhotoBar({ projectId }: { projectId?: string }) {
  const [open, setOpen] = useState(false);
  const [upload, setUpload] = useState<(Picked & { target: Target }) | null>(null);
  const maxBytes = useQuery(meQuery).data?.maxUploadBytes;
  return (
    <>
      <div className="vt-bar fixed inset-x-0 bottom-0 z-10 border-t border-subtle bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button type="button" className="btn btn-primary snap mx-auto flex w-full max-w-md" onClick={() => setOpen(true)}><Camera />Agregar foto</button>
      </div>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Agregar foto">
        <Destination projectId={projectId} onPick={(picked, target) => { setOpen(false); setUpload({ ...picked, target }); }} />
      </BottomSheet>
      {upload && maxBytes && (
        <UploadSheet files={upload.files} fromCamera={upload.fromCamera} stageId={upload.target.id} stageName={upload.target.name}
          defaultType={upload.target.type} maxBytes={maxBytes} onClosed={() => setUpload(null)} />
      )}
    </>
  );
}

function Destination({ projectId, onPick }: { projectId?: string; onPick: (picked: Picked, target: Target) => void }) {
  const [stageId, setStageId] = useState(lastStage);
  const query = useQuery({ ...stageQuery(stageId ?? ''), enabled: !!stageId });
  // La etapa recordada pudo borrarse, o ser de otra obra que la que se está viendo.
  const gone = query.error instanceof ApiError && query.error.status === 404;
  const stage = query.data && !gone && (!projectId || query.data.projectId === projectId) ? query.data : null;

  if (stageId && !query.data && !query.error) return <div role="status"><span className="sr-only">Cargando</span><div className="skeleton h-20 rounded-2xl" /></div>;
  if (stageId && query.error && !gone && !query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!stage) return <StagePicker projectId={projectId} onChoose={setStageId} />;
  return (
    <div className="rise grid gap-5">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-canvas p-4">
        <span className="badge-in grid size-12 shrink-0 place-items-center rounded-xl bg-brand text-white"><KindIcon name={stage.name} className="size-6" /></span>
        <p className="min-w-0 flex-1">
          <span className="block text-sm text-muted">Se guardará en</span>
          <span className="block truncate font-display text-lg font-bold">{stage.name}</span>
          <span className="block truncate text-muted">{stage.projectName}</span>
        </p>
        <button type="button" className="btn-text shrink-0" onClick={() => setStageId(null)}>Cambiar</button>
      </div>
      <PickButtons onPick={(picked) => onPick(picked, { id: stage.id, name: stage.name, type: suggestedType(stage.status) })} />
    </div>
  );
}

const row = 'press flex min-h-16 w-full items-center gap-3 rounded-2xl border border-subtle bg-surface p-2 text-left hover:border-muted';

function StagePicker({ projectId, onChoose }: { projectId?: string; onChoose: (stageId: string) => void }) {
  const [picked, setPicked] = useState<string | null>(projectId ?? null);
  const [adding, setAdding] = useState(false);
  const projects = useQuery(projectsQuery);
  const items = projects.data?.items ?? [];
  const current = picked ?? (items.length === 1 ? items[0]!.id : null);
  const project = useQuery({ ...projectQuery(current ?? ''), enabled: !!current });
  const failed = current ? project : projects;

  if (failed.error && !failed.data) return <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />;
  if (!failed.data) return <div role="status" className="grid gap-2"><span className="sr-only">Cargando</span><div className="skeleton h-16 rounded-2xl" /><div className="skeleton h-16 rounded-2xl" /></div>;
  if (!current) {
    return (
      <div className="step">
        <p className="mb-3 font-medium">¿De qué obra es la foto?</p>
        <ul className="grid gap-2">
          {items.map((p) => (
            <li key={p.id}><button type="button" className={row} onClick={() => setPicked(p.id)}>
              <span className="size-12 shrink-0 overflow-hidden rounded-xl"><Photo src={p.coverUrl} alt="" fallback={<KindIcon name={p.name} fallback={House} />} /></span>
              <span className="min-w-0 truncate font-semibold">{p.name}</span>
            </button></li>
          ))}
        </ul>
      </div>
    );
  }
  const stages = project.data!.stages;
  return (
    <div key={current} className="step">
      <p className="mb-3 font-medium">{stages.length ? `¿De qué parte de ${project.data!.name}?` : `Ponle nombre a una parte de ${project.data!.name}, por ejemplo Techo.`}</p>
      <ul className="grid gap-2">
        {stages.map((s) => (
          <li key={s.id}><button type="button" className={row} onClick={() => onChoose(s.id)}>
            <span className="size-12 shrink-0 overflow-hidden rounded-xl"><Photo src={s.coverUrl} alt="" fallback={<KindIcon name={s.name} />} /></span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{s.name}</span>
              <span className="flex gap-4 text-sm text-muted">
                <Stat icon={Images} value={s.photosTotal} label={plural(s.photosTotal, 'foto', 'fotos')} /><StatusTag status={s.status} label={STATUS_LABEL[s.status]} />
              </span>
            </span>
          </button></li>
        ))}
      </ul>
      {adding || !stages.length ? <div className="rise mt-4"><NewStageForm projectId={current} onDone={onChoose} /></div>
        : <button type="button" className="btn-text mt-2 -ml-2" onClick={() => setAdding(true)}><Plus />Agregar otra etapa</button>}
      {!projectId && items.length > 1 && <button type="button" className="btn-text mt-2 -ml-2 flex" onClick={() => { setPicked(null); setAdding(false); }}><ArrowLeft />Elegir otra obra</button>}
    </div>
  );
}
