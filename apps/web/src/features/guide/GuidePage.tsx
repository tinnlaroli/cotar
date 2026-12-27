import { projectSummary } from '@cotar/shared';
import { ArrowLeft, ArrowRight, Pencil } from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { KindIcon } from '../../components/icons.tsx';
import { Check, FormError, order, Progress } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { celebrate } from '../../lib/celebrate.ts';
import { markGuideSeen } from '../../lib/device.ts';
import { setDirection } from '../../lib/motion.ts';
import { meQuery, projectQuery, projectsQuery } from '../../lib/queries.ts';
import { refresh } from '../../lib/trash.ts';
import { PickButtons, type Picked } from '../add-photo/PickButtons.tsx';
import { isActive } from '../upload/queue.ts';
import { UploadSheet } from '../upload/UploadSheet.tsx';
import { uploads, useUploads } from '../upload/uploads.ts';

const PLACES = ['Casa', 'Departamento', 'Cocina', 'Baño', 'Cuarto', 'Local'];
const PARTS = ['Techo', 'Paredes', 'Piso', 'Pintura', 'Plomería', 'Electricidad'];
interface Created { projectId: string; stageId: string; place: string; part: string }

/** La única forma de crear una obra: una pregunta por pantalla. La primera vez se abre sola. */
export function GuidePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const step = params.get('paso') ?? '1';
  const [place, setPlace] = useState('');
  const [part, setPart] = useState('');
  const [created, setCreated] = useState<Created | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const user = useQuery(meQuery).data;
  // Quien ya tiene obras no necesita la bienvenida. La que se está creando aquí no cuenta.
  const again = (useQuery(projectsQuery).data?.items.length ?? 0) > (created ? 1 : 0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(markGuideSeen, []);
  // Cada pregunta se anuncia al lector de pantalla y el teclado empieza desde ella.
  useEffect(() => heading.current?.focus({ preventScroll: true }), [step]);
  // Al salir, el aviso de subida no repite lo que esta pantalla ya dijo.
  useEffect(() => () => uploads.clearDone(), []);

  const go = (to: string, replace = false) => {
    setDirection('forward');
    void navigate(to, { viewTransition: true, replace });
  };
  /** Nada se guarda hasta el último paso. Si después se regresa a cambiar una respuesta, se corrige la misma obra. */
  const prepare = useMutation({
    mutationFn: async (next: Picked | null) => {
      let ready = created;
      if (!ready) {
        const project = await api(projectSummary, 'POST', '/projects', { name: place, stages: [part] });
        // Se recuerda antes de pedir la etapa: si eso falla, reintentar no crea otra obra.
        ready = { projectId: project.id, stageId: '', place, part };
        setCreated(ready);
      }
      if (!ready.stageId) {
        const { stages } = await queryClient.fetchQuery({ ...projectQuery(ready.projectId), staleTime: 0 });
        ready = { ...ready, stageId: stages[0]!.id };
        setCreated(ready);
      }
      if (ready.place !== place) await api(null, 'PATCH', `/projects/${ready.projectId}`, { name: place });
      if (ready.part !== part) await api(null, 'PATCH', `/stages/${ready.stageId}`, { name: part });
      ready = { ...ready, place, part };
      setCreated(ready);
      await refresh();
      return { ready, next };
    },
    onSuccess: ({ ready, next }) => { if (next) setPicked(next); else go(`/proyectos/${ready.projectId}`, true); },
  });

  // Al recargar se pierden las respuestas: se empieza de nuevo en vez de mostrar un paso a medias.
  if ((step !== '1' && !place) || (step === '3' && !part) || (step === 'listo' && !created)) return <Navigate to="/empezar" replace />;

  if (step === 'listo') return <Finished created={created!} heading={heading} onOpen={() => go(`/etapas/${created!.stageId}`, true)} />;
  const number = Number(step);
  return (
    <div className="mx-auto max-w-md">
      <div className="flex min-h-11 items-center justify-between gap-3">
        {number > 1 ? <button type="button" className="btn-text -ml-2" onClick={() => { setDirection('back'); void navigate(-1); }}><ArrowLeft />Atrás</button> : <span />}
        {number < 3 && <button type="button" className="btn-text -mr-2" onClick={() => { setDirection(again ? 'back' : 'forward'); void navigate('/', { viewTransition: true }); }}>{again ? 'Cancelar' : 'Saltar guía'}</button>}
      </div>
      <p className="tabular mt-2 mb-2 text-muted">Paso {number} de 3</p>
      <Progress className="h-1.5 rounded-full" value={number / 3} />
      {number === 1 && (
        <Question key="1" heading={heading} title="¿Qué estás arreglando?" hint={again ? 'Elige una opción o escribe el nombre de tu obra.' : `Hola, ${user?.user.name.split(' ')[0] ?? ''}. Vamos a guardar tu primera foto en tres pasos.`}>
          <Choices options={PLACES} value={place} other="Otro lugar" placeholder="Casa de mi mamá" onChoose={(v) => { setPlace(v); go('/empezar?paso=2'); }} />
        </Question>
      )}
      {number === 2 && (
        <Question key="2" heading={heading} title="¿Qué parte va primero?" hint="Solo una. Las demás las agregas cuando quieras.">
          <Choices options={PARTS} value={part} other="Otra parte" placeholder="Patio" onChoose={(v) => { setPart(v); go('/empezar?paso=3'); }} />
        </Question>
      )}
      {number === 3 && (
        <Question key="3" heading={heading} title="Guarda una foto de cómo está hoy" hint={`Es el “antes” de ${place} · ${part}. Cuando termines la obra podrás compararla.`}>
          <FormError error={prepare.error} />
          <PickButtons single disabled={prepare.isPending} onPick={(p) => prepare.mutate(p)} />
          <button type="button" className="btn-text mx-auto mt-4 flex" disabled={prepare.isPending} onClick={() => prepare.mutate(null)}>
            {prepare.isPending ? 'Preparando tu obra…' : 'Agregar la foto después'}
          </button>
        </Question>
      )}
      {picked && created && user && (
        <UploadSheet files={picked.files} fromCamera={picked.fromCamera} stageId={created.stageId} stageName={created.part}
          defaultType="BEFORE" maxBytes={user.maxUploadBytes} onSubmitted={() => go('/empezar?paso=listo', true)} onClosed={() => setPicked(null)} />
      )}
    </div>
  );
}

