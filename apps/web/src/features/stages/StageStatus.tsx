import { STAGE_STATUSES, type StageDetail, type StageStatus as Status } from '@cotar/shared';
import { useMutation } from '@tanstack/react-query';
import { queryClient } from '../../app/query.ts';
import { Check } from '../../components/ui.tsx';
import { api, messageOf } from '../../lib/api.ts';
import { STATUS_LABEL } from '../../lib/format.ts';
import { stageQuery } from '../../lib/queries.ts';
import { showToast } from '../../lib/toast.ts';
import { refresh } from '../../lib/trash.ts';

const CHECKED: Record<Status, string> = {
  TODO: 'has-checked:border-ink has-checked:bg-ink has-checked:text-white',
  IN_PROGRESS: 'has-checked:border-selected has-checked:bg-selected',
  DONE: 'has-checked:border-brand has-checked:bg-brand has-checked:text-white',
};

export function StageStatus({ stage }: { stage: StageDetail }) {
  const { queryKey } = stageQuery(stage.id);
  const change = useMutation({
    mutationFn: (status: Status) => api(null, 'PATCH', `/stages/${stage.id}`, { status }),
    // Cambia al instante; si falla, regresa y avisa.
    onMutate: async (status) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, (s) => s && { ...s, status });
      return stage.status;
    },
    onError: (err, _status, previous) => {
      if (previous) queryClient.setQueryData(queryKey, (s) => s && { ...s, status: previous });
      showToast(messageOf(err));
    },
    onSettled: () => refresh(),
  });
  return (
    <fieldset className="mb-5 grid grid-cols-3 gap-2">
      <legend className="sr-only">Avance de la etapa</legend>
      {STAGE_STATUSES.map((s) => (
        <label key={s} className={`press inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-subtle bg-surface px-2 text-center text-sm leading-tight font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${CHECKED[s]}`}>
          <input type="radio" name="status" className="sr-only" checked={stage.status === s} onChange={() => change.mutate(s)} />
          {s === 'DONE' && stage.status === 'DONE' && <Check onBrand />}{STATUS_LABEL[s]}
        </label>
      ))}
    </fieldset>
  );
}
