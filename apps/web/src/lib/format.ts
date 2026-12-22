import type { PhotoType, StageStatus, TakenAtSource } from '@cotar/shared';

export const TYPE_LABEL: Record<PhotoType, string> = { BEFORE: 'Antes', PROGRESS: 'Proceso', AFTER: 'Después' };
export const STATUS_LABEL: Record<StageStatus, string> = {
  TODO: 'Por iniciar', IN_PROGRESS: 'En proceso', DONE: 'Terminada',
};
export const SOURCE_LABEL: Record<TakenAtSource, string> = {
  EXIF: 'Fecha de la cámara', FILE: 'Fecha del archivo · revísala',
  UPLOAD: 'Sin fecha original · revísala', MANUAL: 'Fecha editada',
};

const dateTime = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});
export const formatDateTime = (value: string | Date) => dateTime.format(new Date(value));
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Valor local para <input type="datetime-local">. */
export function toInputValue(date: Date): string {
  const p = (n: number, size = 2) => String(n).padStart(size, '0');
  return `${p(date.getFullYear(), 4)}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}