type Heading = React.RefObject<HTMLHeadingElement | null>;

function Question({ title, hint, heading, children }: { title: string; hint: string; heading: Heading; children: ReactNode }) {
  return (
    <section>
      <h1 ref={heading} tabIndex={-1} className="mt-7 text-3xl leading-tight outline-none">{title}</h1>
      <p className="mt-2 mb-6 break-words text-muted">{hint}</p>
      {children}
    </section>
  );
}

function Choices({ options, value, other, placeholder, onChoose }: {
  options: string[]; value: string; other: string; placeholder: string; onChoose: (value: string) => void;
}) {
  const custom = !!value && !options.includes(value);
  const [writing, setWriting] = useState(custom);
  const [text, setText] = useState(custom ? value : '');
  const button = 'press rise grid min-h-21 min-w-0 place-content-center place-items-center gap-1 rounded-2xl border px-1 text-lg font-semibold';
  const look = (on: boolean) => (on ? 'border-brand bg-brand text-white' : 'border-subtle bg-surface hover:border-muted');
  // El campo ocupa el lugar de las opciones: con el teclado abierto, "Continuar" sigue a la vista.
  if (writing) {
    return (
      <form className="rise grid gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); if (text.trim()) onChoose(text.trim()); }}>
        <label className="grid gap-1.5 font-medium">Escribe el nombre
          <input className="field" required autoFocus maxLength={120} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={!text.trim()}>Continuar</button>
        <button type="button" className="btn-text mx-auto" onClick={() => setWriting(false)}>Ver las opciones</button>
      </form>
    );
  }
  return (
    <div className="draw grid grid-cols-2 gap-3">
      {options.map((o, i) => <button key={o} type="button" aria-pressed={o === value} className={`${button} ${look(o === value)}`} style={order(i)} onClick={() => onChoose(o)}><KindIcon name={o} className="size-7" />{o}</button>)}
      <button type="button" className={`${button} col-span-2 min-h-14! grid-flow-col gap-2! ${look(custom)}`} style={order(options.length)} onClick={() => setWriting(true)}><Pencil />{other}</button>
    </div>
  );
}

function Finished({ created, heading, onOpen }: { created: Created; heading: Heading; onOpen: () => void }) {
  const items = useUploads().filter((i) => i.stageId === created.stageId);
  const photo = items.at(-1);
  const saving = !!photo && isActive(photo);
  const saved = photo?.state === 'done';
  useEffect(() => { if (saved) celebrate(heading.current); }, [saved]);
  return (
    <div className="mx-auto max-w-md pt-4 text-center">
      {photo && <img src={photo.previewUrl} alt="Tu foto" className="rise mx-auto aspect-[4/3] w-full rounded-2xl bg-subtle object-cover" />}
      <h1 ref={heading} tabIndex={-1} className="mt-6 text-3xl leading-tight outline-none">
        <span role="status">{saved ? <><Check /> Tu foto ya está guardada</> : saving ? 'Guardando tu foto…' : 'Tu foto aún no se guarda'}</span>
      </h1>
      {saving && <Progress className="mt-4 h-1.5 rounded-full" value={photo.progress * 0.9} />}
      <p className="mt-2 break-words text-muted">
        {saved ? `Está en ${created.place} · ${created.part}. Para agregar más, toca “Agregar foto” en el inicio.`
          : saving ? 'Mantén Cotar abierta hasta que termine.' : 'Revisa el aviso de abajo para intentarlo otra vez.'}
      </p>
      <button type="button" className="btn btn-primary mt-6 w-full" onClick={onOpen}>Ver mi obra<ArrowRight /></button>
    </div>
  );
}
