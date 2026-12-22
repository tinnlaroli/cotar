import { meResponse } from '@cotar/shared';
import { useQuery } from '@tanstack/react-query';
import { Route, Routes } from 'react-router';
import { EmptyState, ErrorState } from '../components/ui.tsx';
import { Loader } from '../components/Loader.tsx';
import { LoginPage } from '../features/auth/LoginPage.tsx';
import { HomePage } from '../features/projects/HomePage.tsx';
import { ProjectPage } from '../features/projects/ProjectPage.tsx';
import { StagePage } from '../features/stages/StagePage.tsx';
import { UploadTray } from '../features/upload/UploadTray.tsx';
import { api, ApiError } from '../lib/api.ts';
import { Header } from './Header.tsx';

export function App() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => api(meResponse, 'GET', '/me') });
  if (me.isPending) return <Loader full label="Abriendo Cotar" />;
  if (me.error instanceof ApiError && me.error.status === 401) return <LoginPage />;
  if (!me.data) {
    return <main className="mx-auto max-w-md p-6"><ErrorState error={me.error} onRetry={() => void me.refetch()} /></main>;
  }
  return (
    <>
      <Header user={me.data.user} />
      <main className="mx-auto w-full max-w-5xl px-4 pt-6 pb-40 sm:px-6">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/proyectos/:id" element={<ProjectPage />} />
          <Route path="/etapas/:id" element={<StagePage maxUploadBytes={me.data.maxUploadBytes} />} />
          <Route path="*" element={<EmptyState title="Esta página no existe" body="Vuelve al inicio para ver tus proyectos." />} />
        </Routes>
      </main>
      <UploadTray />
    </>
  );
}
