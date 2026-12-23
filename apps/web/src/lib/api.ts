import { errorResponse } from '@cotar/shared';
import type { z } from 'zod';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
  /** Vale la pena reintentar sin que la persona haga nada. */
  get transient() { return this.code === 'NETWORK' || this.status >= 500; }
}

export async function api<S extends z.ZodType>(
  schema: S | null, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown,
): Promise<z.output<S>> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, credentials: 'same-origin',
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Sin conexión. Revisa tu internet.');
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = errorResponse.safeParse(data);
    if (parsed.success) throw new ApiError(res.status, parsed.data.error.code, parsed.data.error.message);
    throw new ApiError(res.status, 'UNKNOWN', 'Algo falló. Intenta de nuevo.');
  }
  return schema ? schema.parse(data) : (undefined as z.output<S>);
}

export const messageOf = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Algo falló. Intenta de nuevo.';
