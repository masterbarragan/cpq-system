import * as stylex from '@stylexjs/stylex';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Form } from 'react-aria-components';
import { useCurrencies } from '../../api/currencies';
import { useAddPrice } from '../../api/priceBooks';
import { DEFAULT_QUERY, productsKey, useProducts } from '../../api/products';
import { SubmitError } from '../../api/request';
import { Button } from '../../components/Button';
import { FormPanel } from '../../components/form/FormPanel';
import { SelectField } from '../../components/form/SelectField';
import { f } from '../../components/form/formStyles';
import { countErrors } from '../../components/form/serverIssues';
import { useDeferredBlur } from '../../components/form/useDeferredBlur';
import { useFailureFocus } from '../../components/form/useFailureFocus';
import { PriceField } from './PriceField';
import { useBusy } from './useBusy';
import {
  firstInvalidPriceField,
  mapPriceIssues,
  toPriceInput,
  validatePrice,
  type PriceField as Field,
  type PriceFieldErrors,
  type PriceValues,
} from './priceRules';

const EMPTY: PriceValues = { productId: null, currency: null, listPrice: '' };
const ACTIVE_PRODUCTS = { ...DEFAULT_QUERY, status: 'active' } as const; // sorted by SKU by the API

interface Props {
  bookId: number;
  /** Cancel, Escape: the page closes the panel and returns focus to "+ Add price". */
  onClose: () => void;
  /** Changes when "+ Add price" is pressed while the panel is already open: focus Product again. */
  focusSignal?: number;
  /** True while a save runs: the page ignores row clicks meanwhile. */
  busyRef?: MutableRefObject<boolean>;
}

