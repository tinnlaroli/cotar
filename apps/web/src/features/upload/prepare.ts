import exifr from 'exifr';
import type { TakenAtSource, UploadMime } from '@cotar/shared';
import { sniffMime } from './sniff.ts';
import { resolveTakenAt } from './taken-at.ts';

export interface PreparedPhoto {
  name: string; file: Blob; mime: UploadMime; sha256: string; isOriginal: boolean;
  takenAt: Date; takenAtSource: TakenAtSource; previewUrl: string;
}

async function shrink(file: Blob, maxBytes: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    for (const [side, quality] of [[4096, 0.9], [4096, 0.8], [3072, 0.8], [2048, 0.8]] as const) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= maxBytes) return blob;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('no se pudo reducir');
}

/** Lee todo del archivo original ANTES de reducirlo, porque reducir borra el EXIF. */
export async function preparePhoto(original: File, maxBytes: number): Promise<PreparedPhoto> {
  const buffer = await original.arrayBuffer().catch(() => null);
  if (!buffer) throw new Error('No pudimos leer el archivo.');
  const mime = sniffMime(new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)));
  if (!mime) throw new Error('No es una foto JPG, PNG, WebP o HEIC.');

  // Solo fechas: el GPS no se pide ni se lee.
  const exif = await exifr.parse(buffer, {
    pick: ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'OffsetTimeDigitized'], reviveValues: false,
  }).catch(() => null);
  const { date, source } = resolveTakenAt(exif, original.lastModified);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  const sha256 = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');

  let file: Blob = original;
  if (original.size > maxBytes) {
    file = await shrink(original, maxBytes).catch(() => {
      throw new Error('Es demasiado grande y este navegador no puede reducirla.');
    });
  }
  return {
    name: original.name, file, mime: file === original ? mime : 'image/jpeg', sha256,
    isOriginal: file === original, takenAt: date, takenAtSource: source, previewUrl: URL.createObjectURL(file),
  };
}
