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

type Credentials = Pick<Config, 'CLOUDINARY_CLOUD_NAME' | 'CLOUDINARY_API_KEY' | 'CLOUDINARY_API_SECRET'>;

export function createCloudinary(config: Credentials) {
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
  const request = async (url: string, init: RequestInit, timeout = 15_000) => {
    try {
      return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeout) });
    } catch {
      throw unavailable();
    }
  };

  const deliveryUrl = (publicId: string, size: keyof typeof SIZES) => {
    const path = `${SIZES[size]}/${publicId}`;
    const signature = createHash('sha1').update(path + secret).digest('base64url').slice(0, 8);
    return `https://res.cloudinary.com/${cloud}/image/authenticated/s--${signature}--/${SIZES[size]}/v1/${publicId}`;
  };
  const downloadUrl = (publicId: string, expiresAt: Date, attachment: boolean) =>
    `${api}/image/download?${new URLSearchParams(signed({
      public_id: publicId, type: 'authenticated', expires_at: String(Math.floor(expiresAt.getTime() / 1000)),
      ...(attachment ? { attachment: 'true' } : {}),
    }))}`;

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
    deliveryUrl,
    /** Original, con GPS si lo traía. Solo para el dueño, y caduca. */
    downloadUrl,

    /** Original completo en memoria. Reintenta: una falla pasajera no debe dejar un hueco en un respaldo. */
    async fetchOriginal(publicId: string): Promise<Buffer> {
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await request(downloadUrl(publicId, new Date(Date.now() + 300_000), false), {}, 60_000);
          if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) throw unavailable();
          return Buffer.from(await res.arrayBuffer());
        } catch (err) {
          if (attempt === 3) throw err;
          await new Promise((resolve) => setTimeout(resolve, attempt * 500));
        }
      }
    },

    /** Vista reducida para el enlace público. La URL se arma aquí; nunca viene de la petición. */
    async fetchView(publicId: string, size: keyof typeof SIZES, webp: boolean): Promise<{ type: string; body: Buffer }> {
      const res = await request(deliveryUrl(publicId, size), { headers: { Accept: webp ? 'image/webp,image/*' : 'image/jpeg,image/png' } });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !/^image\/(jpeg|png|webp|avif)$/.test(type)) throw unavailable();
      return { type, body: Buffer.from(await res.arrayBuffer()) };
    },

    /** Solo para restaurar la segunda copia: vuelve a subir un original con su mismo identificador. */
    async upload(publicId: string, data: Buffer): Promise<void> {
      const form = new FormData();
      for (const [k, v] of Object.entries(signed({ public_id: publicId, type: 'authenticated', overwrite: 'false' }))) form.set(k, v);
      form.set('file', new Blob([new Uint8Array(data)]));
      const res = await request(`${api}/image/upload`, { method: 'POST', body: form }, 60_000);
      if (!res.ok) throw unavailable();
    },
  };
}

export type Cloudinary = ReturnType<typeof createCloudinary>;
