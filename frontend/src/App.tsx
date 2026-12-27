import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { CatalogPage } from './features/catalog/CatalogPage';
import { CatalogSection } from './features/catalog/CatalogSection';
import { CategoriesPage } from './features/catalog/CategoriesPage';
import { PlaceholderPage } from './features/placeholder/PlaceholderPage';
import { PriceBookPage } from './features/priceBooks/PriceBookPage';
import { PriceBooksPage } from './features/priceBooks/PriceBooksPage';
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
            <Route path="catalog" element={<CatalogSection />}>
              {/* Pathless layout routes keep one page element per screen: opening or closing a panel never remounts its table. */}
              <Route element={<CatalogPage />}>
                <Route index element={null} />
                <Route path="new" element={null} />
                <Route path=":id/edit" element={null} />
              </Route>
              <Route path="categories" element={<CategoriesPage />}>
                <Route index element={null} />
                <Route path="new" element={null} />
                <Route path=":id/edit" element={null} />
              </Route>
            </Route>
            <Route path="price-books" element={<PriceBooksPage />}>
              <Route index element={null} />
              <Route path="new" element={null} />
            </Route>
            {/* The static "new" segment above outranks ":id". */}
            <Route path="price-books/:id" element={<PriceBookPage />}>
              <Route index element={null} />
              <Route path="edit" element={null} />
              <Route path="prices/new" element={null} />
              <Route path="prices/:priceId/edit" element={null} />
            </Route>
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
