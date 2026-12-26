import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Form } from 'react-aria-components';
import { useCurrencies } from '../../api/currencies';
import { useSetPriceActive, useUpdatePrice, type Price } from '../../api/priceBooks';
import { SubmitError } from '../../api/request';
import { StatusBadge } from '../../components/Badge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormPanel } from '../../components/form/FormPanel';
import { f } from '../../components/form/formStyles';
import { mapIssues } from '../../components/form/serverIssues';
import { StatusFormActions } from '../../components/form/StatusFormActions';
import { useDeferredBlur } from '../../components/form/useDeferredBlur';
import { useFailureFocus } from '../../components/form/useFailureFocus';
import { color, space, type } from '../../design/tokens.stylex';
import { ui } from '../../design/ui';
import { PriceField } from './PriceField';
import { priceError } from './priceRules';
import { useBusy } from './useBusy';

const s = stylex.create({
  values: { display: 'flex', flexDirection: 'column', gap: space.s12, margin: 0 },
  entry: { display: 'flex', flexDirection: 'column', gap: space.s5, minWidth: 0 },
  // Read-only value: plain text that wraps, so a long product name is readable in full.
  value: { margin: 0, fontSize: type.body, color: color.text, overflowWrap: 'anywhere' },
  statusRow: { display: 'flex', alignItems: 'center', gap: space.s8 },
});

interface Props {
  price: Price;
  /** Cancel, Escape: the page closes the panel and returns focus to the row. */
  onClose: () => void;
  busyRef: MutableRefObject<boolean>;
}

/** The banner's message and the action it came from. */
interface FormError {
  from: 'save' | 'status';
  text: string;
}

/**
 * "Edit price" form (slice 019): only the list price can be edited. Deactivate / Reactivate (slice 020) changes the
 * status alone; what is typed and not saved stays in the field.
 */
