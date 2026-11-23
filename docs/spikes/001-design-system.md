---
spike: 001
title: "Spike: D2 Graphite Blue in StyleX + React Aria, and the design tokens"
status: awaiting-review
stack: StyleX 0.19.2 + react-aria-components 1.22.1 (primary stack worked; fallback NOT needed)
prototype: spikes/001-design/stylex-aria/  (run: npm install ; npm run dev -> http://localhost:5174)
screenshots: docs/spikes/001-design-system/
---

# Findings: StyleX + React Aria for the D2 "Graphite Blue" look

## 1. Answer to the question

**Yes.** The D2 look is buildable faithfully, accessibly and maintainably in StyleX + React Aria Components (RAC). Every colour and font, and almost all spacing/radius/type sizes, come from `defineVars`/`createTheme` tokens. StyleX's Vite integration worked in about 10 minutes (no fallback to Panda + Ark; nothing to record as a reason).

- Dark/light and compact/comfortable switch purely by swapping StyleX theme classes on `<html>`.
- axe-core: **0 violations** in all 4 theme x density combinations, plus the form-error and empty-table states (wcag2a/aa, 2.1, 2.2 AA and best-practice tags).
- Keyboard: every control reachable, focus ring always visible (checked programmatically on every tab stop).
- One thing the human must decide: the mockup's **input and secondary-button borders fail the 3:1 non-text contrast** (see section 4). I kept the mockup values to stay faithful and propose a fix.

## 2. Screenshots (`docs/spikes/001-design-system/`)

Saved as real PNGs (Playwright + Edge, 1280 px wide, full page), 8 files:

| File | State |
|---|---|
| `dark-compact.png` | default (dark, compact) |
| `dark-comfortable.png` | dark, comfortable |
| `light-compact.png` | light, compact |
| `light-comfortable.png` | light, comfortable |
| `form-error.png` | dark, "Fill invalid example" pressed: banner, 3 inline errors, focus on SKU |
| `light-compact-form-error.png` | same error state in the light theme |
| `tooltip-open.png` | tooltip opened by **keyboard focus** on 7,124.94 -> "7,124.9430 USD exact" |
| `empty-state.png` | "Empty state" toggle on (dark, compact) |

Screenshots were taken with a Playwright script (`npm run shots`), not the in-IDE browser pane (not available to this agent). I only visually inspected dark-compact, dark-comfortable, light-comfortable, light-compact-form-error, form-error, tooltip-open and empty-state.

## 3. Faithfulness to the `GraphiteBlue` artboard

Layout, copy, 10 products, the stepper nav (01 Catalog current / 02 Price books next / 03 Pricing later), 18/12/14 px radii, pill buttons, tile breakdown with highlighted Net tile (6,768.70 USD), fonts (Manrope + DM Mono, self-hosted via `@fontsource`, latin subsets, no CDN) and the dark palette are reproduced exactly. Side by side, the dark-compact screenshot matches the artboard at 1280 px.

### Deviations (all deliberate, needed for the added behaviour or a11y)

| # | Mockup | Prototype | Why |
|---|---|---|---|
| 1 | Page is a fixed 1280x860 frame | Page grows with content (min-height 100vh) | Comfortable density is taller than 860 px |
| 2 | Static "7,124.9430 USD exact" chip under the Volume tier tile | Removed; it is a real tooltip on hover/focus | The chip illustrates the tooltip; see `tooltip-open.png` |
| 3 | Dotted underline on every tile total | Only on values whose exact value differs from what is shown (adjustments, Volume/Partner totals, Net, per-unit, NAS price) | CLAUDE.md: precision only where it is hidden; hint text reads "dotted underline = hover or focus for exact value" |
| 4 | Rounded 10 px row hover with 4 px margin | Full-width row hover (`rowHover` token), no rounding | Real `<table>` (needed for RAC grid semantics + sorting); rounded rows need `display: grid` on table parts, which breaks table semantics |
| 5 | Table header buttons `SKU ↑` etc. | RAC sortable `<th>` (focusable, `aria-sort`), arrow only on the sorted column | Keyboard/a11y; unsorted columns have no arrow affordance beyond hover colour |
| 6 | Native `<select>` for Category/Currency | RAC `Select` + Popover + ListBox, same visuals on the trigger | Native select popup cannot be themed; popup is new design (not in mockup) |
| 7 | "Active" is a `button aria-pressed` | RAC `Switch` (native `input[role=switch]`), same track/thumb look | Better semantics; thumb colour is a token and the off state is drawn (mockup only shows on) |
| 8 | Header has Dark + Compact buttons | Added a third "Empty state" toggle; the first two now flip to "Light" / "Comfortable" | Spec requires toggles incl. empty state |
| 9 | - | "Fill invalid example" button in the form header | Spec requires it |
| 10 | "3 errors" in the Catalog step is static | Dynamic: shows the number of currently visible form errors; product count follows the empty toggle | Small honesty gain; shown in `form-error.png` |
| 11 | Name column title attr only | Kept `title` for truncated names (names are not money) | Precision values use real tooltips, not `title` |
| 12 | Tile spacing | Value rows have a 24 px min height | axe target-size (WCAG 2.2 AA, 2.5.8) failed for adjacent 16 px triggers; adds roughly 8 px to tile height |

Not built: persistence. Saving a valid form only shows a "saved (mock only)" banner; the table is not modified.

## 4. Light palette and contrast

### Light theme (derived, not an inversion)

Idea: cool blue-tinted page, **white** panels with a soft two-layer shadow (dark theme uses none), a deeper blue accent (`#2159D1`, white text on it) instead of the dark theme's light blue accent with navy text. Error stays rose; the neutral border scale is tinted blue, not grey.

| Token | Dark (spec) | Light (new) |
|---|---|---|
| bg | `#0B1220` | `#EAF0F9` |
| surface | `#141D30` | `#FFFFFF` |
| surfaceDisabled | `#18223A` | `#E8EDF5` |
| border | `#27344F` | `#B7C4DA` |
| divider | `#1E2940` | `#E0E7F2` |
| rowHover (new) | `#19253F` | `#EEF4FF` |
| text | `#EEF3FB` | `#0F1B33` |
| textMuted | `#A5B3CC` | `#465671` |
| accent | `#6FA8FF` | `#2159D1` |
| onAccent | `#061430` | `#FFFFFF` |
| accentSoft (badge bg) | `#A8CBFF` | `#D5E4FF` |
| onAccentSoft (new) | `#061430` | `#0A2A66` |
| accentText | `#8FBBFF` | `#1A4FBE` |
| focusRing | `#6FA8FF` | `#2159D1` |
| errorBorder | `#FF7A93` | `#C71F40` |
| errorText | `#FF9EB0` | `#B0173A` |
| errorBanner / onErrorBanner | `#FFB3C1` / `#2A0A12` | `#FFDCE3` / `#5C0B1E` |
| badgeNeutralBg / Text (new) | `#27344F` / `#C9D3E6` | `#DCE4F1` / `#33425C` |
| tooltipBg / Text (new) | `#EEF3FB` / `#0B1220` | `#0F1B33` / `#EEF3FB` |
| panelShadow (new) | none | `0 1px 2px rgba(15,27,51,.08), 0 6px 18px rgba(15,27,51,.06)` |

### Comfortable density (derived)

| Token | Compact | Comfortable |
|---|---|---|
| rowHeight | 32 | 42 |
| headHeight | 28 | 36 |
| controlHeight (toolbar buttons/search) | 32 | 40 |
| fieldHeight (form inputs, form buttons) | 36 | 44 |
| fieldGap | 12 | 16 |
| cellSize (mono cell font) | 12 | 13 |
| tilePadY / tilePadX | 10 / 12 | 14 / 14 |

### Contrast ratios (computed from the hex values, WCAG relative luminance)

| Pair | Req | Dark | Light |
|---|---|---|---|
| Body text on page bg | 4.5 | 16.81 PASS | 14.96 PASS |
| Body text on panel surface | 4.5 | 15.10 PASS | 17.14 PASS |
| Muted text on panel surface | 4.5 | 7.95 PASS | 7.42 PASS |
| Muted text on page bg (tiles, step sub-labels) | 4.5 | 8.84 PASS | 6.48 PASS |
| Muted text on row hover | 4.5 | 7.20 PASS | 6.72 PASS |
| Muted text on disabled field | 4.5 | 7.47 PASS | 6.31 PASS |
| Primary button / current step: onAccent on accent | 4.5 | 7.58 PASS | 6.15 PASS |
| Accent text on panel surface (sorted header) | 4.5 | 8.59 PASS | 7.23 PASS |
| Accent text on tile bg (adjustments) | 4.5 | 9.56 PASS | 6.31 PASS |
| Active badge (onAccentSoft on accentSoft) | 4.5 | 11.00 PASS | 10.66 PASS |
| Inactive badge | 4.5 | 8.25 PASS | 7.91 PASS |
| Error text on panel surface | 4.5 | 8.63 PASS | 6.93 PASS |
| Error text on page bg | 4.5 | 9.60 PASS | 6.05 PASS |
| Error banner text | 4.5 | 10.84 PASS | 10.91 PASS |
| Tooltip text | 4.5 | 16.81 PASS | 15.39 PASS |
| Net tile (19 px) onAccent on accent | 3 (large) | 7.58 PASS | 6.15 PASS |
| Focus ring vs page bg / vs surface (non-text) | 3 | 7.78 / 6.99 PASS | 5.37 / 6.15 PASS |
| Error border vs surface (non-text) | 3 | 6.78 PASS | 5.68 PASS |
| Accent fill (buttons, Net tile) vs surface (non-text) | 3 | 6.99 PASS | 6.15 PASS |
| **Input border vs surface (non-text)** | 3 | **1.35 FAIL** | **1.76 FAIL** |
| **Input fill vs surface (non-text)** | 3 | **1.11 FAIL** | **1.15 FAIL** |

**Decision needed (WCAG 1.4.11):** the mockup's input/secondary-button outline (`#27344F` on `#141D30`) is a faithful but low-contrast boundary. Proposal for the style guide: add a `borderControl` token used only for input, select and secondary-button outlines: dark `#5E7396` (3.50:1 on surface), light `#6E81A3` (3.94:1). Decorative panel/row dividers keep `border`/`divider`. Not applied in the prototype to stay faithful to the chosen mockup.

## 5. Accessibility results

**axe-core 4.x via `@axe-core/playwright`** (`npm run axe`), tags wcag2a, wcag2aa, wcag21a/aa, wcag22aa, best-practice:

| State | Violations |
|---|---|
| dark / compact | 0 |
| dark / comfortable | 0 |
| light / compact | 0 |
| light / comfortable | 0 |
| light / comfortable + form errors | 0 |
| light / comfortable + empty table | 0 |

Each run has 1-2 "incomplete" items: `color-contrast` could not be evaluated on decorative glyph-only spans (`aria-hidden` icons such as the toggle dots and sort arrows). Text contrast is covered by the computed table above.

One real failure was found and fixed during the spike: `target-size` (WCAG 2.2, 24 px) on the stacked precision-value triggers in the breakdown tiles; fixed with a 24 px minimum trigger height.

### Keyboard (checked by script and by reading the DOM, not with a screen reader)

- Tab order: stepper links, theme / density / empty toggles, search, "+ New", **table (one tab stop on the first row)**, the 7 breakdown precision values, "Fill invalid example", SKU, Name, Category, Currency, List price, Active switch, Cancel, Save. 25 stops, then wraps. Every stop has a visible focus indicator (box-shadow ring or inset outline; `outline: 2px solid transparent` keeps it visible in forced-colors mode).
- Sorting: focus a column header, Enter or Space sorts; `aria-sort` toggles `ascending` / `descending` on that `<th>` only (verified: Price -> ascending, Space -> descending, others `none`). Mouse click does the same.
- Table is a RAC grid: arrow keys move between cells; precision values inside cells receive focus through the arrow keys (verified: tooltip "3,150.4950 EUR exact" opened by arrowing onto the NAS price). Tab leaves the table. Consequence: table price tooltips are reachable by arrows, not Tab. This is the standard grid pattern but the style guide should say so.
- Tooltip: opens on hover and on keyboard focus, closes on Escape (verified). Its text is also present as visually hidden text inside the trigger so screen readers get it without waiting for the tooltip.
- Form: blur on SKU with "ab" shows the error inline; Save with errors focuses the first invalid field (SKU) and shows the live-region banner "3 fields need fixing"; invalid inputs have `aria-invalid` and `aria-describedby` to their message.
- Caveat (test artefact, not verified in a real browser): in Playwright the first `hover()` after page load did not open a tooltip; the second did. React Aria seems to wait for a first real pointer move. Hover also works afterwards on table and breakdown values.

## 6. Bundle size (`npm run build`, Vite 8, production)

| Asset | Raw | gzip |
|---|---|---|
| JS (`index-*.js`: React 18, react-aria-components, app) | 448.44 kB | 140.13 kB |
| CSS (`index-*.css`: StyleX atomic CSS + @font-face) | 17.74 kB | 3.94 kB |
| Fonts: 7 x woff2 (Manrope 400/500/600/700/800 + DM Mono 400/500, latin) | 99.99 kB | about 100 kB (already compressed) |
| Total first load | about 566 kB | about 244 kB |

Nearly all JS is react-aria-components (one import of the whole package; per-component imports from `react-aria-components` do tree-shake but the Table/Select/Popover stack is heavy). No size limit applies (spec decision), so no action. The StyleX CSS is small (about 17 kB / 4 kB gzip) because it is atomic and de-duplicated.

## 7. StyleX: what was painful

1. **Dev wiring is manual.** `@stylexjs/unplugin` (`stylex.vite()`, placed before `react()`) works with Vite 8 / Rolldown / `@vitejs/plugin-react` 6 / TypeScript 7, but in dev you must add the `/virtual:stylex.css` link and `import('virtual:stylex:runtime')` yourself (README says so); you cannot `import 'virtual:stylex.css'` in the entry (the production build fails to resolve it). In build the CSS is appended to the emitted CSS asset only if one exists (we have one via fonts/global.css). Wired once in `main.tsx`, 8 lines.
2. **Themes must sit on an ancestor of portals.** Popovers, listbox and tooltips render into `<body>`, so a theme class on the app root does not reach them. Solution used: apply the theme/density classes to `<html>` from an effect. In the real app do it before first paint (inline script or in `main.tsx` before `render`) to avoid a flash.
3. **No attribute / data-attribute selectors.** RAC exposes state as `data-*` attributes and render props. Native pseudo-classes (`:hover`, `:focus-visible`) cover most cases; for `isSelected` / `isFocusVisible` use the render-prop form: `className={(s) => stylex.props(...).className ?? ''}`. A bit verbose, easy to wrap in helpers.
4. **Tokens are literals only.** `defineVars` values must be static; `defineVars` must live in a `*.stylex.ts` file and be named exports; no computed values. Fine for a token file, but derived tokens (e.g. hover shade) must be written out by hand (I wrote `rowHover`, `onAccentSoft` etc. explicitly per theme).
5. **Parent-state styling** (row hover tints cells) needs `stylex.defaultMarker()` + `stylex.when.ancestor(':hover', marker)`. Worked first time, but it is not discoverable.
6. **Structural pixel values are still literals** (widths 26/28/44/48, column widths 140/112/64/96, borders 1/2 px, the 24 px target size). Colours, fonts, space, radius and type sizes are all tokens (grep for `#hex`, `rgb(` and `font-family` outside `tokens.stylex.ts` / `themes.ts` returns nothing), but about 68 numeric size literals remain in components. Style guide should add `size` tokens (target 24, control heights, avatar/mark 26-28, switch 44x24, panel widths 320) before the real build.
7. **Cross-file composition is fine** (`ui.focusRing` shared fragment, shared `btn` variants) and class names are readable in dev (`Breakdown__s.adj`), which helps debugging. No runtime style injection in production.
8. **Type-only friction:** `stylex.props()` returns `{className, style}`; spreading it onto RAC components type-checks. React 18 `RefObject<T>` vs RAC refs needed `useRef<HTMLInputElement>(null)`.

### React Aria Components notes

- `Focusable` (needed so a plain value can open a tooltip on keyboard focus) warns unless the child has an interactive ARIA role; I used `role="button"` on the value span. It is not a real button: screen readers announce "button". Recommend wrapping this in one shared `PrecisionValue` (as done) and revisiting with a real a11y review.
- `Table` has no `colgroup`; column widths are set on `<th>`; works with `table-layout: fixed`.
- `FieldError` + `TextField isInvalid validationBehavior="aria"` gives correct `aria-invalid` / `aria-describedby` with our own validation state, no native browser bubbles.

## 8. Recommended approach for the real slices

**Table:** RAC `Table` (grid semantics, `aria-sort`, keyboard) with our own `sortDescriptor` state; sort/filter/pagination on the **server** (the API owns it) so the client only renders. Money cells: right-aligned, `font-variant-numeric: tabular-nums`, DM Mono, shared `PrecisionValue`. Add **TanStack Table only if** a slice needs column visibility/resizing, grouping or virtualization (out of MVP scope). Currency column stays a separate text column (as in the mockup); display uses `Intl.NumberFormat` with the API currency (the prototype uses pre-formatted strings because it is mock-only).

**Form:** RAC `Form` + `TextField`/`Select`/`Switch`, `validationBehavior="aria"`, one `validate(values)` function per form (add a schema library such as zod when the real API schemas exist; the regex rules in the prototype mirror the backend messages), errors visible after blur or submit, on submit focus the first invalid field (ref list) and show the `role="alert"` summary. Decimals stay strings; "at most 4 decimal places" is checked by regex, never by float parsing. Backend 422 errors should map onto the same per-field error slots.

**Pricing breakdown:** render the API waterfall as `<ol>` of tiles (one tile per step plus the Net tile); every figure is a string from the API; exact values come from the API too.

**Theming:** `tokens.stylex.ts` + `themes.ts` as in the prototype; classes on `<html>`; persist the choice in localStorage; honour `prefers-color-scheme` only as the first-visit default if the human wants it (spec says dark first).

## 9. Draft token list for `docs/design/style-guide.md` (not written yet)

- **Colour (semantic, per theme):** bg, surface, surfaceDisabled, border, divider, rowHover, text, textMuted, accent, onAccent, accentSoft, onAccentSoft, accentText, focusRing, errorBorder, errorText, errorBanner, onErrorBanner, badgeNeutralBg, badgeNeutralText, tooltipBg, tooltipText, panelShadow, colorScheme. Proposed addition: **borderControl** (see section 4). Likely additions for real slices: success / warning pairs (e.g. for approvals later), `overlay`.
- **Space:** s2 s3 s4 s5 s6 s8 s10 s12 s14 s16 s18 s20 s24 s36 (px-named).
- **Radius:** badge 8, row 10, control 12, tile 14, panel 18, brand 9, pill 999.
- **Font families:** Manrope (sans, 400-800), DM Mono (mono, 400/500); self-hosted via `@fontsource/*` latin subsets.
- **Type scale:** caps 11 (uppercase, +0.05em), small 12, body 13, tileValue 14, h3 16, h2 18, net 19, h1 22; weights 400/500/600/700/800; headings letter-spacing -0.02em.
- **Density (compact / comfortable):** rowHeight 32/42, headHeight 28/36, controlHeight 32/40, fieldHeight 36/44, fieldGap 12/16, cellSize 12/13, tilePadY 10/14, tilePadX 12/14.
- **Patterns to document:** panel (surface + panelShadow, radius 18), pill buttons (primary / secondary / surface chip), stepper nav, table (header caps 11 px, sorted = accentText + arrow, row divider, hover), badge (pill, Active / Inactive), money cell + `PrecisionValue`, breakdown tiles + Net tile, field (label above, 12 px radius, error = 2 px errorBorder + errorText message + banner summary), switch, select popover, empty state (dashed icon box, title, hint, CTA), focus ring (3 px bg gap + 2 px focusRing; inset outline inside tables), tooltip. Loading state is **not** in the spike: propose skeleton rows (`surfaceDisabled` blocks at row height) and a skeleton tile set.

## 10. For the human to check

- Side by side with the canvas: dark-compact vs the `GraphiteBlue` artboard.
- Light theme + comfortable density (`light-*.png`): intentional?
- Decide the **borderControl** question (section 4).
- Deviations 2, 3, 4 and 6 in section 3.
- Try it: `http://localhost:5174`, Tab through everything, sort headers with Enter, "Fill invalid example", Tab to the 7,124.94 value.
- Spot-check no hard-coded colours: `grep -rnE "#[0-9a-fA-F]{3,8}" spikes/001-design/stylex-aria/src` shows only `tokens.stylex.ts` and `themes.ts`.
