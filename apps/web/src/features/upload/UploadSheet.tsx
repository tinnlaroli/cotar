import { PHOTO_TYPES, type PhotoType, type TakenAtSource } from '@cotar/shared';
import { CalendarDays, CloudUpload, Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader } from '../../components/Loader.tsx';
import { TYPE_ICON } from '../../components/icons.tsx';
import { BottomSheet, order, Progress } from '../../components/ui.tsx';
import { rememberStage } from '../../lib/device.ts';
import { formatDateTime, plural, SOURCE_LABEL, toInputValue, TYPE_LABEL } from '../../lib/format.ts';
import { preparePhoto, type PreparedPhoto } from './prepare.ts';
import { isPlausible } from './taken-at.ts';
import { uploads } from './uploads.ts';

interface Draft extends PreparedPhoto { id: number; date: string; source: TakenAtSource; caption: string }
const TYPE_HINT: Record<PhotoType, string> = {
  BEFORE: 'Como estaba, antes de empezar.', PROGRESS: 'Mientras se hace el trabajo.', AFTER: 'Como quedó al terminar.',
};
const doubtful = (d: Draft) => d.source === 'FILE' || d.source === 'UPLOAD';

export function UploadSheet({ files, fromCamera = false, stageId, stageName, defaultType, maxBytes, onSubmitted, onClosed }: {
  files: File[]; fromCamera?: boolean; stageId: string; stageName: string; defaultType: PhotoType; maxBytes: number;
  onSubmitted?: () => void; onClosed: () => void;
}) {
  const [type, setType] = useState(defaultType);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [rejected, setRejected] = useState<{ name: string; reason: string }[]>([]);
  const [repeated, setRepeated] = useState(0);
  const [progress, setProgress] = useState(0);
  /** Fecha y descripción quedan plegadas: casi nunca hay que tocarlas. */
  const [details, setDetails] = useState(false);
  /** Se decide al leer la foto, para que el campo no desaparezca al corregir la fecha. */
  const [review, setReview] = useState(false);
  const [allDate, setAllDate] = useState('');
  const [open, setOpen] = useState(true);
  const handedOff = useRef(false);
  // Recién tomada con la cámara, la fecha del archivo es la buena.
  const needsReview = (d: Draft) => doubtful(d) && !fromCamera;

  useEffect(() => {
    let cancelled = false;
    const ready: Draft[] = [];
    const bad: { name: string; reason: string }[] = [];
    const seen = new Set<string>();
    let twins = 0;
    void (async () => {
      // De una en una: varias fotos de 10 MB a la vez agotan la memoria de un teléfono.
      for (const [id, file] of files.entries()) {
        if (cancelled) break;
        try {
          const p = await preparePhoto(file, maxBytes);
          if (seen.has(p.sha256)) { twins++; URL.revokeObjectURL(p.previewUrl); }
          else {
            seen.add(p.sha256);
            ready.push({ ...p, id, date: toInputValue(p.takenAt), source: p.takenAtSource, caption: '' });
          }
        } catch (err) {
          bad.push({ name: file.name, reason: err instanceof Error ? err.message : 'No pudimos leerla.' });
        }
        if (!cancelled) setProgress(id + 1);
      }
      if (cancelled) { for (const d of ready) URL.revokeObjectURL(d.previewUrl); return; }
      ready.sort((a, b) => Number(doubtful(b)) - Number(doubtful(a)) || a.id - b.id);
      setDrafts(ready); setRejected(bad); setRepeated(twins); setReview(ready.some(needsReview));
    })();
    return () => {
      cancelled = true;
      if (!handedOff.current) for (const d of ready) URL.revokeObjectURL(d.previewUrl);
    };
  }, [files, maxBytes]);

  const update = (id: number, change: Partial<Draft>) =>
    setDrafts((all) => all.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const setDate = (d: Draft, date: string): Draft => ({ ...d, date, source: 'MANUAL' });
  const valid = (d: Draft) => isPlausible(new Date(d.date));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!drafts.every(valid)) return;
    handedOff.current = true;
    uploads.add(drafts.map((d) => ({
      stageId, stageName, type, file: d.file, mime: d.mime, sha256: d.sha256, isOriginal: d.isOriginal,
      caption: d.caption.trim(), previewUrl: d.previewUrl, takenAtSource: d.source,
      // Sin edición se conserva la hora exacta, con segundos.
      takenAt: (d.source === 'MANUAL' ? new Date(d.date) : d.takenAt).toISOString(),
    })));
    rememberStage(stageId);
    setOpen(false);
    onSubmitted?.();
  };

  const reading = progress < files.length;
  const one = drafts.length === 1 ? drafts[0]! : null;
  const unsure = drafts.filter(needsReview).length;
  const dateField = (d: Draft) => (
    <>
      <input type="datetime-local" className="field tabular" aria-label={`Fecha de ${d.name}`} required min="1990-01-01T00:00" value={d.date}
        aria-invalid={!valid(d)} onChange={(e) => update(d.id, setDate(d, e.target.value))} />
      {!valid(d) && <p role="alert" className="text-sm font-medium">La fecha debe estar entre 1990 y hoy.</p>}
    </>
  );
  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} onClosed={onClosed} title={reading || drafts.length < 2 ? `Agregar foto a ${stageName}` : `Agregar ${drafts.length} fotos a ${stageName}`}>
      {reading ? (
        <>
          <Loader local label={files.length === 1 ? 'Abriendo tu foto' : `Leyendo foto ${progress + 1} de ${files.length}`} />
          <Progress className="h-1.5 rounded-full" value={progress / files.length} />
        </>
      ) : (
        <form onSubmit={submit} className="rise grid grid-cols-1 gap-5">
          {repeated > 0 && <p className="text-muted">Quitamos {plural(repeated, 'foto repetida', 'fotos repetidas')} de tu selección.</p>}
          {rejected.length > 0 && (
            <ul role="alert" className="rounded-xl bg-before p-3 text-sm font-medium">
              {rejected.map((r, i) => <li key={i} className="break-words">{r.name}: {r.reason}</li>)}
            </ul>
          )}
          {drafts.length > 0 && (
            <>
              {!details && (one
                ? <img src={one.previewUrl} alt={one.name} className="max-h-[28dvh] w-full rounded-2xl bg-subtle object-contain" />
                : (
                  <ul className="grid max-h-[34dvh] grid-cols-4 gap-1.5 overflow-y-auto">
                    {drafts.map((d) => <li key={d.id} className="aspect-square"><img src={d.previewUrl} alt={d.name} className="size-full rounded-lg bg-subtle object-cover text-[0.625rem]" /></li>)}
                  </ul>
                ))}
              <fieldset className="grid grid-cols-3 gap-2">
                <legend className="mb-2 font-medium">{one ? '¿De cuándo es la foto?' : '¿De cuándo son las fotos?'}</legend>
                {PHOTO_TYPES.map((t) => {
                  const TypeIcon = TYPE_ICON[t];
                  return <label key={t} className="press grid min-h-16 cursor-pointer place-content-center place-items-center gap-0.5 rounded-xl border border-subtle font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
                    <input type="radio" name="type" className="sr-only" checked={t === type} onChange={() => setType(t)} /><TypeIcon key={t === type ? 'on' : 'off'} className={t === type ? 'spin-pop' : ''} />{TYPE_LABEL[t]}
                  </label>;
                })}
                <p key={type} className="swap col-span-3 text-sm text-muted">{TYPE_HINT[type]}</p>
              </fieldset>
              {!details && !one && unsure > 0 && (
                <p className="rounded-xl bg-canvas p-3">No sabemos con seguridad cuándo se {unsure === 1 ? 'tomó 1 foto' : `tomaron ${unsure} fotos`}. Puedes corregirlo ahora o después.</p>
              )}
              {!details && one && (review ? (
                <div className="grid gap-2 rounded-xl bg-canvas p-3">
                  <p><span className="font-medium">¿Es correcta la fecha?</span> <span className="text-muted">La foto no dice con seguridad cuándo se tomó.</span></p>
                  {dateField(one)}
                </div>
              ) : <p className="tabular flex items-center gap-1.5 text-muted"><CalendarDays /><span className="sr-only">Tomada el </span>{formatDateTime(one.takenAt)}</p>)}
              {details && drafts.length > 1 && (
                <div className="flex items-end gap-2">
                  <label className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 text-sm font-medium">Una fecha para todas
                    <input type="datetime-local" className="field" min="1990-01-01T00:00" value={allDate} onChange={(e) => setAllDate(e.target.value)} />
                  </label>
                  <button type="button" className="btn btn-quiet" disabled={!isPlausible(new Date(allDate))}
                    onClick={() => setDrafts((all) => all.map((d) => setDate(d, allDate)))}>Aplicar</button>
                </div>
              )}
              {details && (
                <ul className="grid grid-cols-1 gap-4">
                  {drafts.map((d, i) => (
                    <li key={d.id} className="rise flex gap-3" style={order(i)}>
                      <img src={d.previewUrl} alt={d.name} className="size-20 shrink-0 rounded-xl bg-subtle object-cover text-[0.625rem]" />
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-2">
                        <span className={`text-sm ${needsReview(d) ? 'w-fit rounded-md bg-selected px-1.5 font-semibold' : 'text-muted'}`}>{fromCamera && doubtful(d) ? 'Recién tomada' : SOURCE_LABEL[d.source]}</span>
                        {dateField(d)}
                        <input className="field" maxLength={500} placeholder="Descripción (opcional)" aria-label={`Descripción de ${d.name}`}
                          value={d.caption} onChange={(e) => update(d.id, { caption: e.target.value })} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {drafts.some((d) => !d.isOriginal) && <p className="text-sm text-muted">{one ? 'Pesa demasiado: se guardará en tamaño reducido.' : `${plural(drafts.filter((d) => !d.isOriginal).length, 'foto pesa demasiado y se guardará', 'fotos pesan demasiado y se guardarán')} en tamaño reducido.`}</p>}
              {!details && <button type="button" className="btn-text -my-2 -ml-2 w-fit" onClick={() => setDetails(true)}><Pencil />{one ? 'Cambiar fecha o descripción' : 'Cambiar fechas o descripciones'}</button>}
              <button className="btn btn-primary sticky bottom-0" disabled={!drafts.every(valid)}><CloudUpload />{one ? 'Guardar foto' : `Guardar ${drafts.length} fotos`}</button>
            </>
          )}
        </form>
      )}
    </BottomSheet>
  );
}
