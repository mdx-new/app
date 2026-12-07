/** Starts the dashboard. */
import '@mdxnew/theme/assets/tokens.css';
import '@mdxnew/theme/assets/base.css';
import '@mdxnew/theme/assets/components.css';
import '@mdxnew/theme/assets/layouts.css';
import './studio.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { queryClient } from './data.ts';
import { router } from './router.tsx';
import { ToastProvider } from './ui/toast.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
