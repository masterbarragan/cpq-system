# Spike 001 - D2 Graphite Blue in StyleX + React Aria Components

Throwaway prototype (never imported by `frontend/`). Findings: `docs/spikes/001-design-system.md`.

```powershell
cd spikes/001-design/stylex-aria
npm install
npm run dev          # http://localhost:5174 (strictPort)
npm run build        # tsc + vite build, prints bundle sizes
npm run shots        # Playwright (Edge/Chrome) screenshots -> docs/spikes/001-design-system/  (needs dev server)
npm run axe          # axe-core + keyboard walk against the dev server
```

- Tokens: `src/tokens.stylex.ts` (defineVars, dark + compact defaults) and `src/themes.ts` (createTheme: light, comfortable).
  Raw colour / font / size values live ONLY in these two files.
- Theme + density classes are applied to `<html>` (see `App.tsx`) so portalled popovers and tooltips inherit them.
- Mock data only (`src/data.ts`); money values are pre-formatted strings, no money maths in the UI.
