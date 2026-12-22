import { FUTURE_TOLERANCE_MS, MIN_TAKEN_AT, type TakenAtSource } from '@cotar/shared';

export interface ExifDates {
  DateTimeOriginal?: unknown; CreateDate?: unknown;
  OffsetTimeOriginal?: unknown; OffsetTimeDigitized?: unknown;
}

/** EXIF guarda "2026:12:14 10:32:00" sin zona. Sin offset, se usa la zona del teléfono. */
export function parseExifDate(value: unknown, offset?: unknown): Date | null {
  const m = typeof value === 'string' && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  // Date corrige fechas imposibles (00/00) en silencio; aquí se descartan.
  const check = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23) return null;
  if (typeof offset === 'string' && /^[+-]\d{2}:\d{2}$/.test(offset.trim())) {
    const date = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${offset.trim()}`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return new Date(y, mo - 1, d, h, mi, s);
}

export const isPlausible = (date: Date | null, now = Date.now()): date is Date =>
  !!date && date.getTime() >= MIN_TAKEN_AT && date.getTime() <= now + FUTURE_TOLERANCE_MS;

export function resolveTakenAt(exif: ExifDates | null | undefined, lastModified: number, now = Date.now()):
{ date: Date; source: TakenAtSource } {
  for (const date of [
    parseExifDate(exif?.DateTimeOriginal, exif?.OffsetTimeOriginal),
    parseExifDate(exif?.CreateDate, exif?.OffsetTimeDigitized),
  ]) if (isPlausible(date, now)) return { date, source: 'EXIF' };

  // Algunos navegadores ponen "ahora" cuando no conocen la fecha del archivo.
  const file = new Date(lastModified);
  if (lastModified && now - lastModified > 60_000 && isPlausible(file, now)) return { date: file, source: 'FILE' };
  return { date: new Date(now), source: 'UPLOAD' };
}
