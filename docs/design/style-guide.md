# CPQ Style Guide: D2 "Graphite Blue"

Status: derived from approved design spike 001 (`docs/spikes/001-design-system.md`). Source prototype: `spikes/001-design/stylex-aria/` (reference only, never import from it).
Stack: **StyleX 0.19.x + React Aria Components (RAC) 1.22.x**. Look: dark first, Manrope + DM Mono, rounded panels, pill controls, blue accent, rose errors, numbered workflow stepper as top navigation.

## 1. Principles

1. **Original D2 Graphite Blue look.** No Tailwind/shadcn/Material/Ant defaults, no stock admin template.
2. **Dark first.** Light theme and comfortable density are derived variants, switched by theme classes only.
3. **Dense back-office.** Compact is the default (32 px rows). Numbers are right-aligned, DM Mono, `tabular-nums`.
4. **Accessible, WCAG 2.2 AA.** Keyboard everywhere, visible focus, 4.5:1 text, 3:1 non-text (incl. control borders), 24 px minimum target, axe 0 violations.
5. **Tokens only.** No hex/rgb, no font-family, no one-off px for colour, space, radius or type outside `tokens.stylex.ts` / `themes.ts`. Structural sizes also become tokens (section 3.8).
6. **Never compute money in the UI.** Format API strings with the string-only formatter `frontend/src/lib/money.ts` (4.6) and the API currency. Full-precision values come from the API and are shown on hover and focus.

## 2. Setup

### 2.1 Packages (versions used in the spike)

| Package | Version | Type |
|---|---|---|
| `@stylexjs/stylex` | ^0.19.2 | dep |
| `react-aria-components` | ^1.22.1 | dep |
| `@fontsource/manrope` | ^5.3.0 | dep |
| `@fontsource/dm-mono` | ^5.3.0 | dep |
| `@stylexjs/unplugin` | ^0.19.2 | dev |
| `@stylexjs/babel-plugin` | ^0.19.2 | dev |
| `vite` / `@vitejs/plugin-react` | ^8.3.8 / ^6.3.0 (spike); keep whatever `frontend/` already pins if it works | dev |
| `react` / `react-dom` | ^18.3.1 | dep |

### 2.2 Vite wiring

```ts
// frontend/vite.config.ts
import stylex from '@stylexjs/unplugin';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [stylex.vite(), react()],   // stylex BEFORE react
  // keep the existing /api proxy -> :8000
});
```

Dev-only CSS wiring (in `main.tsx`, after render). Do **not** `import 'virtual:stylex.css'`; the production build cannot resolve it. In `vite build` the plugin appends the CSS to the emitted CSS asset (needs at least one other CSS import, e.g. fonts/`global.css`).

```ts
if (import.meta.env.DEV) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/virtual:stylex.css';
  document.head.appendChild(link);
  void import('virtual:stylex:runtime');
}
```

Also add `declare module 'virtual:stylex:runtime';` in a `virtual.d.ts`.

### 2.3 Fonts (self-hosted, latin, no CDN)

Import in `main.tsx`: `@fontsource/manrope/latin-{400,500,600,700,800}.css` and `@fontsource/dm-mono/latin-{400,500}.css`.
`global.css` contains only resets: `body { margin: 0 } *, *::before, *::after { box-sizing: border-box }`.

### 2.4 Where tokens live

| File | Content |
|---|---|
| `frontend/src/design/tokens.stylex.ts` | `defineVars` groups: `color`, `space`, `radius`, `font`, `type`, `density`, `size` (new). Defaults = dark + compact. Only place with raw values besides `themes.ts`. |
| `frontend/src/design/themes.ts` | `lightTheme = createTheme(color, {...})`, `comfortableTheme = createTheme(density, {...})`. |
| `frontend/src/design/ui.ts` | Shared fragments: `focusRing`, `focusRingOn`, `focusRingInset`, `srOnly`, `mono`, `panel`, and the `btn` variants. |
| `frontend/src/components/` | `Button`, `ToggleChip`, `PrecisionValue`, `Money`, `Badge`, `Panel`, form field wrappers. |

StyleX rules: `defineVars` only in `*.stylex.ts` with named exports and static literals; derived values (hover tints etc.) are written out per theme; no attribute selectors (use RAC render props: `className={(s) => stylex.props(...).className ?? ''}`); parent-state styling via `stylex.defaultMarker()` + `stylex.when.ancestor(':hover', marker)`.

### 2.5 Theme and density classes on `<html>`

Popovers, listboxes and tooltips portal into `<body>`, so theme classes must be on `<html>`, not the app root.

```ts
const root = stylex.create({ root: { backgroundColor: color.bg, color: color.text, fontFamily: font.sans,
  fontSize: type.body, colorScheme: color.colorScheme } });
const { className } = stylex.props(root.root, theme === 'light' && lightTheme, density === 'comfortable' && comfortableTheme);
document.documentElement.className = className ?? '';
document.documentElement.dataset.theme = theme;      // for E2E / debugging
document.documentElement.dataset.density = density;
```

- Apply **before first paint** (inline script or in `main.tsx` before `render`) to avoid a flash.
- **Theme follows the OS until the user chooses** (decided in slice 002):
  - With no `cpq.theme` in `localStorage`, use `prefers-color-scheme` and follow changes to it live.
  - Write nothing to `localStorage` until the user presses the theme chip. From then on `cpq.theme` wins over the OS.
- **Density is compact by default** and never follows an OS setting. The user's choice is stored as `cpq.density`.
- An inline script in `index.html` sets `data-theme` / `data-density` before paint. StyleX theme classes have hashed names, so `main.tsx` applies them synchronously before `render`. The dark base is the token default.

