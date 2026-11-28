import * as stylex from '@stylexjs/stylex';
import type { HTMLAttributes, ReactNode } from 'react';
import { color, font, radius, size, space, type } from '../design/tokens.stylex';

const s = stylex.create({
  block: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: space.s8,
    paddingBlock: space.s36,
    textAlign: 'center',
  },
  icon: {
    width: size.iconBox,
    height: size.iconBox,
    borderRadius: radius.tile,
    borderWidth: size.borderStrong,
    borderStyle: 'dashed',
    borderColor: color.border,
    color: color.accentText,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: font.mono,
    fontSize: type.h2,
  },
  title: { margin: 0, fontWeight: type.wXBold, fontSize: type.h3, letterSpacing: '-0.01em' },
  titleError: { color: color.errorText },
  text: { margin: 0, color: color.textMuted, fontSize: type.body, maxWidth: size.emptyTextMax },
});

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'style' | 'title'> {
  title: string;
  text: string;
  glyph?: string;
  tone?: 'neutral' | 'error';
  'data-testid'?: string;
  children?: ReactNode;
}

/** Layout shared by "no data yet" (4.3) and load errors (4.11). The caller passes role / data-testid. */
export function StateBlock({ title, text, glyph = '∅', tone = 'neutral', children, ...rest }: Props) {
  const id = rest['data-testid'];
  return (
    <div {...rest} {...stylex.props(s.block)}>
      <div aria-hidden="true" data-testid={id && `${id}-icon`} {...stylex.props(s.icon)}>
        {glyph}
      </div>
      <p data-testid={id && `${id}-title`} {...stylex.props(s.title, tone === 'error' && s.titleError)}>
        {title}
      </p>
      <p data-testid={id && `${id}-text`} {...stylex.props(s.text)}>
        {text}
      </p>
      {children}
    </div>
  );
}
