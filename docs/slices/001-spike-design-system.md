---
id: 001
type: spike
epic: Design system
title: "Spike: Implement the chosen D2 Graphite Blue look in StyleX + React Aria and lock the design tokens"
status: committed
approved_on: 2026-11-23
timebox: 1 day (8h)
jira: PLAY-49
jira_epic: PLAY-48
---

## Background: what's already decided

The human compared four static mockups on the design canvas (https://claude.ai/artifact/P6eVGsyo9TbWKFKHX2JdxP) and chose **direction D, recoloured to a blue scale: "D2 · Graphite Blue"** (artboard `GraphiteBlue`). The **visual direction is decided** and is not re-explored in this spike.

The D2 look:
- **Feel:** bold and friendly. Rounded panels (18 px), pill-shaped buttons and nav, inputs at 12 px radius, and the breakdown laid out as a row of tiles with a highlighted Net tile.
- **Type:** Manrope (UI, 400–800) + DM Mono (SKUs and numbers), both self-hosted (OFL).
- **Dark palette (primary):**

  | Role | Hex |
  |---|---|
  | Background | `#0B1220` |
  | Surface | `#141D30` |
  | Disabled surface | `#18223A` |
  | Border | `#27344F` |
  | Row divider | `#1E2940` |
  | Text | `#EEF3FB` |
  | Muted text | `#A5B3CC` |
  | Accent (primary) | `#6FA8FF` |
  | Text on accent | `#061430` |
  | Accent soft (badge) | `#A8CBFF` |
  | Accent text | `#8FBBFF` |
  | Error border | `#FF7A93` |
  | Error text | `#FF9EB0` |
  | Error banner | `#FFB3C1`, with text `#2A0A12` |

  Error stays rose, so it's never confused with the blue accent.
- **Earlier decisions still apply:**
  - dark first, with light from the same tokens
  - a Compact (~32 px rows, the default) / Comfortable (40–44 px) toggle
  - 2 decimals (0 for JPY), with the exact value on hover **and** focus
  - AA contrast
  - free hand on brand
  - no bundle limit

## Question to answer

1. Can the D2 look be built **faithfully, accessibly and maintainably** in **StyleX + React Aria Components**, with every colour, radius, space and font coming from tokens?
2. What do the **light theme** and the **comfortable density** look like, derived from the same tokens? These were never drawn.
3. What are the final tokens and component patterns the real `frontend/` will use (`docs/design/style-guide.md`)?

## Why it blocks the slices

Every catalog and pricing story with a screen will list `depends_on: [001]`. frontend-dev can't follow CLAUDE.md "Look & feel" until the framework and tokens exist. Backend-only slices don't depend on it.

## Stack to evaluate

- **Primary: StyleX + React Aria Components** (+ TanStack Table for table logic if React Aria's Table isn't enough). StyleX was the pairing shown for direction D; React Aria gives sorting with `aria-sort`, accessible form validation and tooltips that also open on focus.
- **Fallback, used only if StyleX's Vite integration isn't working after about 1h:** Panda CSS + Ark UI. Record why StyleX was dropped.
- Not re-evaluated: Mantine, vanilla-extract, Tailwind/shadcn, MUI or Ant Design.

## Reference screen

Rebuild the `GraphiteBlue` artboard as **one working page**: same layout, data and copy. It has 10 products, the "New product" form with the "fill invalid example" state, and the tile breakdown for UPS-3KVA-RM × 6 = 6,768.70 USD. On top of the mockup, it adds:
- **Working toggles:** Dark ↔ Light and Compact ↔ Comfortable, switching tokens with no hard-coded values.
- **Working sort** on every column, with `aria-sort`.
- **A precision tooltip** that opens on hover and on keyboard focus (7,124.94 → 7,124.9430 USD).
- **Form validation:** inline errors on blur and on submit, with focus moving to the first invalid field.
- **The empty-state** toggle for the table.

The data is mock only, with no backend, router or tests, the same as the original spec.

## Expected output

1. **Prototype:** `spikes/001-design/stylex-aria/` (or `panda-ark/` if the fallback was used). Vite + React 18 + TS, run with `npm install ; npm run dev` on port **5174**.
2. **Screenshots** in `docs/spikes/001-design-system/`: dark-compact, dark-comfortable, light-compact and light-comfortable, plus the form error state and the tooltip open.
3. **Findings:** `docs/spikes/001-design-system.md`. It covers:
   - how faithful the result is to the mockup, with any deviations
   - the light-theme palette with its hex values, and the AA contrast checks for both themes
   - the axe result and keyboard notes
   - the `vite build` size
   - what was painful in StyleX
   - the chosen table and form approach for the real slices
4. **On approval:**
   - `docs/design/style-guide.md`: the token table, type scale, density tokens, and patterns for table, form, badge, money, breakdown tiles, and empty, error and loading states
   - the CLAUDE.md "Look & feel" + Stack row decision record, proposed by the orchestrating session and approved by the human

Status flow (spike): `draft` → `spec-approved` → `in-progress` → `awaiting-review` → `uat-approved` → `committed`. There is no QA step.

## Validation checklist for the human (review gate)

- [ ] The prototype runs on :5174 and looks like the `GraphiteBlue` artboard (side by side with the canvas).
- [ ] Light theme and comfortable density look intentional, not like an automatic inversion.
- [ ] Keyboard only: you can reach sorting, form, toggles and tooltip. Focus is always visible.
- [ ] AA contrast is documented for both themes (text, badges, focus ring, error text).
- [ ] No hard-coded colour, space or font values outside the tokens file (spot-check the source).
- [ ] The style guide is complete enough for frontend-dev to build the catalog screens from it.

## Out of scope

- Re-exploring visual directions or other frameworks (except the fallback rule).
- Real API, routing, auth, production `frontend/` scaffold, test suites, pricing maths in the browser.
- Pagination, column resizing, selection, mobile layouts below 1280 px, logo or brand work.

## Decisions (by the human)

1. **Direction:** D2 · Graphite Blue (direction D in a blue scale), chosen from the canvas mockups on 2026-11-22.
2. **Spike shrunk:** one stack (StyleX + React Aria) instead of four, 1 day instead of 2.
3. Brand free hand · dark primary · density toggle · 2-decimal display with exact value on hover/focus · no bundle limit (all carried over from the original spec).

4. **Stack:** StyleX + React Aria as primary, with Panda CSS + Ark UI as the fallback (approved 2026-11-22).
5. **Top navigation:** a numbered 3-step workflow stepper (Catalog → Price books → Pricing) with per-step status, as on the `GraphiteBlue` artboard. It is not tabs.

## Open questions

None.