## 3. Tokens

All values exact. "Default" column = dark theme / compact density.

### 3.1 Colour (semantic, per theme)

| Token | Dark | Light | Use |
|---|---|---|---|
| `bg` | `#0B1220` | `#EAF0F9` | page, input fill, breakdown tile fill |
| `surface` | `#141D30` | `#FFFFFF` | panels, popovers, nav pill |
| `surfaceDisabled` | `#18223A` | `#E8EDF5` | disabled / read-only field fill |
| `border` | `#27344F` | `#B7C4DA` | decorative panel/tile/popover borders |
| `borderControl` (new) | `#5E7396` | `#6E81A3` | **input, select, secondary-button outlines** (WCAG 1.4.11, 3.50 / 3.94 vs surface) |
| `divider` | `#1E2940` | `#E0E7F2` | row dividers, nav border, disabled-field border |
| `rowHover` | `#19253F` | `#EEF4FF` | row hover, option hover, button hover overlay |
| `text` | `#EEF3FB` | `#0F1B33` | body text |
| `textMuted` | `#A5B3CC` | `#465671` | secondary text, labels in tiles, placeholder |
| `accent` | `#6FA8FF` | `#2159D1` | primary button, current step, Net tile, switch on |
| `onAccent` | `#061430` | `#FFFFFF` | text/icons on `accent` |
| `accentSoft` | `#A8CBFF` | `#D5E4FF` | Active badge bg, success banner bg |
| `onAccentSoft` | `#061430` | `#0A2A66` | text on `accentSoft` |
| `accentText` | `#8FBBFF` | `#1A4FBE` | accent-coloured text on surface/bg (sorted header, adjustments, selected option) |
| `focusRing` | `#6FA8FF` | `#2159D1` | focus indicator |
| `errorBorder` | `#FF7A93` | `#C71F40` | invalid field border |
| `errorText` | `#FF9EB0` | `#B0173A` | inline error message |
| `errorBanner` | `#FFB3C1` | `#FFDCE3` | error summary bg |
| `onErrorBanner` | `#2A0A12` | `#5C0B1E` | text on `errorBanner` |
| `badgeNeutralBg` | `#27344F` | `#DCE4F1` | Inactive badge bg |
| `badgeNeutralText` | `#C9D3E6` | `#33425C` | Inactive badge text |
| `tooltipBg` | `#EEF3FB` | `#0F1B33` | tooltip bg (inverse of theme) |
| `tooltipText` | `#0B1220` | `#EEF3FB` | tooltip text |
| `overlay` (slice 006) | `rgba(2, 6, 14, 0.72)` | `rgba(15, 27, 51, 0.55)` | modal scrim behind a dialog (4.13) |
| `panelShadow` | `none` | `0 1px 2px rgba(15, 27, 51, 0.08), 0 6px 18px rgba(15, 27, 51, 0.06)` | panels, popovers |
| `colorScheme` | `dark` | `light` | `color-scheme` on root |

Use rules:
- Panel/tile/popover outlines: `border`. Row and nav dividers: `divider`. **Form control outlines (input, select trigger, search field, secondary and chip/surface button): `borderControl`.** Stepper "later" ring is decorative-with-text, keeps `border`.
- Never use `accent` as text colour on `surface`/`bg` in the light theme beyond what the pairs below allow; use `accentText`.
- Success / warning pairs are not defined yet (see section 6). `overlay` is the modal scrim (4.13); it is never used as a text or border colour.

Verified contrast pairs (dark / light), ratios from the spike:

| Pair | Req | Dark | Light |
|---|---|---|---|
| text on bg / on surface | 4.5 | 16.81 / 15.10 | 14.96 / 17.14 |
| textMuted on surface / bg | 4.5 | 7.95 / 8.84 | 7.42 / 6.48 |
| textMuted on rowHover / surfaceDisabled | 4.5 | 7.20 / 7.47 | 6.72 / 6.31 |
| onAccent on accent (buttons, current step, Net) | 4.5 | 7.58 | 6.15 |
| accentText on surface / on tile bg | 4.5 | 8.59 / 9.56 | 7.23 / 6.31 |
| onAccentSoft on accentSoft | 4.5 | 11.00 | 10.66 |
| badgeNeutralText on badgeNeutralBg | 4.5 | 8.25 | 7.91 |
| errorText on surface / bg | 4.5 | 8.63 / 9.60 | 6.93 / 6.05 |
| onErrorBanner on errorBanner | 4.5 | 10.84 | 10.91 |
| tooltipText on tooltipBg | 4.5 | 16.81 | 15.39 |
| focusRing vs bg / surface (non-text) | 3 | 7.78 / 6.99 | 5.37 / 6.15 |
| errorBorder vs surface (non-text) | 3 | 6.78 | 5.68 |
| accent fill vs surface (non-text) | 3 | 6.99 | 6.15 |
| borderControl vs surface (non-text) | 3 | 3.50 | 3.94 |
| dialog edge vs dimmed page (non-text, 4.13): dark = `borderControl` vs `bg` under `overlay`; light = `surface` vs `bg` under `overlay` | 3 | 4.14 | 4.27 |
| text on dialog `surface` (same pair as panels) | 4.5 | 15.10 | 17.14 |

`overlay` over `bg`: dark gives about `#050913` (the scrim is nearly black, so `surface` alone is only 1.18 against it; the dialog edge is therefore the 1px `borderControl` outline); light gives about `#727B8C`, where the white dialog is 4.27 against it. Ratios computed from the sRGB relative luminance of the composited colour.

