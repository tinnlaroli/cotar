import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from '../lib/api.ts';

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => {
      // La sesión venció en otra pantalla: volver a pedir acceso.
      if (err instanceof ApiError && err.status === 401 && query.queryKey[0] !== 'me') {
        void queryClient.invalidateQueries({ queryKey: ['me'] });
      }
    },
  }),
  defaultOptions: {
    queries: {
      // Sin señal debe verse el aviso, no una espera sin fin.
      networkMode: 'always',
      staleTime: 30_000,
      retry: (count, err) => err instanceof ApiError && err.transient && count < 2,
    },
  },
});
