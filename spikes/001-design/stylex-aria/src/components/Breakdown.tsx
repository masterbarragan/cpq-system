import * as stylex from '@stylexjs/stylex';
import { CURRENCY, NET, STEPS } from '../data';
import { color, density, radius, space, type } from '../tokens.stylex';
import { PrecisionValue } from './PrecisionValue';
import { ui } from './ui';

const s = stylex.create({
  panel: { paddingBlock: space.s14, paddingInline: space.s16 },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space.s12, gap: space.s12 },
  h2: { margin: 0, fontSize: type.h3, fontWeight: type.wXBold, letterSpacing: '-0.01em' },
  sub: { color: color.textMuted, fontWeight: type.wSemi, fontSize: type.body },
  hint: { color: color.textMuted, fontSize: type.small },
  tiles: { display: 'flex', alignItems: 'stretch', gap: space.s8, listStyle: 'none', margin: 0, padding: 0 },
  tile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    backgroundColor: color.bg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: color.border,
    borderRadius: radius.tile,
    paddingBlock: density.tilePadY,
    paddingInline: density.tilePadX,
    display: 'flex',
    flexDirection: 'column',
    gap: space.s4,
  },
  net: { flexGrow: 1.25, backgroundColor: color.accent, borderColor: color.accent, color: color.onAccent },
  label: { fontSize: type.caps, fontWeight: type.wBold, color: color.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' },
  netLabel: { color: color.onAccent, fontWeight: type.wXBold },
  reason: { fontSize: type.small, color: color.textMuted },
  netReason: { color: color.onAccent, fontWeight: type.wSemi },
  adj: { fontSize: type.small, color: color.accentText, minHeight: 24, display: 'flex', alignItems: 'center' },
  total: { fontSize: type.tileValue, fontWeight: type.wMedium, minHeight: 24, display: 'flex', alignItems: 'center' },
  netTotal: { fontSize: type.net, fontWeight: type.wMedium, display: 'flex', alignItems: 'center' },
  grow: { flexGrow: 1 },
});

/** Renders the API-provided waterfall. No arithmetic: every figure is a string from the backend. */
export function Breakdown() {
  return (
    <section aria-labelledby="breakdown-title" data-testid="breakdown" {...stylex.props(ui.panel, s.panel)}>
      <div {...stylex.props(s.head)}>
        <h2 id="breakdown-title" {...stylex.props(s.h2)}>
          Price breakdown <span {...stylex.props(s.sub)}>{'·'} UPS-3KVA-RM {'×'} 6</span>
        </h2>
        <span {...stylex.props(s.hint)}>dotted underline = hover or focus for exact value</span>
      </div>
      <ol aria-label="Price waterfall steps" {...stylex.props(s.tiles)}>
        {STEPS.map((step) => (
          <li key={step.label} data-testid={`step-${step.label.toLowerCase().replace(/\s+/g, '-')}`} {...stylex.props(s.tile)}>
            <span {...stylex.props(s.label)}>{step.label}</span>
            <span {...stylex.props(s.reason)}>{step.reason}</span>
            <span {...stylex.props(ui.mono, s.adj)}>
              {step.adj ? (
                <PrecisionValue exact={step.adjExact} currency={CURRENCY}>
                  {step.adj}
                </PrecisionValue>
              ) : (
                ' '
              )}
            </span>
            <span {...stylex.props(ui.mono, s.total)}>
              <PrecisionValue exact={step.totalExact} currency={CURRENCY}>
                {step.total}
              </PrecisionValue>
            </span>
          </li>
        ))}
        <li data-testid="step-net" {...stylex.props(s.tile, s.net)}>
          <span {...stylex.props(s.label, s.netLabel)}>Net</span>
          <span {...stylex.props(s.reason, s.netReason)}>
            <PrecisionValue exact={NET.perUnitExact} currency={CURRENCY}>
              {NET.perUnit}
            </PrecisionValue>{' '}
            / unit
          </span>
          <span {...stylex.props(s.grow)} />
          <span {...stylex.props(ui.mono, s.netTotal)}>
            <PrecisionValue exact={NET.totalExact} currency={CURRENCY}>
              {NET.total} {CURRENCY}
            </PrecisionValue>
          </span>
        </li>
      </ol>
    </section>
  );
}