Re-check any new pair before using it; add it to this table.

### 3.2 Typography

| Token | Value | Use |
|---|---|---|
| `font.sans` | `'Manrope', system-ui, sans-serif` | all UI text |
| `font.mono` | `'DM Mono', ui-monospace, monospace` | SKUs, money, numerals, step numbers, tooltips, currency codes |

| Token | Size | Typical use |
|---|---|---|
| `type.caps` | 11px | table headers (uppercase, +0.05em), tile labels (uppercase, +0.04em), badges, currency column, sub-labels |
| `type.small` | 12px | field labels, error messages, hints, tile reasons/adjustments, banners |
| `type.body` | 13px | base text, buttons, inputs, table cells |
| `type.tileValue` | 14px | breakdown step totals, count next to H1 |
| `type.h3` | 16px | panel/empty-state titles |
| `type.h2` | 18px | brand, form title |
| `type.net` | 19px | Net tile total |
| `type.h1` | 22px | page title |

| Weight token | Value | Use |
|---|---|---|
| `wRegular` | 400 | mono text |
| `wMedium` | 500 | names, mono numerals, sub-labels |
| `wSemi` | 600 | secondary buttons, chips, muted emphasis |
| `wBold` | 700 | labels, headers, primary buttons, badges |
| `wXBold` | 800 | headings, current step title |

Headings: letter-spacing `-0.02em` (H1/H2), `-0.01em` (H3). Line-height `1.15` in step labels, `1.4` in badges. Recommend adding `type.count: 14px` instead of the literal `'14px'` used for the table count.
Numbers: always `font-family: font.mono` + `font-variant-numeric: tabular-nums`; money right-aligned.
Cell font size follows density (`density.cellSize`: 12 / 13).

### 3.3 Spacing (px-named)

`s2` 2, `s3` 3, `s4` 4, `s5` 5, `s6` 6, `s8` 8, `s10` 10, `s12` 12, `s14` 14, `s16` 16, `s18` 18, `s20` 20, `s24` 24, `s36` 36.
Page: padding `s18` block / `s24` inline, gap `s18` between panels. Panel inner padding `s14`-`s18`. Table cell inline padding `s12`. Button inline padding `s16` (chip `s12`).

### 3.4 Radius

| Token | px | Use |
|---|---|---|
| `badge` | 8 | option items, tooltips, trigger focus shape |
| `row` | 10 | header cells |
| `control` | 12 | inputs, select, popover, banners |
| `tile` | 14 | breakdown tiles, empty-state icon box |
| `panel` | 18 | panels |
| `brand` | 9 | logo mark |
| `pill` | 999 | buttons, badges, search, stepper, switch |

### 3.5 Density (swap by `comfortableTheme` class)

| Token | Compact (default) | Comfortable | Use |
|---|---|---|---|
| `rowHeight` | 32px | 42px | table body rows/cells |
| `headHeight` | 28px | 36px | table header |
| `controlHeight` | 32px | 40px | toolbar buttons, search |
| `fieldHeight` | 36px | 44px | form inputs, selects, form buttons |
| `fieldGap` | 12px | 16px | gap between form fields |
| `cellSize` | 12px | 13px | mono cell font size |
| `tilePadY` / `tilePadX` | 10 / 12px | 14 / 14px | breakdown tile padding |

### 3.6 Shadows

Dark: none (panels are separated by surface vs bg). Light: `panelShadow` (see 3.1). Apply to panels and popovers only. No other shadows.

### 3.7 Focus ring

| Fragment | Value | Use |
|---|---|---|
| `focusRing` | `outline: 2px solid transparent` (keeps visibility in forced-colors) + on `:focus-visible` `box-shadow: 0 0 0 3px bg, 0 0 0 5px focusRing` | buttons, links, inputs, toggles, precision triggers |
| `focusRingOn` | same shadow, unconditional | RAC render-prop `isFocusVisible` (switch track) |
| `focusRingInset` | `outline: 2px solid focusRing; outline-offset: -2px` on `:focus-visible` | table headers, rows, cells (overflow-hidden containers) |

Every focusable element uses one of these. Never `outline: none` without a replacement.

### 3.8 Size tokens (new: replace structural pixel literals)

The spike left about 68 numeric literals. Add a `size` group to `tokens.stylex.ts` (static, not themed) and use it instead:

| Token | Value | Replaces |
|---|---|---|
| `size.target` | 24px | min target (precision trigger, tile value rows, switch height) |
| `size.border` | 1px | all hairline borders |
| `size.borderStrong` | 2px | invalid border, stepper ring, focus outline, connector lines |
| `size.brandMark` | 26px | logo mark |
| `size.stepNum` | 28px | stepper number circle |
| `size.switchTrack` | 44px (w) x 24px (h) | switch track |
| `size.switchThumb` | 18px | switch thumb |
| `size.iconBox` | 48px | empty-state icon box |
| `size.searchWidth` | 200px | toolbar search |
| `size.formPanel` | 320px | side form panel |
| `size.dialogWidth` (slice 006) | 400px | confirmation dialog width (4.13) |
| `size.currencyField` | 92px | currency select column |
| `size.listboxMax` | 240px | select list max height |
| `size.emptyTextMax` | 360px | empty-state text max width |
| `size.colSku` / `colCategory` / `colPrice` / `colCurrency` / `colStatus` | 140 / 112 / 112 / 64 / 96px | catalog table column widths (per-table widths may add their own) |
| `size.colCount` (slice 007) | 104px | right-aligned count column (Categories table, "Products") |
| `size.colDate` (slice 015) | 112px | `YYYY-MM-DD` date columns (Price books table, "Valid from" / "Valid to") |
| `size.colPriceWide` (slice 017) | 208px | money column that must show `100,000,000,000,000.00` untruncated (Prices table, "List price") |

