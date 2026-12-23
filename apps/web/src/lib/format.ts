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

export const formatBytes = (bytes: number) => {
  const mb = bytes / 1e6;
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : mb >= 1 ? `${Math.round(mb)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
};

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const formatMoney = (cents: number) => money.format(cents / 100);
const day = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
/** 'AAAA-MM-DD' sin hora. A mediodía local ninguna zona la cambia de día. */
export const formatDay = (value: string) => day.format(new Date(`${value}T12:00:00`));
export const formatQuantity = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });

/** "1,250.50" → 125050. null = vacío; undefined = no se entiende. Sin pasar por decimales flotantes. */
export function parseMoney(text: string): number | null | undefined {
  const clean = text.replace(/[$\s]/g, '');
  if (!clean) return null;
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) return undefined;
  const cents = Number(m[1]!.replaceAll(',', '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents <= 99_999_999_999 ? cents : undefined;
}
export function parseQuantity(text: string): number | null | undefined {
  const clean = text.trim();
  if (!clean) return null;
  return /^\d{1,9}(\.\d{1,3})?$/.test(clean) && Number(clean) > 0 ? Number(clean) : undefined;
}
