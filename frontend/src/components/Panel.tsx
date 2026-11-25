import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { space } from '../design/tokens.stylex';
import { ui } from '../design/ui';

const s = stylex.create({
  panel: { paddingBlock: space.s14, paddingInline: space.s6 },
});

export function Panel({ labelledBy, testId, children }: { labelledBy: string; testId?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={labelledBy} data-testid={testId} {...stylex.props(ui.panel, s.panel)}>
      {children}
    </section>
  );
}