## 4. Patterns

General: all interactive pieces are RAC components wrapped with StyleX (`{...stylex.props(...)}` spreads `className`; use the render-prop form for state). Every key element gets a stable `data-testid`.

### 4.1 Panel

`ui.panel`: `surface` bg, `radius.panel`, `panelShadow`. Heading `h1` (page) or `h2` (panel) with `aria-labelledby` on the `<section>`.

### 4.2 Workflow stepper (top navigation)

`<nav aria-label="CPQ workflow"><ol>` in a pill (`surface`, 1px `divider`, `radius.pill`). Steps: `01 Catalog`, `02 Price books`, `03 Pricing` (real routes via React Router `NavLink`, not `#hash`).

| State | Look | A11y |
|---|---|---|
| current | pill filled `accent`, text `onAccent`; number circle filled `onAccent` with `accent` digits; title 800; sub-label `onAccent` 600; connector after it = gradient `accent` to `border` | `aria-current="step"` on the link (NavLink sets `aria-current="page"`; override to `step`) |
| next | transparent; number circle ring 2px `accent`, digits `accentText`; title `text` | link |
| later | text `textMuted`; ring 2px `border`; connector dashed `border` | link |

- Number circles and connectors are `aria-hidden`; the link text carries the meaning.
- Sub-label shows live counts (e.g. "10 products", "6 price books", "2 errors"), singular for 1, on every route. While the count is loading it reads "Loading…", after a failed request "Unavailable". "Not available yet" is only for a step that has no screen.
- Do: keep all three steps focusable links with the shared focus ring. Don't: use colour alone for state (number + weight + fill also differ); don't hard-code step count in tokens.

### 4.3 Data table

RAC `Table` / `TableHeader` / `Column` / `TableBody` / `Row` / `Cell`.

- `table-layout: fixed`, `width: 100%`, `border-collapse: separate`, widths set on `<th>` (RAC has no `colgroup`).
- Header: caps 11px, 700, `textMuted` (hover `text`), height `density.headHeight`, `allowsSorting`, `focusRingInset`. Sorted column: `accentText` + arrow `↑`/`↓` (`aria-hidden`). RAC sets `aria-sort` on the `<th>` (verified `ascending`/`descending`, others `none`).
- Row: height `density.rowHeight` (32 compact / 42 comfortable); cells have top border `divider`; hover tints all cells with `rowHover` via marker/`when.ancestor`. Full-width hover, not rounded (rounding breaks table semantics).
- Cells: text `type.body`; SKU and numbers mono at `density.cellSize`; category `textMuted`; currency column is its own mono 11px `textMuted` text column.
- Money cells: right-aligned header and cell (`textAlign: right`), mono, `tabular-nums`, via `Money` / `PrecisionValue` (4.6).
- Truncation: `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`; a truncated name gets `title` as a convenience only (names are not money, so `title` is fine there).
- Sorting, filtering and pagination are **server-side** (API owns it); the table keeps `sortDescriptor` state and sends it as query params. Never parse formatted money to sort in the client.
- Keyboard: grid pattern. The table is one Tab stop; arrow keys move between cells; Tab leaves. Precision tooltips inside cells are reached by arrows. Enter/Space on a header sorts.
- Empty state (`renderEmptyState`): dashed 48 px icon box (`border`, `radius.tile`, `accentText` glyph), title (h3, 800), one sentence in `textMuted`, a CTA. Two variants: "no data yet" (primary "+ New ...") and "no search results" (echo the query, "Clear search" secondary). `data-testid="empty-state"`.
- Loading: skeleton rows (see 4.10). Error: see 4.11.
- Variant: **fixed-order list with row action** (Categories, slice 007). No sorting: the order column keeps a static `↑` (`aria-hidden`) and `aria-sort="ascending"`. A row opens its edit panel on click or Enter (`onRowAction`; the grid stays one Tab stop). The row being edited is marked three ways, never by colour alone: `rowHover` tint on every cell, an inset `s3` accent bar on the first cell with a bold name, and `aria-current="true"` on the `<tr>`. Count columns: header and cell `textAlign: right`, mono, `tabular-nums`, width `size.colCount`.
- Variant: **fixed-order lists without sorting** (Price books, slice 015; Prices of a price book, slice 017). Same static `↑` and `aria-sort="ascending"`; no selection, no link. Prices rows open the "Edit price" panel on click or Enter (slice 019), also when the click lands on a precision value; the edited row is marked as above, by price id. Price books rows open the detail page on click or Enter (`onRowAction`, slice 017); if the create panel has unsaved input, ask "Discard the new price book?" first (4.13). The grid stays one Tab stop (after the toolbar button). Date columns: left-aligned, mono, `tabular-nums`, `density.cellSize`, width `size.colDate`; a missing end date reads "Open-ended" in `textMuted`, `font.sans`. A computed state without its own badge tokens (price-book validity) is plain text. An empty list with no way to create yet has no CTA; once the screen can create (slice 016), the empty state gets the primary "+ New ..." button, which opens the same panel as the toolbar button.
- **Table beside a side panel** (Products, Categories, Price books, the prices of a price book): `pg.layout` / `pg.tableCol` (`features/catalog/pageStyles.ts`). The layout is a wrapping flex row, `gap space.s18`; the table column grows and shrinks (`min-width: 0`, basis 1.5 x `size.formPanel`) and the panel keeps `size.formPanel`. Fixed-width columns stay, the Name column takes what is left and truncates; when both do not fit, the panel wraps under the table instead of scrolling the page sideways.
- Do: columns in this order: identifier, name, attributes, money, currency, status. Don't: centre numbers, use proportional figures, or let a table scroll the page horizontally at 1280 px.

