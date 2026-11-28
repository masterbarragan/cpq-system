import * as stylex from '@stylexjs/stylex';
import { Panel } from '../../components/Panel';
import { color, space, type } from '../../design/tokens.stylex';

const s = stylex.create({
  h1: { margin: 0, paddingInline: space.s12, paddingBottom: space.s10, fontSize: type.h1, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  body: { paddingInline: space.s12, paddingBlock: space.s14 },
  h2: { margin: 0, fontSize: type.h3, fontWeight: type.wXBold, letterSpacing: '-0.01em' },
  text: { margin: 0, marginBlockStart: space.s6, color: color.textMuted, fontSize: type.body },
});

export function PlaceholderPage({ title, sentence, testId }: { title: string; sentence: string; testId: string }) {
  return (
    <>
      <h1 data-testid={`${testId}-title`} {...stylex.props(s.h1)}>{title}</h1>
      <Panel labelledBy={`${testId}-na`} testId={testId}>
        <div data-testid={`${testId}-body`} {...stylex.props(s.body)}>
          <h2 id={`${testId}-na`} data-testid={`${testId}-heading`} {...stylex.props(s.h2)}>
            Not available yet
          </h2>
          <p data-testid={`${testId}-text`} {...stylex.props(s.text)}>{sentence}</p>
        </div>
      </Panel>
    </>
  );
}
