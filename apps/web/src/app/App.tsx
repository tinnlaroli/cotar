import { useQuery } from '@tanstack/react-query';
import { Outlet, ScrollRestoration } from 'react-router';
import { Loader } from '../components/Loader.tsx';
import { Toast } from '../components/Toast.tsx';
import { ErrorState } from '../components/ui.tsx';
import { LoginPage } from '../features/auth/LoginPage.tsx';
import { UploadTray } from '../features/upload/UploadTray.tsx';
import { ApiError } from '../lib/api.ts';
import { meQuery } from '../lib/queries.ts';
import { Header } from './Header.tsx';

export function App() {
  const me = useQuery(meQuery);
  if (me.isPending) return <Loader full label="Abriendo Cotar" />;
  if (me.error instanceof ApiError && me.error.status === 401) return <LoginPage />;
  if (!me.data) {
    return <main className="mx-auto max-w-md p-6"><ErrorState error={me.error} onRetry={() => void me.refetch()} /></main>;
  }
  return (
    <>
      <Header user={me.data.user} />
      <main className="vt-page mx-auto w-full max-w-5xl px-4 pt-6 pb-40 sm:px-6"><Outlet /></main>
      <UploadTray />
      <Toast />
      <ScrollRestoration />
    </>
  );
}
