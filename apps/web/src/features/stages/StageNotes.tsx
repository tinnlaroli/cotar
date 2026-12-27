import type { StageDetail } from '@cotar/shared';
import { NotebookPen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { queryClient } from '../../app/query.ts';
import { Check } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { stageQuery } from '../../lib/queries.ts';

/** Se guarda al salir del campo, al cambiar de app o al dejar la pantalla. */
export function StageNotes({ stage }: { stage: StageDetail }) {
  const [text, setText] = useState(stage.notes ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const latest = useRef(text);
  const saved = useRef(text.trim());

  const save = async () => {
    const notes = latest.current.trim();
    if (notes === saved.current) return;
    const previous = saved.current;
    saved.current = notes;
    setState('saving');
    try {
      await api(null, 'PATCH', `/stages/${stage.id}`, { notes });
      queryClient.setQueryData(stageQuery(stage.id).queryKey, (s) => s && { ...s, notes: notes || null });
      setState('saved');
    } catch {
      saved.current = previous;
      setState('error');
    }
  };
  useEffect(() => {
    const hidden = () => { if (document.hidden) void save(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); void save(); };
  }, [stage.id]);

  return (
    <div className="mb-6">
      <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3">
        <label htmlFor="notes" className="flex items-center gap-1.5 font-medium"><NotebookPen />Notas</label>
        <span role="status" className="text-sm text-muted">
          {state === 'saving' && 'Guardando…'}
          {state === 'saved' && <span className="swap inline-block"><Check /> Guardado</span>}
          {state === 'error' && <button type="button" className="btn-text min-h-0!" onClick={() => void save()}>No se guardó · Reintentar</button>}
        </span>
      </div>
      <textarea id="notes" className="field field-sizing-content max-h-80 min-h-12 resize-none py-3" rows={1} maxLength={10_000}
        placeholder="Medidas, pendientes, quién hizo el trabajo…" value={text}
        onChange={(e) => { setText(e.target.value); latest.current = e.target.value; if (state === 'saved') setState('idle'); }}
        onBlur={() => void save()} />
    </div>
  );
}
