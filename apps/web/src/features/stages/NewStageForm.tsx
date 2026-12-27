import { stageSummary } from '@cotar/shared';
import { Plus } from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { FormError } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { refresh } from '../../lib/trash.ts';

export function NewStageForm({ projectId, onDone }: { projectId: string; onDone: (stageId: string) => void }) {
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => api(stageSummary, 'POST', `/projects/${projectId}/stages`, { name }),
    onSuccess: async (stage) => { await refresh(); onDone(stage.id); },
  });
  return (
    <form className="grid gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); create.mutate(); }}>
      <label className="grid gap-1.5 font-medium">Nombre de la etapa
        <input className="field" required maxLength={120} data-autofocus placeholder="Techo" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <FormError error={create.error} />
      <button className="btn btn-primary" disabled={create.isPending}><Plus />Agregar etapa</button>
    </form>
  );
}