/** "Add price" side panel (slice 018), built on the shared form kit. */
export function PriceForm({ bookId, onClose, focusSignal = 0, busyRef }: Props) {
  // Always re-read when the panel opens: a product may have been created or deactivated meanwhile.
  const products = useProducts(ACTIVE_PRODUCTS, { refetchOnMount: 'always' });
  const currencies = useCurrencies();
  const queryClient = useQueryClient();
  const add = useAddPrice(bookId);
  const pending = add.isPending;
  useBusy(busyRef, pending);

  const [typed, setTyped] = useState<PriceValues>(EMPTY);
  const [errors, setErrors] = useState<PriceFieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const inFlight = useRef(false);
  /** The 409 "already has a price in USD" message: it names the currency too, so changing either field clears it. */
  const duplicate = useRef<string | null>(null);

  const productOptions = (products.data?.items ?? []).map((p) => ({ key: p.id, label: `${p.sku} — ${p.name}`, testKey: p.sku }));
  const currencyOptions = (currencies.data?.items ?? []).map((c) => ({ key: c.code, label: `${c.code} — ${c.name}`, testKey: c.code }));
  // A chosen product that is no longer offered (deactivated meanwhile) leaves the field empty.
  const values: PriceValues = { ...typed, productId: productOptions.some((o) => o.key === typed.productId) ? typed.productId : null };
  const productsFailed = products.data === undefined && products.isError && !products.isFetching;
  const currenciesFailed = currencies.data === undefined && currencies.isError && !currencies.isFetching;

  const productRef = useRef<HTMLButtonElement>(null);
  const currencyRef = useRef<HTMLButtonElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  });

  function focusField(field: Field) {
    ({ productId: productRef, currency: currencyRef, listPrice: priceRef })[field].current?.focus();
  }

  const failureFocus = useFailureFocus<Field>({ pending, focusField, fallback: saveRef });

  /** Blur adds a client error; it never clears one (a server error stays until its field is edited). */
  const blurs = useDeferredBlur<Field>((fields) => {
    const found = validatePrice(valuesRef.current);
    setErrors((prev) => {
      const next = { ...prev };
      for (const field of fields) {
        const message = found[field];
        if (message !== undefined && next[field] === undefined) next[field] = message;
      }
      return next;
    });
  });

  // Opening the panel (and "+ Add price" while it is open) puts focus on Product.
  useEffect(() => {
    productRef.current?.focus();
  }, [focusSignal]);

  // After a save: back to Product for the next entry, without the field left behind raising "required".
  useEffect(() => {
    if (focusTick === 0) return;
    blurs.withoutBlur(() => productRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick]);

  function edit<F extends Field>(field: F, value: PriceValues[F]) {
    setSaved(null);
    setTyped((prev) => ({ ...prev, [field]: value }));
    // The ref follows at once: a blur can arrive before the next render.
    valuesRef.current = { ...valuesRef.current, [field]: value };
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      if (field === 'currency' && next.productId === duplicate.current) delete next.productId;
      return next;
    });
  }

  function submit() {
    if (inFlight.current || pending) return;
    const found = validatePrice(values);
    const first = firstInvalidPriceField(found);
    const input = toPriceInput(values);
    blurs.clearHeld();
    setSaved(null);
    setFormError(null);
    if (first !== undefined || input === null) {
      setAttempted(true);
      setErrors(found);
      if (first !== undefined) focusField(first);
      return;
    }
    inFlight.current = true;
    if (busyRef) busyRef.current = true; // at once: a press can arrive before `pending` has rendered
    failureFocus.remember();
    add.mutate(input, {
      onSuccess: (price) => {
        blurs.clearHeld();
        valuesRef.current = EMPTY;
        setTyped(EMPTY);
        setErrors({});
        setAttempted(false);
        setSaved(`Price for ${price.product.sku} in ${price.currency} added`);
        setFocusTick((n) => n + 1);
      },
      onError: (err) => {
        const issues = err instanceof SubmitError ? err.issues : [];
        if (issues.length > 0) {
          const mapped = mapPriceIssues(issues);
          duplicate.current = err instanceof SubmitError && err.status === 409 ? (mapped.fields.productId ?? null) : null;
          setErrors(mapped.fields);
          setAttempted(true);
          setFormError(mapped.unmapped.length > 0 ? mapped.unmapped.join(' ') : null);
          failureFocus.request(firstInvalidPriceField(mapped.fields) ?? 'restore');
          // "Product is inactive" / "Unknown product": the options on screen are stale, read them again.
          if (mapped.fields.productId !== undefined) void queryClient.invalidateQueries({ queryKey: productsKey });
        } else {
          const reason = err instanceof SubmitError && err.detail !== null ? err.detail : err.message;
          setFormError(`Could not add the price. ${reason}`);
          failureFocus.request('restore');
        }
      },
      onSettled: () => {
        inFlight.current = false;
        if (busyRef) busyRef.current = false;
      },
    });
  }

  const count = countErrors(errors);

  return (
    <FormPanel
      testId="price-form"
      title="Add price"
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
        data-testid="price-form-body"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        {...stylex.props(f.form)}
      >
        <SelectField
          name="product"
          label="Product"
          options={productOptions}
          selected={values.productId}
          onChange={(id) => edit('productId', id)}
          onBlur={() => blurs.handleBlur('productId')}
          error={errors.productId}
          isDisabled={pending}
          loading={products.data === undefined && !productsFailed}
          failed={productsFailed}
          onRetry={() => void products.refetch()}
          placeholder="Select a product"
          loadingText="Loading products…"
          failedText="Could not load products."
          emptyText="There are no active products, so a price cannot be added."
          triggerRef={productRef}
        />
        <SelectField
          name="currency"
          label="Currency"
          options={currencyOptions}
          selected={values.currency}
          onChange={(code) => edit('currency', code)}
          onBlur={() => blurs.handleBlur('currency')}
          error={errors.currency}
          isDisabled={pending}
          loading={currencies.data === undefined && !currenciesFailed}
          failed={currenciesFailed}
          onRetry={() => void currencies.refetch()}
          placeholder="Select a currency"
          loadingText="Loading currencies…"
          failedText="Could not load currencies."
          emptyText="There are no currencies, so a price cannot be added."
          triggerRef={currencyRef}
        />
        <PriceField
          value={values.listPrice}
          currency={values.currency}
          isReadOnly={pending}
          onChange={(v) => edit('listPrice', v)}
          onBlur={() => blurs.handleBlur('listPrice')}
          error={errors.listPrice}
          inputRef={priceRef}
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
