import { SearchX } from 'lucide-react';
import '@fontsource-variable/manrope/wght.css';
import '@fontsource-variable/quicksand/wght.css';
import './styles/index.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { App } from './app/App.tsx';
import { queryClient } from './app/query.ts';
import { Loader } from './components/Loader.tsx';
import { EmptyState } from './components/ui.tsx';
import { ComparePage } from './features/compare/ComparePage.tsx';
import { GuidePage } from './features/guide/GuidePage.tsx';
import { HomePage } from './features/projects/HomePage.tsx';
import { ProjectPage } from './features/projects/ProjectPage.tsx';
import { PurchasesPage } from './features/purchases/PurchasesPage.tsx';
import { StagePage } from './features/stages/StagePage.tsx';
import { TrashPage } from './features/trash/TrashPage.tsx';
import { trackHistoryDirection } from './lib/motion.ts';
import { startPwa } from './lib/pwa.ts';

const syncHistory = trackHistoryDirection();
const Privacy = lazy(() => import('./features/account/PrivacyPage.tsx'));
// Carga aparte y fuera de <App>: quien abre el enlace no tiene cuenta.
const PublicShare = lazy(() => import('./features/public-share/PublicSharePage.tsx'));
const page = (node: ReactNode) => <Suspense fallback={<Loader full label="Abriendo" />}>{node}</Suspense>;

const router = createBrowserRouter([{ path: '/s/:token', element: page(<PublicShare />) }, { path: '/privacidad', element: page(<Privacy />) }, {
  element: <App />,
  children: [
    { path: '/', element: <HomePage /> },
    { path: '/empezar', element: <GuidePage /> },
    { path: '/proyectos/:id', element: <ProjectPage /> },
    { path: '/proyectos/:id/compras', element: <PurchasesPage /> },
    { path: '/etapas/:id', element: <StagePage /> },
    { path: '/etapas/:id/comparar', element: <ComparePage /> },
    { path: '/papelera', element: <TrashPage /> },
    { path: '*', element: <EmptyState icon={SearchX} title="Esta página no existe" body="Vuelve al inicio para ver tus obras." /> },
  ],
}]);
router.subscribe(syncHistory);
startPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>
  </StrictMode>,
);
