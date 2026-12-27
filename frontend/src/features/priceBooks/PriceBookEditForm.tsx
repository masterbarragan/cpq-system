import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Form } from 'react-aria-components';
import { useUpdatePriceBook, type PriceBook } from '../../api/priceBooks';
import { SubmitError } from '../../api/request';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { FormPanel } from '../../components/form/FormPanel';
import { f } from '../../components/form/formStyles';
import { countErrors } from '../../components/form/serverIssues';
import { useDeferredBlur } from '../../components/form/useDeferredBlur';
import { useFailureFocus } from '../../components/form/useFailureFocus';
import { space } from '../../design/tokens.stylex';
import { PriceBookFields } from './PriceBookFields';
import {
  DATE_ORDER_FROM_MESSAGE,
  changedPriceBookFields,
  clearedErrors,
  firstInvalidField,
  mapPriceBookIssues,
  orderError,
  storedValues,
  validateFields,
  type PriceBookField,
  type PriceBookFieldErrors,
  type PriceBookValues,
} from './priceBookRules';
import { useBusy } from './useBusy';

const s = stylex.create({
  statusRow: { display: 'flex', alignItems: 'center', gap: space.s8 },
});

/** null = untouched: the field shows the stored value, so a saved or re-read book is reflected at once. */
type Drafts = Record<PriceBookField, string | null>;
const UNTOUCHED: Drafts = { name: null, validFrom: null, validTo: null };

const withDrafts = (drafts: Drafts, book: PriceBook): PriceBookValues => {
  const stored = storedValues(book);
  return {
    name: drafts.name ?? stored.name,
    validFrom: drafts.validFrom ?? stored.validFrom,
    validTo: drafts.validTo ?? stored.validTo,
  };
};

interface Props {
  book: PriceBook;
  /** Cancel, Escape: the page closes the panel and returns focus to "Edit details". */
  onClose: () => void;
  /** Changes when "Edit details" is pressed while the panel is already open: focus Name again. */
  focusSignal?: number;
  /** True while a save runs: the page ignores row clicks and its header buttons meanwhile. */
  busyRef: MutableRefObject<boolean>;
}

/**
 * "Edit price book" side panel (slice 021): name and validity dates, the fields and rules of the create form. Only
 * changed fields are sent. The page keys it by book id, so nothing of one book, and no late reply for it, can reach
 * another.
 */