### 4.4 Status badges

Pill, `type.caps` 700, padding `s2` x `s10`, line-height 1.4. Always **text + colour** (never colour alone).

| Status | Look |
|---|---|
| Active | `accentSoft` bg, `onAccentSoft` text, label "Active" |
| Inactive | `badgeNeutralBg` bg, `badgeNeutralText` text, label "Inactive" |

New statuses need new token pairs with a verified contrast ratio first. Price-book validity (Current / Upcoming / Expired) is therefore plain text, not a badge (slice 015).

### 4.5 Buttons

RAC `Button` wrapped as `<Button variant size>`; always pill (`radius.pill`), 1px border, `Manrope`, `type.body`, `cursor: pointer`, `ui.focusRing`.

| Variant | Fill | Text | Border | Hover |
|---|---|---|---|---|
| `primary` | `accent` | `onAccent`, 700 | `accent` | `filter: brightness(1.08)` |
| `secondary` | transparent | `text`, 600 | **`borderControl`** | `rowHover` overlay (gradient) |
| `surface` (chip) | `surface` | `text` | **`borderControl`** | `rowHover` overlay |
| pressed chip (`ToggleChip` selected) | `surface` | `accentText` | `accent` | |
| ghost (new, for low-emphasis actions) | transparent | `accentText`, 600 | transparent | `rowHover` overlay |

| Size | Height | Padding | Use |
|---|---|---|---|
| `toolbar` | `density.controlHeight` | `s16` | table toolbar |
| `field` | `density.fieldHeight` | `s16` | form footers |
| `chip` | auto | `s6` x `s12`, `type.small` 600 | header toggles |

- One primary per view area. Destructive actions are not in MVP scope (deactivate, never delete).
- Icon-only or glyph-only buttons need `aria-label`; decorative glyphs are `aria-hidden`.
- Disabled: use RAC `isDisabled`; render with `textMuted` text on `surfaceDisabled`, no hover (not exercised in the spike, verify contrast when first used).

### 4.6 Money and precision display

Rules (CLAUDE.md domain rule):
- Show money with the currency's minor units: 2 decimals (USD/EUR/GBP...), **0 for JPY**. `n` is the currency's `minor_units` from `GET /api/currencies` (the same DB rows the pricing engine rounds with), never `Intl` `resolvedOptions()`. Format the API string with the string-only formatter `frontend/src/lib/money.ts` (`formatMoney(exact, n)`: half-up, `en-US` grouping; `formatExact(exact)` for the tooltip; `hasHiddenPrecision(exact, n)` for the marker). The currency code is shown in its own column or after the value, never assumed. (Spike 014, decided 2026-12-17.)
- No float math and no `Intl` for money: no `Number()`, `parseFloat` or `Intl.NumberFormat` in app code. `Intl.NumberFormat` with a string input is used only as a test oracle in Vitest (Node).
- Right-aligned, DM Mono, `tabular-nums`.
- **Hidden-precision marker:** when the exact (full-precision) value differs from what is displayed, the value gets a dotted underline (`text-decoration: underline dotted; text-underline-offset: 3px`) and `cursor: help`. Values whose display equals the exact value carry no marker. Pages with markers show the hint "Dotted underline: hover or focus for the exact value".
- **Tooltip on hover AND keyboard focus, never `title`-only:** use the shared `PrecisionValue` (RAC `TooltipTrigger delay=0 closeDelay=0` + `Focusable`). Tooltip text: `{exact} {currency} exact`, mono 11px, `tooltipBg`/`tooltipText`, `radius.badge`, offset 8. Closes on Escape. The same text is also in a visually-hidden span inside the trigger (`, exact value {exact} {currency}`) so screen readers do not wait for the tooltip.
- Trigger: `min-height: 24px` (WCAG 2.5.8), `ui.focusRing`.
- Known RAC caveat: `Focusable` warns unless the child has an interactive role, so the span carries `role="button"`. Screen readers announce "button" although it only reveals text. Keep it inside the single `PrecisionValue` component so it can be fixed in one place (see section 6).
- Test hook: `data-testid="precision-trigger"`.
- Inside tables, precision values are reached with arrow keys (grid), not Tab.
- Exact values come from the API (never computed in the browser).

### 4.7 Price breakdown (waterfall)

Render the API breakdown as an `<ol aria-label="Price waterfall steps">` of tiles, one per step, then the Net tile. `data-testid="breakdown"` on the panel, `step-<slug>` per tile, `step-net` for Net.

| Element | Style |
|---|---|
| Tile | `bg` fill, 1px `border`, `radius.tile`, padding `density.tilePad*`, column flex, gap `s4`, equal flex-grow |
| Label | caps 11px, 700, uppercase, +0.04em, `textMuted` |
| Reason | `type.small`, `textMuted` (the adjustment reason from the API) |
| Adjustment amount | mono, `type.small`, `accentText`, min-height 24 |
| Running total | mono, `type.tileValue`, 500, min-height 24 |
| Net tile | `accent` fill + border, `onAccent` text, flex-grow 1.25, per-unit line "x / unit", total `type.net` 19px with currency code |

