import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Form } from 'react-aria-components';
import { useCreatePriceBook } from '../../api/priceBooks';
import { SubmitError } from '../../api/request';
import { Button } from '../../components/Button';
import { DateTextField } from '../../components/form/DateTextField';
import { FormPanel } from '../../components/form/FormPanel';
import { NameField } from '../../components/form/NameField';
import { f } from '../../components/form/formStyles';
import { countErrors } from '../../components/form/serverIssues';
import { useDeferredBlur } from '../../components/form/useDeferredBlur';
import { useFailureFocus } from '../../components/form/useFailureFocus';
import {
  DATE_ORDER_MESSAGE,
  PRICE_BOOK_NAME_MAX,
  firstInvalidField,
  hasUnsavedInput,
  mapPriceBookIssues,
  orderError,
  toPriceBookInput,
  validateFields,
  type DraftState,
  type PriceBookField,
  type PriceBookFieldErrors,
  type PriceBookValues,
} from './priceBookRules';

const EMPTY: PriceBookValues = { name: '', validFrom: '', validTo: '' };

interface Props {
  /** Cancel, Escape: the page closes the panel and returns focus to "+ New price book". */
  onClose: () => void;
  /** Changes when "+ New price book" is pressed while the panel is already open: focus Name again. */
  focusSignal?: number;
  /** Set while the panel is open, so the page can ask about unsaved input before a row click leaves it. */
  draftRef?: MutableRefObject<(() => DraftState) | null>;
}

/** "New price book" side panel (slice 016), built on the shared form kit. */
export function PriceBookForm({ onClose, focusSignal = 0, draftRef }: Props) {
  const create = useCreatePriceBook();
  const pending = create.isPending;

  const [values, setValues] = useState<PriceBookValues>(EMPTY);
  const [errors, setErrors] = useState<PriceBookFieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [visitedTo, setVisitedTo] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const inFlight = useRef(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const validFromRef = useRef<HTMLInputElement>(null);
  const validToRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  });

  // Read by the page at click time. `inFlight` is set synchronously by submit().
  useEffect(() => {
    if (!draftRef) return;
    const probe = (): DraftState => ({ dirty: hasUnsavedInput(valuesRef.current), saving: inFlight.current });
    draftRef.current = probe;
    return () => {
      if (draftRef.current === probe) draftRef.current = null;
    };
  }, [draftRef]);

  // The date-order error is derived, not stored: it follows whichever of the two dates is corrected. It waits until
  // Valid to has been visited or Save pressed. An error of Valid to itself (format, server) comes first.
  const order = visitedTo || attempted ? orderError(values) : undefined;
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

  // Opening the panel (and "+ New price book" while it is open) puts the caret in Name.
  useEffect(() => {
    nameRef.current?.focus();
  }, [focusSignal]);

  // After a save: back to Name for the next entry, without the field left behind raising "required".
  useEffect(() => {
    if (focusTick === 0) return;
    blurs.withoutBlur(() => nameRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick]);

  function edit(field: PriceBookField, value: string) {
    setSaved(null);
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      // A server's date-order error sits on Valid to but is just as much about Valid from.
      if (field === 'validFrom' && next.validTo === DATE_ORDER_MESSAGE) delete next.validTo;
      return next;
    });
  }

  function submit() {
    if (inFlight.current || pending) return;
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
    failureFocus.remember();
    create.mutate(toPriceBookInput(values), {
      onSuccess: (book) => {
        blurs.clearHeld();
        valuesRef.current = EMPTY; // a row click before the next render must not see the saved input
        setValues(EMPTY);
        setErrors({});
        setAttempted(false);
        setVisitedTo(false);
        setSaved(`Price book ${book.name} created`);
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
          setFormError(`Could not create the price book. ${err.message}`);
          failureFocus.request('restore');
        }
      },
      onSettled: () => {
        inFlight.current = false;
      },
    });
  }

  const count = countErrors(shown);

  return (
    <FormPanel
      testId="price-book-form"
      title="New price book"
      saved={saved}
      errorCount={count}
      showCount={attempted && count > 0}
      formError={formError}
      pending={pending}
      onClose={onClose}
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
        <NameField
          value={values.name}
          isReadOnly={pending}
          onChange={(v) => edit('name', v)}
          onBlur={() => blurs.handleBlur('name')}
          error={shown.name}
          hint={`Up to ${PRICE_BOOK_NAME_MAX} characters`}
          inputRef={nameRef}
        />
        <DateTextField
          name="valid-from"
          label="Valid from"
          value={values.validFrom}
          isRequired
          isReadOnly={pending}
          onChange={(v) => edit('validFrom', v)}
          onBlur={() => blurs.handleBlur('validFrom')}
          error={shown.validFrom}
          inputRef={validFromRef}
        />
        <DateTextField
          name="valid-to"
          label="Valid to"
          value={values.validTo}
          isReadOnly={pending}
          onChange={(v) => edit('validTo', v)}
          onBlur={() => blurs.handleBlur('validTo')}
          error={shown.validTo}
          hint="Leave empty for no end date"
          inputRef={validToRef}
        />
        <div data-testid="form-actions" {...stylex.props(f.actions)}>
          <Button variant="secondary" size="field" data-testid="form-cancel" isDisabled={pending} onPress={onClose}>
            Cancel
          </Button>
          <Button ref={saveRef} variant="primary" size="field" type="submit" data-testid="form-save" isDisabled={pending}>
            Save
          </Button>
        </div>
      </Form>
    </FormPanel>
  );
}
