import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { CatalogPage } from './features/catalog/CatalogPage';
import { PlaceholderPage } from './features/placeholder/PlaceholderPage';
import { PreferencesProvider } from './state/preferences';

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 } },
  });
}

/** Providers + routes. The router itself is supplied by main.tsx (BrowserRouter) or by tests (MemoryRouter). */
export function App({ client }: { client?: QueryClient }) {
  const [qc] = useState(() => client ?? makeQueryClient());
  return (
    <QueryClientProvider client={qc}>
      <PreferencesProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<Navigate to="/catalog" replace />} />
            <Route path="catalog" element={<CatalogPage />}>
              {/* Same element for /catalog and /catalog/new: opening the panel never remounts the table. */}
              <Route path="new" element={null} />
            </Route>
            <Route
              path="price-books"
              element={<PlaceholderPage testId="price-books-page" title="Price books" sentence="Price books arrive in a later release." />}
            />
            <Route
              path="pricing"
              element={<PlaceholderPage testId="pricing-page" title="Pricing" sentence="Price calculation arrives in a later release." />}
            />
            <Route path="*" element={<Navigate to="/catalog" replace />} />
          </Route>
        </Routes>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