- Panel header: "Price breakdown" h2 + context (SKU x qty) + hint line.
- Every value passes through `PrecisionValue` when its exact value differs.
- Do: show every step the API returns, in order, with its reason. Don't: sum, round or reorder in the browser; don't drop zero-adjustment steps unless the API omits them.
- Narrow widths: tiles may wrap/scroll; keep the order (to be validated, see section 6).

### 4.8 Forms

RAC `Form` (`validationBehavior="aria"`) + `TextField` / `Select` / `Switch`, our own state + one `validate(values)` function per form (add zod when real API schemas exist).

- Field: label above (`type.small`, 700, `text`), input below, error below that; gap `s5`; fields separated by `density.fieldGap`.
- Input: height `density.fieldHeight`, `bg` fill, 1px **`borderControl`** border, `radius.control`, `s12` padding, `type.body`; mono + right-aligned for decimals and SKUs; `ui.focusRing`.
- Required: label suffix ` *` plus `isRequired`.
- Invalid: `isInvalid`, 2px `errorBorder`, inline message `FieldError` in `type.small` `errorText` (linked via `aria-describedby`, `aria-invalid` set by RAC). Message names the rule ("At most 4 decimal places").
- When errors show: after blur of that field, or after a submit attempt.
- On submit with errors: focus the **first invalid field** (keep a ref list in field order) and show the summary banner `role="alert"`: `errorBanner` bg, `onErrorBanner` text, `type.small` 600, `radius.control`, "3 fields need fixing". Success: `role="status"` banner on `accentSoft`/`onAccentSoft`.
- **Fixed value in an edit panel** (slice 019, Edit price: Product, Currency): something that can never change there is plain text, not a disabled input. A `<dl>`, label (`dt`) as a field label, value (`dd`) in `type.body` `text` below it, gap `s5`, no box; the value wraps (`overflow-wrap: anywhere`), never truncates.
- **Editing the page's own record** (slice 021, Edit price book): a secondary "Edit details" button in the detail header, left of the page's primary action, opens the usual side panel as a route (`/:id/edit`) beside the table. One side panel at a time: opening another drops unsaved input without asking, and the header buttons and rows are ignored while a request runs. The header title wraps (`overflow-wrap: anywhere`) so a long name never pushes the buttons out. Fields shared with the create form live in one component (`PriceBookFields`).
- Disabled / read-only: `surfaceDisabled` fill, `divider` border, `textMuted` text and label; use RAC `isDisabled` (or `isReadOnly` for focusable read-only values).
- **Date text field** (slice 016): `components/form/DateTextField.tsx`, a plain RAC `TextField`, not a date picker. Input in `font.mono` with `tabular-nums`, left-aligned, `inputMode="numeric"`, placeholder `YYYY-MM-DD` in `textMuted`. The value stays the typed string; surrounding spaces are trimmed to validate and send, and an empty optional date is sent as `null`. Check it with `isIsoDate` (`components/form/dateRules.ts`: exactly `YYYY-MM-DD`, ASCII digits, a real day from year 0001 to 9999), never with `Date`. Message: "Enter a date as YYYY-MM-DD". Test ids `field-<name>` (e.g. `field-valid-from`).
- **Rules across two fields** (an end date not before its start date): the error belongs to the second field, shows only when both values are valid on their own and the second field has been visited or Save pressed, and is derived from both values so that correcting either one updates it. Exception (slice 021): when only the first date was sent, the API reports the conflict on it ("Valid from must be on or before valid to"); that message shows under the first field, and the derived one stays hidden meanwhile.
- **Decimals are strings.** Keep `price` etc. as `string` in state and API types; validate with a regex using `[0-9]`, never `\d` (price rules: `features/priceBooks/priceRules.ts`, slice 018), never `parseFloat`. Use `inputMode="decimal"`, not `type="number"`.
- **Price field with its currency** (slice 018, `features/priceBooks/PriceField.tsx`): the decimal input (mono, right-aligned) takes the row, and the chosen currency code follows it in mono `type.caps` `textMuted` (gap `s8`); the code is part of the input's description. No code until a currency is chosen.
- **Select filled by the API** (slice 018, `components/form/SelectField.tsx`): placeholder while loading ("Loading products…") or "Unavailable", with a notice below; a failed request shows its sentence and a "Retry" chip (`role="alert"`); an empty answer says why nothing can be saved. Test ids `field-<name>`, `-trigger`, `-option-<key>`, `-loading`, `-load-error`, `-retry`, `-empty`.
- **422 mapping:** map FastAPI `detail[].loc` (last element = field name) to the same per-field error slots (`errors[field] = msg`), show the banner, focus the first invalid field. Unmapped errors go in the banner text. Never swallow a 422.
- Select: RAC `Select` + `Popover` + `ListBox`; trigger styled like an input (with `▾` glyph, `aria-hidden`); popover `surface`, 1px `border`, `radius.control`, `panelShadow`, `min-width: var(--trigger-width)`; option hover/focus `rowHover`, selected `accentText` 700.
- Switch: RAC `Switch` (native `role=switch`); track 44x24 pill; on = `accent` fill, thumb `onAccent`; off = `bg` fill, 1px `textMuted` border (use `borderControl` once tokenised), thumb `textMuted`; focus = `focusRingOn` on the track when `isFocusVisible`.
- Actions row: right-aligned, secondary "Cancel" then primary "Save", size `field`. Edit panels with a status action (categories, products, prices, price books) split it: the secondary "Deactivate" / "Reactivate" on the left (`data-testid` `deactivate` / `reactivate`, never destructive-styled), the Cancel + Save group (`form-actions-main`) on the right. Deactivating a product, a price or a price book asks for confirmation (4.13); reactivating does not. Products, prices and price books render this footer with `components/form/StatusFormActions.tsx`. A status change locks the panel like a save (and the page ignores row clicks), saves nothing typed, clears the previous success banner and form error, and then focuses the status button. For prices and price books it also clears the "N fields need fixing" line (field messages stay); products keep that line.
- Test ids: `field-<name>`, `field-<name>-error`, `error-banner`, `saved-banner`, `form-save`, `form-cancel`.
- **Shared form kit** (`components/form/`, used by the product, category and price-book forms; the product edit form of slice 005 builds on it): `DateTextField` and `dateRules` (date text fields), `FormPanel` (panel shell, title, one always-mounted `role="status"` region, error banner, Escape to close), `NameField`, `useDeferredBlur` (blur errors wait until the pointer is released), `useFailureFocus` (focus returns to the first invalid field or where the user was), `nameRules`, `serverIssues` (409/422 mapping, "N fields need fixing"). Behaviour every form keeps: fields read-only and Cancel/Escape disabled while a request is pending, no double submit, `networkMode: 'always'` on mutations, the banner clears when the next action starts, a server error clears when its field is edited. Server errors come in two shapes: `detail[]` (fields) and a string `detail` (wrong state, not found), shown in the banner.