export function PriceBookEditForm({ book, onClose, focusSignal = 0, busyRef }: Props) {
  const update = useUpdatePriceBook(book.id);
  const pending = update.isPending;
  useBusy(busyRef, pending);

  const [drafts, setDrafts] = useState<Drafts>(UNTOUCHED);
  const [errors, setErrors] = useState<PriceBookFieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [visitedTo, setVisitedTo] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const handledTick = useRef(0);
  const inFlight = useRef(false);

  const values = withDrafts(drafts, book);
  const unchanged = Object.keys(changedPriceBookFields(values, book)).length === 0;

  const nameRef = useRef<HTMLInputElement>(null);
  const validFromRef = useRef<HTMLInputElement>(null);
  const validToRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  });

  // The date-order error is derived, as in the create form. An error of Valid to itself comes first, and so does the
  // server's wording of the same conflict on Valid from.
  const order = (visitedTo || attempted) && errors.validFrom !== DATE_ORDER_FROM_MESSAGE ? orderError(values) : undefined;
  const shown: PriceBookFieldErrors = order !== undefined && errors.validTo === undefined ? { ...errors, validTo: order } : errors;

  function focusField(field: PriceBookField) {
    ({ name: nameRef, validFrom: validFromRef, validTo: validToRef })[field].current?.focus();
  }

  const failureFocus = useFailureFocus<PriceBookField>({ pending, focusField, fallback: saveRef });

  /** Blur adds a client error; it never clears one (a server error stays until its field is edited). */
  const blurs = useDeferredBlur<PriceBookField>((fields) => {
    if (fields.includes('validTo')) setVisitedTo(true);
    const found = validateFields(valuesRef.current);
    setErrors((prev) => {
      const next = { ...prev };
      for (const field of fields) {
        const message = found[field];
        if (message !== undefined && next[field] === undefined) next[field] = message;
      }
      return next;
    });
  });

  // Opening the panel (and "Edit details" while it is open) puts the caret in Name.
  useEffect(() => {
    nameRef.current?.focus();
  }, [focusSignal]);

  // After a save the pristine Save button is disabled: focus goes back to Name once the form is editable again.
  useEffect(() => {
    if (focusTick === 0 || pending || handledTick.current === focusTick) return;
    handledTick.current = focusTick;
    blurs.withoutBlur(() => nameRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick, pending]);

  function edit(field: PriceBookField, value: string) {
    setSaved(null);
    // Back to the stored text is untouched again, so a later re-read cannot make the old text look like a change.
    const next: Drafts = { ...drafts, [field]: value === storedValues(book)[field] ? null : value };
    setDrafts(next);
    const nextValues = withDrafts(next, book);
    // The ref follows at once: a blur can arrive before the next render.
    valuesRef.current = nextValues;
    if (Object.keys(changedPriceBookFields(nextValues, book)).length === 0) {
      // Nothing is left to save, so what the last Save said no longer applies.
      setErrors({});
      setAttempted(false);
      setFormError(null);
    } else setErrors((prev) => clearedErrors(prev, field));
  }

  /** Cancel, Escape: not while the request runs, even before the disabled buttons have rendered. */
  function close() {
    if (!inFlight.current) onClose();
  }

  function submit() {
    if (inFlight.current || pending || unchanged) return;
    const found = validateFields(values);
    const first = firstInvalidField(found) ?? (orderError(values) !== undefined ? 'validTo' : undefined);
    blurs.clearHeld();
    setSaved(null);
    setFormError(null);
    if (first !== undefined) {
      setAttempted(true);
      setErrors(found);
      focusField(first);
      return;
    }
    inFlight.current = true;
    busyRef.current = true; // at once: a press can arrive before `pending` has rendered
    failureFocus.remember();
    update.mutate(changedPriceBookFields(values, book), {
      onSuccess: (stored) => {
        blurs.clearHeld();
        setDrafts(UNTOUCHED);
        setErrors({});
        setAttempted(false);
        setVisitedTo(false);
        setSaved(`Price book ${stored.name} updated`);
        setFocusTick((n) => n + 1);
      },
      onError: (err) => {
        const issues = err instanceof SubmitError ? err.issues : [];
        if (issues.length > 0) {
          const mapped = mapPriceBookIssues(issues);
          setErrors(mapped.fields);
          setAttempted(true);
          setFormError(mapped.unmapped.length > 0 ? mapped.unmapped.join(' ') : null);
          failureFocus.request(firstInvalidField(mapped.fields) ?? 'restore');
        } else {
          // 404: the detail says what vanished.
          setFormError(err instanceof SubmitError && err.detail !== null ? err.detail : `Could not save the price book. ${err.message}`);
          failureFocus.request('restore');
        }
      },
      onSettled: () => {
        inFlight.current = false;
        busyRef.current = false;
      },
    });
  }

  const count = countErrors(shown);

  return (
    <FormPanel
      testId="price-book-form"
      title="Edit price book"
      saved={saved}
      errorCount={count}
      showCount={attempted && count > 0}
      formError={formError}
      pending={pending}
      onClose={close}
      onPointerDownCapture={blurs.pointerDown}
    >
      <Form
        validationBehavior="aria"
        data-testid="price-book-form-body"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        {...stylex.props(f.form)}
      >
        <PriceBookFields
          values={values}
          errors={shown}
          isReadOnly={pending}
          onChange={edit}
          onBlur={blurs.handleBlur}
          nameRef={nameRef}
          validFromRef={validFromRef}
          validToRef={validToRef}
        />
        <div data-testid="price-book-form-status" {...stylex.props(s.statusRow)}>
          <span data-testid="price-book-form-status-label" {...stylex.props(f.label)}>
            Status
          </span>
          <StatusBadge active={book.is_active} />
        </div>
        <div data-testid="form-actions" {...stylex.props(f.actions)}>
          <Button variant="secondary" size="field" data-testid="form-cancel" isDisabled={pending} onPress={close}>
            Cancel
          </Button>
          <Button ref={saveRef} variant="primary" size="field" type="submit" data-testid="form-save" isDisabled={pending || unchanged}>
            Save
          </Button>
        </div>
      </Form>
    </FormPanel>
  );
}
