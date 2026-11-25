import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { applyToDocument, type Density, type Theme } from '../design/root';

export const THEME_KEY = 'cpq.theme';
export const DENSITY_KEY = 'cpq.density';
const LIGHT_QUERY = '(prefers-color-scheme: light)';

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: the choice still applies for this session */
  }
}

export function readStoredTheme(): Theme | null {
  const v = readStorage(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : null;
}

export function readStoredDensity(): Density | null {
  const v = readStorage(DENSITY_KEY);
  return v === 'compact' || v === 'comfortable' ? v : null;
}

function mediaList(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(LIGHT_QUERY) : null;
}

/** OS preference: light only when the OS says so, otherwise dark. */
export function osTheme(): Theme {
  return mediaList()?.matches ? 'light' : 'dark';
}

interface Preferences {
  theme: Theme;
  density: Density;
  toggleTheme: () => void;
  toggleDensity: () => void;
}

const PreferencesContext = createContext<Preferences | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [storedTheme, setStoredTheme] = useState<Theme | null>(readStoredTheme);
  const [os, setOs] = useState<Theme>(osTheme);
  const [storedDensity, setStoredDensity] = useState<Density | null>(readStoredDensity);

  // Follow the OS live, but only while the user has not chosen.
  useEffect(() => {
    if (storedTheme) return;
    const mql = mediaList();
    if (!mql) return;
    const onChange = (e: MediaQueryListEvent) => setOs(e.matches ? 'light' : 'dark');
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [storedTheme]);

  const theme: Theme = storedTheme ?? os;
  const density: Density = storedDensity ?? 'compact';

  useLayoutEffect(() => {
    applyToDocument(theme, density);
  }, [theme, density]);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    writeStorage(THEME_KEY, next);
    setStoredTheme(next);
  }, [theme]);

  const toggleDensity = useCallback(() => {
    const next: Density = density === 'compact' ? 'comfortable' : 'compact';
    writeStorage(DENSITY_KEY, next);
    setStoredDensity(next);
  }, [density]);

  const value = useMemo(() => ({ theme, density, toggleTheme, toggleDensity }), [theme, density, toggleTheme, toggleDensity]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used inside PreferencesProvider');
  return ctx;
}