### 4.9 Toggles (theme, density)

Header chips (`Button variant=surface size=chip`, or `ToggleChip` for stateful on/off). They show the *current* state ("Dark", "Compact") and have an `aria-label` that names the action ("Theme: dark. Switch to light"). Glyphs are `aria-hidden`. Test ids `toggle-theme`, `toggle-density`. Choice persisted in `localStorage`, applied to `<html>` (2.5).

### 4.10 Loading states (proposed, not in the spike)

- Table: render the header and N skeleton rows at `density.rowHeight`; blocks use `surfaceDisabled` with `radius.badge`, optional low-motion pulse that honours `prefers-reduced-motion`. Wrap with `aria-busy="true"` and a visually-hidden `role="status"` "Loading products".
- Breakdown: same tile layout with skeleton blocks.
- Buttons that submit: keep the label, set `isDisabled` while pending (no spinner required).
- `data-testid="loading"` on the skeleton container.

### 4.11 Error states (proposed, not in the spike)

- Page/section load failure: panel with the empty-state layout, title "Could not load products", the API message in `textMuted`, a "Retry" secondary button (`refetch`), `role="alert"`. Colour is `errorText` on the title only; never rely on colour alone.
- Inline/field errors: 4.8. Network or 5xx on submit: error banner (4.8) with the message.
- `data-testid="error-state"`.

### 4.12 Section nav

Secondary navigation inside one workflow step (slice 007: Catalog has "Products" and "Categories"). It sits above the H1 on every route of that step, outside the panel.

- `<nav aria-label="Catalog sections">` holding React Router `Link`s (not buttons). Component: `components/SectionNav.tsx`.
- Look: `surface` chip (4.5: `btn.base` + `btn.surface`, `s6` x `s12`, `type.small` 600, `size.target` min height, `borderControl` outline, pill). The current link takes the pressed-chip look (`accent` border, `accentText`) and weight 700, so it differs by more than colour.
- Current link: `aria-current="page"` on exactly one link. Decide "current" from the route group (Products is current on `/catalog`, `/catalog/new` and a future `/catalog/:id/edit`; Categories on everything under `/catalog/categories`), never from a bare prefix match, or "Products" would stay current on the Categories screens.
- Links go to the section root and carry no query state: coming back to Products starts with the default search, sort and filter (Back restores the previous state, because that state lives in the URL).
- Focus: `ui.focusRing`. Tab order: stepper, header toggles, section nav, page toolbar, table.
- Test ids: `catalog-nav`, `nav-products`, `nav-categories`.
- Do: use it for 2-4 sibling screens of one step. Don't: use it as a second stepper, or for in-page tabs that switch content without a route.

### 4.13 Confirmation dialog

For a reversible but consequential action (slice 006: deactivating a product; slice 020: deactivating a price, "Deactivate the USD price of SRV-R740-01?"; slice 022: deactivating a price book, "Deactivate price book Standard?"). Component: `components/ConfirmDialog.tsx`.

- RAC `ModalOverlay` + `Modal` + `Dialog` with `role="alertdialog"`, `aria-labelledby` its H2 and `aria-describedby` the sentence. `isDismissable={false}`: the scrim does nothing; Escape and "Cancel" both cancel. RAC traps focus and restores it to the opener when the dialog closes.
- Scrim: `overlay` token, fixed, full viewport, content centred. Dialog: `ui.panel` look (4.1: `surface`, `radius.panel`, `panelShadow`) plus a 1px `borderControl` outline so its edge reads against the scrim in the dark theme (contrast in 3.1). Width `size.dialogWidth` (400px), at most the viewport minus `space.s24`. Padding `s20`, gap `s12`.
- Content: H2 `type.h2` 800 (title names the thing: "Deactivate SRV-R740-01?"), one sentence in `textMuted` `type.body` saying the consequence and how to undo it. No icon, no red.
- Buttons, right-aligned, size `field`: "Cancel" secondary with `autoFocus` (the safe choice takes focus), then the action as `primary` named after the action ("Deactivate", not "OK"). Focus ring as everywhere (`ui.focusRing`).
- The safe button's label is configurable (`cancelLabel`, default "Cancel"). Use the default when the question is "do this action?"; name it after what the user keeps when the question is "lose this work?". Slice 024: clicking a product row while the New product panel has unsaved input asks "Discard the new product?" with "What you typed has not been saved and will be lost.", safe button "Keep editing" (focused, closes the dialog and returns focus to the clicked row), action "Discard". Slice 025: the same question for the Edit product panel when it has something to save (the rule that enables "Save"): "Discard your changes to SRV-R740-01?" (the stored SKU) with "What you changed has not been saved and will be lost.". In both panels the click is ignored while a save or status change is running, and clicking the row being edited does nothing. Same test ids; no new tokens. Use this form for any "leaving would lose typed input" prompt: title names the thing, sentence says it will be lost, safe button says "Keep editing".
- Reserve it for actions that change what users see; reversible ones with no wider effect (reactivate) act at once.
- Test ids: `confirm-overlay`, `confirm-dialog`, `confirm-title`, `confirm-text`, `confirm-actions`, `confirm-cancel`, `confirm-ok`.
- After the action succeeds the opener (now with the other label) receives focus, because the pending button was disabled when RAC tried to restore it.
- Do: one confirmation per action, title with the identifier. Don't: dismiss on scrim click, stack dialogs, use it for errors (those use the `role="alert"` banner, 4.8).

