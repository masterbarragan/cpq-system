import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { Breakdown } from './components/Breakdown';
import { ProductForm, type ProductFormHandle } from './components/ProductForm';
import { ProductTable } from './components/ProductTable';
import { PRODUCTS } from './data';
import { comfortableTheme, lightTheme } from './themes';
import { color, font, space, type } from './tokens.stylex';

const s = stylex.create({
  /** Applied to <html> so portalled popovers/tooltips inherit theme + density tokens. */
  root: {
    backgroundColor: color.bg,
    color: color.text,
    fontFamily: font.sans,
    fontSize: type.body,
    colorScheme: color.colorScheme,
  },
  page: { minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: space.s18, paddingBlock: space.s18, paddingInline: space.s24 },
  main: { display: 'flex', gap: space.s18, alignItems: 'stretch', flexGrow: 1 },
  left: { flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: space.s18 },
});

type Theme = 'dark' | 'light';
type Density = 'compact' | 'comfortable';

export function App() {
  const [theme, setTheme] = useState<Theme>('dark');
  const [density, setDensity] = useState<Density>('compact');
  const [empty, setEmpty] = useState(false);
  const [errorCount, setErrorCount] = useState(0);
  const formRef = useRef<ProductFormHandle>(null);

  useEffect(() => {
    const { className } = stylex.props(s.root, theme === 'light' && lightTheme, density === 'comfortable' && comfortableTheme);
    document.documentElement.className = className ?? '';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.density = density;
  }, [theme, density]);

  const onErrorCount = useCallback((n: number) => setErrorCount(n), []);
  const products = empty ? [] : PRODUCTS;

  return (
    <div {...stylex.props(s.page)}>
      <AppHeader
        theme={theme}
        density={density}
        empty={empty}
        productCount={products.length}
        errorCount={errorCount}
        onTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onDensity={() => setDensity((d) => (d === 'compact' ? 'comfortable' : 'compact'))}
        onEmpty={setEmpty}
      />
      <main {...stylex.props(s.main)}>
        <div {...stylex.props(s.left)}>
          <ProductTable products={products} onNew={() => formRef.current?.focusFirst()} />
          <Breakdown />
        </div>
        <ProductForm ref={formRef} onErrorCount={onErrorCount} />
      </main>
    </div>
  );
}
