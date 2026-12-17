import * as stylex from '@stylexjs/stylex';
import { useId, type ReactNode } from 'react';
import { useProductChanges, type ProductChange } from '../../api/products';
import { Button } from '../../components/Button';
import { color, font, radius, size, space, type } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';

const s = stylex.create({
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.s8,
    paddingBlockStart: space.s16,
    borderBlockStartWidth: size.border,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.divider,
  },
  title: { margin: 0, fontSize: type.body, fontWeight: type.wBold, color: color.text },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: space.s8 },
  entry: { display: 'flex', flexDirection: 'column', gap: space.s2, minWidth: 0, fontSize: type.small, color: color.text },
  time: { fontFamily: font.mono, fontVariantNumeric: 'tabular-nums', color: color.textMuted },
  text: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'normal' },
  mono: { fontFamily: font.mono },
  muted: { margin: 0, fontSize: type.small, color: color.textMuted },
  error: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: space.s8, fontSize: type.small, color: color.errorText },
  errorText: { margin: 0 },
  skeleton: { display: 'flex', flexDirection: 'column', gap: space.s8 },
  skelLine: { display: 'block', width: '100%', height: space.s12, borderRadius: radius.badge, backgroundColor: color.surfaceDisabled },
});

const FIELD_LABEL: Record<ProductChange['field'], string> = { sku: 'SKU', name: 'Name', category: 'Category', is_active: 'Status' };

/** "2026-11-23T11:02:13Z" -> "2026-11-23 11:02 UTC": cut from the string, never converted to local time. */
export function formatChangeTime(utc: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(utc);
  return m ? `${m[1]} ${m[2]} UTC` : utc;
}

function displayValue(change: ProductChange, value: string): string {
  return change.field === 'is_active' ? (value === 'true' ? 'Active' : 'Inactive') : value;
}

function Entry({ change }: { change: ProductChange }) {
  const mono = change.field === 'sku';
  const old = displayValue(change, change.old_value);
  const next = displayValue(change, change.new_value);
  return (
    <li data-testid="history-entry" data-change-id={change.id} {...stylex.props(s.entry)}>
      <span data-testid={`history-time-${change.id}`} {...stylex.props(s.time)}>
        {formatChangeTime(change.changed_at)}
      </span>
      <p data-testid={`history-text-${change.id}`} {...stylex.props(s.text)}>
        {FIELD_LABEL[change.field]}:{' '}
        <span data-testid={`history-old-${change.id}`} {...stylex.props(mono && s.mono)}>
          {old}
        </span>{' '}
        →{' '}
        <span data-testid={`history-new-${change.id}`} {...stylex.props(mono && s.mono)}>
          {next}
        </span>
      </p>
    </li>
  );
}

/** Read-only change log under the edit form (slice 008): newest first, times in UTC. */
export function ProductHistory({ productId }: { productId: number }) {
  const titleId = useId();
  const query = useProductChanges(productId);
  const items = query.data?.items;

  let body: ReactNode;
  if (items !== undefined) {
    body =
      items.length === 0 ? (
        <p data-testid="history-empty" {...stylex.props(s.muted)}>
          No changes yet
        </p>
      ) : (
        <ol aria-label="Change history" data-testid="history-list" {...stylex.props(s.list)}>
          {items.map((change) => (
            <Entry key={change.id} change={change} />
          ))}
        </ol>
      );
  } else if (query.isError && !query.isFetching) {
    body = (
      <div role="alert" data-testid="history-error" {...stylex.props(s.error)}>
        <p data-testid="history-error-text" {...stylex.props(s.errorText)}>
          Could not load history
        </p>
        <Button variant="secondary" data-testid="history-retry" onPress={() => void query.refetch()}>
          Retry
        </Button>
      </div>
    );
  } else {
    body = (
      <div aria-busy="true" data-testid="history-loading" {...stylex.props(s.skeleton)}>
        <p role="status" data-testid="history-loading-status" {...stylex.props(ui.srOnly)}>
          Loading history…
        </p>
        <div aria-hidden="true" data-testid="history-skeleton" {...stylex.props(s.skeleton)}>
          {[1, 2, 3].map((n) => (
            <span key={n} data-testid={`history-skeleton-${n}`} {...stylex.props(s.skelLine)} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section aria-labelledby={titleId} data-testid="history-section" {...stylex.props(s.section)}>
      <h3 id={titleId} data-testid="history" {...stylex.props(s.title)}>
        History
      </h3>
      {body}
    </section>
  );
}