export function PriceEditForm({ price, onClose, busyRef }: Props) {
  const currencies = useCurrencies();
  const update = useUpdatePrice(price.price_book_id, price.id);
  const setActive = useSetPriceActive(price.price_book_id, price.id);
  // A status change locks the form like a save does: field read-only, Cancel / Save / Escape off.
  const pending = update.isPending || setActive.isPending;
  useBusy(busyRef, pending);

  // null = untouched: the field shows the stored text, so a saved or re-read price is reflected at once.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [attempted, setAttempted] = useState(false);
  const [formError, setFormError] = useState<FormError | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const handledTick = useRef(0);
  const inFlight = useRef(false); // a save or a status change: one request at a time
  const [confirming, setConfirming] = useState(false);
  const [statusTick, setStatusTick] = useState(0);
  const handledStatus = useRef(0);

  const text = draft ?? price.list_price;
  // Text, not amount: "1299.995" over "1299.9950" can be saved, and the API writes nothing.
  const unchanged = text === price.list_price;
  const currencyName = currencies.data?.items.find((c) => c.code === price.currency)?.name;

  const priceRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  });

  const failureFocus = useFailureFocus<'listPrice'>({ pending, focusField: () => priceRef.current?.focus(), fallback: saveRef });

  /** Blur adds a client error; it never clears one (a server error stays until the field is edited). */
  const blurs = useDeferredBlur<'listPrice'>(() => {
    const found = priceError(textRef.current.trim());
    if (found !== undefined) setError((prev) => prev ?? found);
  });

  // Opening the panel puts the caret in List price, the only field.
  useEffect(() => {
    priceRef.current?.focus();
  }, []);

  // After a save the pristine Save button is disabled: focus goes back to the field once it is editable again.
  useEffect(() => {
    if (focusTick === 0 || pending || handledTick.current === focusTick) return;
    handledTick.current = focusTick;
    blurs.withoutBlur(() => priceRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick, pending]);

  // After a status change the button (now with the other label) takes focus once it is enabled again.
  useEffect(() => {
    if (statusTick === 0 || pending || handledStatus.current === statusTick) return;
    handledStatus.current = statusTick;
    blurs.withoutBlur(() => statusRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusTick, pending]);

  function edit(value: string) {
    setSaved(null);
    setError(undefined);
    // Nothing is left to save, so "Could not save" no longer applies.
    if (value === price.list_price) setFormError((prev) => (prev?.from === 'save' ? null : prev));
    // The ref follows at once: a blur can arrive before the next render.
    textRef.current = value;
    // Back to the stored text is untouched again, so a later re-read cannot make the old text look like a change.
    setDraft(value === price.list_price ? null : value);
  }

  /** Both refs at once: a second press can arrive before `pending` has rendered. */
  function lock() {
    inFlight.current = true;
    busyRef.current = true;
    failureFocus.remember();
  }

  function unlock() {
    inFlight.current = false;
    busyRef.current = false;
  }

  /** Cancel, Escape: not while a request runs, even before the disabled buttons have rendered. */
  function close() {
    if (!inFlight.current) onClose();
  }

  function submit() {
    if (inFlight.current || pending || unchanged) return;
    const value = text.trim();
    const found = priceError(value);
    blurs.clearHeld();
    setSaved(null);
    setFormError(null);
    if (found !== undefined) {
      setAttempted(true);
      setError(found);
      priceRef.current?.focus();
      return;
    }
    lock();
    update.mutate(value, {
      onSuccess: (stored) => {
        blurs.clearHeld();
        setDraft(null);
        setError(undefined);
        setAttempted(false);
        setSaved(`Price for ${stored.product.sku} in ${stored.currency} updated`);
        setFocusTick((n) => n + 1);
      },
      onError: (err) => {
        const issues = err instanceof SubmitError ? err.issues : [];
        if (issues.length > 0) {
          const mapped = mapIssues<'listPrice'>(issues, { list_price: 'listPrice' });
          setError(mapped.fields.listPrice);
          setAttempted(true);
          setFormError(mapped.unmapped.length > 0 ? { from: 'save', text: mapped.unmapped.join(' ') } : null);
          failureFocus.request(mapped.fields.listPrice !== undefined ? 'listPrice' : 'restore');
        } else {
          // 404: the detail says what vanished.
          const text = err instanceof SubmitError && err.detail !== null ? err.detail : `Could not save the price. ${err.message}`;
          setFormError({ from: 'save', text });
          failureFocus.request('restore');
        }
      },
      onSettled: unlock,
    });
  }

  /**
   * Deactivate (after the dialog) / Reactivate. The wanted state is passed in, not read from `price`: a re-read while
   * the dialog is open must not turn a confirmed "Deactivate" into a reactivation.
   */
  function changeStatus(active: boolean) {
    if (inFlight.current || pending) return;
    blurs.clearHeld();
    setSaved(null);
    setFormError(null);
    setAttempted(false); // "1 field needs fixing" belongs to the last Save; the field keeps its own message
    lock();
    setActive.mutate(active, {
      onSuccess: (changed) => {
        setSaved(`Price for ${changed.product.sku} in ${changed.currency} ${changed.is_active ? 'reactivated' : 'deactivated'}`);
      },
      onError: (err) => {
        // 409 / 404: the detail text; after a 409 the mutation reads the price again.
        const text =
          err instanceof SubmitError && err.detail !== null
            ? err.detail
            : `Could not ${active ? 'reactivate' : 'deactivate'} the price. ${err.message}`;
        setFormError({ from: 'status', text });
      },
      onSettled: () => {
        unlock();
        setStatusTick((n) => n + 1);
      },
    });
  }

  const count = error === undefined ? 0 : 1;

  return (
    <>
    <FormPanel
      testId="price-form"
      title="Edit price"
      saved={saved}
      errorCount={count}
      showCount={attempted && count > 0}
      formError={formError?.text ?? null}
      pending={pending}
      onClose={close}
      onPointerDownCapture={blurs.pointerDown}
    >
      <Form
        validationBehavior="aria"
        data-testid="price-form-body"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        {...stylex.props(f.form)}
      >
        <dl data-testid="price-values" {...stylex.props(s.values)}>
          <div {...stylex.props(s.entry)}>
            <dt data-testid="price-product-label" {...stylex.props(f.label)}>
              Product
            </dt>
            <dd data-testid="price-product" {...stylex.props(s.value)}>
              <span {...stylex.props(ui.mono)}>{price.product.sku}</span> — {price.product.name}
            </dd>
          </div>
          <div {...stylex.props(s.entry)}>
            <dt data-testid="price-currency-label" {...stylex.props(f.label)}>
              Currency
            </dt>
            <dd data-testid="price-currency" {...stylex.props(s.value)}>
              {currencyName === undefined ? price.currency : `${price.currency} — ${currencyName}`}
            </dd>
          </div>
        </dl>

        <PriceField
          value={text}
          currency={price.currency}
          isReadOnly={pending}
          onChange={edit}
          onBlur={() => blurs.handleBlur('listPrice')}
          error={error}
          inputRef={priceRef}
        />

        <div data-testid="price-status" {...stylex.props(s.statusRow)}>
          <span data-testid="price-status-label" {...stylex.props(f.label)}>
            Status
          </span>
          <StatusBadge active={price.is_active} />
        </div>

        <StatusFormActions
          active={price.is_active}
          pending={pending}
          saveDisabled={pending || unchanged}
          statusRef={statusRef}
          saveRef={saveRef}
          onDeactivate={() => {
            blurs.clearHeld(); // the press took focus off the field: the dialog opens without judging the text
            setConfirming(true);
          }}
          onReactivate={() => changeStatus(true)}
          onCancel={close}
        />
      </Form>
    </FormPanel>
    {/* Outside the panel: the dialog's keys and presses must not reach its handlers. */}
    <ConfirmDialog
      isOpen={confirming}
      title={`Deactivate the ${price.currency} price of ${price.product.sku}?`}
      text="It will no longer be used for pricing from this price book. You can reactivate it at any time."
      confirmLabel="Deactivate"
      onCancel={() => setConfirming(false)}
      onConfirm={() => {
        setConfirming(false);
        changeStatus(false);
      }}
    />
    </>
  );
}
