import { queryClient } from '../app/query.ts';
import { api, messageOf } from './api.ts';
import { showToast } from './toast.ts';

export const refresh = () => queryClient.invalidateQueries({ queryKey: ['data'] });

export async function restore(path: string) {
  await api(null, 'POST', `${path}/restore`);
  await refresh();
}

/** Sin diálogo de confirmación: hay Deshacer al momento y 30 días en la papelera. `leave` sale de la pantalla borrada. */
export async function sendToTrash(path: string, message: string, leave?: () => void | Promise<void>) {
  try {
    await api(null, 'DELETE', path);
  } catch (err) {
    showToast(messageOf(err));
    return;
  }
  await leave?.();
  showToast(message, () => restore(path));
  await refresh();
}
