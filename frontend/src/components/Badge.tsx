import * as stylex from '@stylexjs/stylex';
import { color, radius, space, type } from '../design/tokens.stylex';

const s = stylex.create({
  badge: {
    display: 'inline-block',
    fontSize: type.caps,
    fontWeight: type.wBold,
    paddingBlock: space.s2,
    paddingInline: space.s10,
    borderRadius: radius.pill,
    lineHeight: 1.4,
  },
  active: { backgroundColor: color.accentSoft, color: color.onAccentSoft },
  inactive: { backgroundColor: color.badgeNeutralBg, color: color.badgeNeutralText },
});

/** Status badge: text + colour, never colour alone. */
export function StatusBadge({ active }: { active: boolean }) {
  return (
    <span data-testid="status-badge" {...stylex.props(s.badge, active ? s.active : s.inactive)}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}
