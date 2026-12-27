import type { PhotoType, StageStatus } from '@cotar/shared';
import { queryClient } from '../app/query.ts';
import { meQuery } from './queries.ts';

// Comodidades de este teléfono, separadas por cuenta. Si el navegador no deja guardar, la app funciona igual.
const key = (name: string) => `cotar:${name}:${queryClient.getQueryData(meQuery.queryKey)?.user.id ?? ''}`;
const read = (name: string) => { try { return localStorage.getItem(key(name)); } catch { return null; } };
const write = (name: string, value: string) => { try { localStorage.setItem(key(name), value); } catch { /* Sin espacio o bloqueado. */ } };

/** La última etapa donde se guardó una foto: casi siempre la siguiente va ahí mismo. */
export const lastStage = () => read('etapa');
export const rememberStage = (stageId: string) => write('etapa', stageId);
/** La guía se abre sola una vez; después solo si la persona la pide. */
export const guideSeen = () => read('guia') !== null;
export const markGuideSeen = () => write('guia', '1');

/** Momento que se propone según el avance; siempre queda a la vista para cambiarlo. */
export const suggestedType = (status: StageStatus): PhotoType =>
  status === 'DONE' ? 'AFTER' : status === 'IN_PROGRESS' ? 'PROGRESS' : 'BEFORE';
