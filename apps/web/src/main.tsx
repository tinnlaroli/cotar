import '@fontsource-variable/manrope/wght.css';
import '@fontsource-variable/quicksand/wght.css';
import './styles/index.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { App } from './app/App.tsx';
import { queryClient } from './app/query.ts';
import { EmptyState } from './components/ui.tsx';
import { ComparePage } from './features/compare/ComparePage.tsx';
import { HomePage } from './features/projects/HomePage.tsx';
import { ProjectPage } from './features/projects/ProjectPage.tsx';
import { PurchasesPage } from './features/purchases/PurchasesPage.tsx';
import { StagePage } from './features/stages/StagePage.tsx';
import { TrashPage } from './features/trash/TrashPage.tsx';
import { trackHistoryDirection } from './lib/motion.ts';

const syncHistory = trackHistoryDirection();
const router = createBrowserRouter([{
  element: <App />,
  children: [
    { path: '/', element: <HomePage /> },
    { path: '/proyectos/:id', element: <ProjectPage /> },
    { path: '/proyectos/:id/compras', element: <PurchasesPage /> },
    { path: '/etapas/:id', element: <StagePage /> },
    { path: '/etapas/:id/comparar', element: <ComparePage /> },
    { path: '/papelera', element: <TrashPage /> },
    { path: '*', element: <EmptyState title="Esta página no existe" body="Vuelve al inicio para ver tus proyectos." /> },
  ],
}]);
router.subscribe(syncHistory);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>
  </StrictMode>,
);
