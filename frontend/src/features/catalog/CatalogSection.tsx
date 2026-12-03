import { Outlet, useLocation } from 'react-router-dom';
import { SectionNav } from '../../components/SectionNav';

/** Section nav above every /catalog/* screen. Products is current everywhere except under /catalog/categories. */
export function CatalogSection() {
  const { pathname } = useLocation();
  const inCategories = pathname === '/catalog/categories' || pathname.startsWith('/catalog/categories/');
  return (
    <>
      <SectionNav
        label="Catalog sections"
        testId="catalog-nav"
        items={[
          { to: '/catalog', label: 'Products', testId: 'nav-products', current: !inCategories },
          { to: '/catalog/categories', label: 'Categories', testId: 'nav-categories', current: inCategories },
        ]}
      />
      <Outlet />
    </>
  );
}
