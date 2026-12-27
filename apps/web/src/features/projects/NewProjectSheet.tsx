import { projectSummary, SUGGESTED_STAGES } from '@cotar/shared';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { queryClient } from '../../app/query.ts';
import { BottomSheet, FormError } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { setDirection } from '../../lib/motion.ts';

export function NewProjectSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <BottomSheet open={open} onClose={onClose} title="Nueva obra"><NewProjectForm /></BottomSheet>;
}

function NewProjectForm() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [options, setOptions] = useState<string[]>([...SUGGESTED_STAGES]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [custom, setCustom] = useState('');

  const addCustom = () => {
    const value = custom.trim();
    if (!value) return;
    if (!options.includes(value)) setOptions([...options, value]);
    setSelected(new Set(selected).add(value));
    setCustom('');
  };
  const create = useMutation({
    mutationFn: () => {
      const extra = custom.trim();
      const stages = options.filter((o) => selected.has(o));
      if (extra && !stages.includes(extra)) stages.push(extra);
      return api(projectSummary, 'POST', '/projects', { name, location, stages });
    },
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: ['data'] });
      setDirection('forward');
      await navigate(`/proyectos/${project.id}`, { viewTransition: true });
    },
  });
  const toggle = (stage: string) => {
    const next = new Set(selected);
    if (!next.delete(stage)) next.add(stage);
    setSelected(next);
  };
  return (
    <form className="grid grid-cols-1 gap-5" onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate(); }}>
      <label className="grid gap-1.5 font-medium">Nombre
        <input className="field" required maxLength={120} data-autofocus placeholder="Casa Centro" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="grid gap-1.5 font-medium">Ubicación (opcional)
        <input className="field" maxLength={300} value={location} onChange={(e) => setLocation(e.target.value)} />
      </label>
      <fieldset>
        <legend className="font-medium">Etapas</legend>
        <p className="mb-2 text-sm text-muted">Las partes de la obra. Cada una guarda sus propias fotos.</p>
        <div className="flex flex-wrap gap-2">
          {options.map((stage) => (
            <label key={stage} className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-subtle px-3 font-medium has-checked:border-brand has-checked:bg-brand has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
              <input type="checkbox" className="accent-selected" checked={selected.has(stage)} onChange={() => toggle(stage)} />{stage}
            </label>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input className="field" aria-label="Otra etapa" placeholder="Otra etapa" maxLength={120} value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
          <button type="button" className="btn btn-quiet" onClick={addCustom}>Agregar</button>
        </div>
      </fieldset>
      <FormError error={create.error} />
      <button className="btn btn-primary" disabled={create.isPending}>Crear obra</button>
    </form>
  );
}