## 5. Accessibility checklist (per screen)

Run for every new screen, in both themes and both densities; record results in the slice's UAT file.

| # | Check | How |
|---|---|---|
| 1 | Every control is reachable and operable with the keyboard only; logical Tab order; no keyboard trap | Tab / Shift+Tab / arrows / Enter / Space / Esc |
| 2 | Focus indicator is visible on every tab stop (ring or inset outline), also in forced-colors | visual + script over all tab stops |
| 3 | Text contrast 4.5:1 (3:1 for 19 px+ bold or large), non-text 3:1 (borders of inputs = `borderControl`, focus ring, accent fills) | use only the pairs in 3.1; add new pairs with ratios |
| 4 | axe-core (tags wcag2a, wcag2aa, wcag21a/aa, wcag22aa, best-practice): **0 violations** in dark/compact, dark/comfortable, light/compact, light/comfortable, plus error and empty states | `vitest-axe` in `npm run test`, plus a manual axe DevTools browser check (Playwright E2E is standalone QA) |
| 5 | Targets at least 24x24 px (precision triggers, tile values, switch) | axe `target-size` |
| 6 | One `h1` per page, headings in order; sections labelled (`aria-labelledby`) | DOM read |
| 7 | Tables: `aria-label`, sortable headers with `aria-sort`, row header column set (`isRowHeader`) | DOM read |
| 8 | Forms: every input has a visible label; errors are linked (`aria-describedby`), `aria-invalid`; submit failure focuses the first invalid field and announces the banner (`role="alert"`) | manual |
| 9 | Hidden precision: tooltip opens on hover and on keyboard focus, closes on Escape, text also exposed to AT | manual |
| 10 | Status never conveyed by colour alone (badge text, step number/weight, sort arrow + `aria-sort`) | visual |
| 11 | Stepper: `aria-current="step"` on the current link; decorative parts `aria-hidden` | DOM read |
| 12 | Loading uses `aria-busy` + status text; errors use `role="alert"` | manual |
| 13 | Respects `prefers-reduced-motion` (no required animation) | manual |
| 14 | Screen reader pass (NVDA/VoiceOver) done on at least the catalog, form and breakdown screens | manual (not yet done in the spike) |

## 6. Known limitations / open items (from the spike)

1. **`role="button"` on `PrecisionValue`** is a RAC `Focusable` workaround; screen readers announce "button". Needs a real a11y/screen-reader review; keep it in one component.
2. **Grid tooltips:** precision values inside the table are reached with arrow keys, not Tab (standard grid pattern); document in UAT.
3. **First hover in Playwright** did not open a tooltip, the second did (RAC appears to wait for a real pointer move). E2E tests should move the mouse first or use focus. Not verified in a real browser.
4. **Structural pixel literals** (about 68 in the spike) must become `size` tokens (3.8) before the real build.
5. **StyleX friction:** manual dev CSS wiring (2.2); theme classes must be on `<html>` (2.5); no attribute selectors (use RAC render props); tokens are static literals so derived shades are written out per theme; parent-state needs `defaultMarker` + `when.ancestor`.
6. **Light-theme and comfortable density are derived**, so keep an eye on them for each new component; the switch off-state border uses `textMuted` (should move to `borderControl`).
7. **Deviations from the artboard accepted at approval:** page grows with content (not a fixed frame); full-width row hover (not rounded); RAC `Select` popover (new design, not in the mockup); `Switch` instead of an `aria-pressed` button; dotted underline only where precision is hidden; 24 px minimum on value rows.
8. **Modal scrim designed in slice 006 (4.13).** **Not designed yet:** loading and error states (4.10 / 4.11 are proposals), success/warning colour pairs, disabled-button contrast, narrow/mobile layout (spike verified 1280 px wide), pagination control, toast pattern, `ghost` button visuals.
9. **Bundle:** about 140 kB gzip JS (mostly `react-aria-components`), CSS about 4 kB gzip, fonts about 100 kB. No size budget applies. Import RAC components by name so they tree-shake.
10. **Spike prototype used pre-formatted strings** and local sort; the real app formats API values with the string-only formatter `frontend/src/lib/money.ts` (minor units from `GET /api/currencies`; spike 014) and sorts on the server.
11. **TanStack Table** is not needed for MVP; consider only for column visibility/resizing, grouping or virtualization.
12. **Spike used Vite 8 / TypeScript 7** (works with StyleX unplugin); if `frontend/` pins different versions, re-verify the StyleX plugin order and the `virtual:stylex:runtime` wiring.
