import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Config } from '../config.ts';
import { AppError } from '../errors.ts';

const SIZES = { thumb: 'c_limit,w_400,f_auto,q_auto', view: 'c_limit,w_1600,f_auto,q_auto' } as const;

const resourceSchema = z.object({
  public_id: z.string(), type: z.literal('authenticated'), format: z.string(),
  bytes: z.number().int().positive(), width: z.number().int().positive(),
  height: z.number().int().positive(), secure_url: z.url(),
});
export type CloudinaryResource = z.infer<typeof resourceSchema>;

export function createCloudinary(config: Config) {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = config;
  const api = `https://api.cloudinary.com/v1_1/${cloud}`;
  const unavailable = () =>
    new AppError(503, 'STORAGE_UNAVAILABLE', 'El almacenamiento no responde. Intenta en un momento.');

  const sign = (params: Record<string, string>) => {
    const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
    return createHash('sha1').update(text + secret).digest('hex');
  };
  const signed = (params: Record<string, string>) => {
    const all = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
    return { ...all, api_key: key, signature: sign(all) };
  };
  const request = async (url: string, init: RequestInit) => {
    try {
      return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    } catch {
      throw unavailable();
    }
  };

  return {
    /** El cliente no elige nada de esto: cambiar un campo invalida la firma. */
    signUpload: (publicId: string) => ({
      uploadUrl: `${api}/image/upload`,
      fields: signed({
        public_id: publicId, type: 'authenticated', overwrite: 'false',
        allowed_formats: 'jpg,png,webp,heic,heif',
      }),
    }),

    /** null = todavía no existe. Cualquier otra falla se lanza: ante la duda, no está respaldada. */
    async getResource(publicId: string): Promise<CloudinaryResource | null> {
      const res = await request(`${api}/resources/image/authenticated/${encodeURIComponent(publicId)}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw unavailable();
      const body: unknown = await res.json().catch(() => null);
      // Con backup activo, una foto borrada responde 200 como marcador vacío. No está respaldada.
      if (body && typeof body === 'object' && 'placeholder' in body && body.placeholder) return null;
      const parsed = resourceSchema.safeParse(body);
      if (!parsed.success || parsed.data.public_id !== publicId) throw unavailable();
      return parsed.data;
    },

    async destroy(publicId: string): Promise<void> {
      const res = await request(`${api}/image/destroy`, {
        method: 'POST',
        body: new URLSearchParams(signed({ public_id: publicId, type: 'authenticated', invalidate: 'true' })),
      });
      const body = (await res.json().catch(() => null)) as { result?: string } | null;
      if (!res.ok || !['ok', 'not found'].includes(body?.result ?? '')) throw unavailable();
    },

    /** La firma cubre la transformación: quitarla para llegar al original (con GPS) no funciona. */
    deliveryUrl(publicId: string, size: keyof typeof SIZES): string {
      const path = `${SIZES[size]}/${publicId}`;
      const signature = createHash('sha1').update(path + secret).digest('base64url').slice(0, 8);
      return `https://res.cloudinary.com/${cloud}/image/authenticated/s--${signature}--/${SIZES[size]}/v1/${publicId}`;
    },
  };
}

export type Cloudinary = ReturnType<typeof createCloudinary>;
