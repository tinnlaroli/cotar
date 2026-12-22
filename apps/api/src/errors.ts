export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Igual para "no existe" y "no es tuyo", para no revelar cuál de los dos es. */
export const notFound = () => new AppError(404, 'NOT_FOUND', 'No encontramos lo que buscas.');
