import * as stylex from '@stylexjs/stylex';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Form } from 'react-aria-components';
import { categoriesKey, useCategories } from '../../api/categories';
import { useSetProductActive, useUpdateProduct, type Product } from '../../api/products';
import { SubmitError } from '../../api/request';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormPanel } from '../../components/form/FormPanel';
import { NameField } from '../../components/form/NameField';
import { f } from '../../components/form/formStyles';
import { useDeferredBlur } from '../../components/form/useDeferredBlur';
import { useFailureFocus } from '../../components/form/useFailureFocus';
import { color, space, type } from '../../design/tokens.stylex';
import { CategoryField, type CategoryOption } from './CategoryField';
import { ProductHistory } from './ProductHistory';
import { SkuField } from './SkuField';
import {
  NAME_MAX_LENGTH,
  changedFields,
  errorCount,
  firstInvalid,
  hasProductChanges,
  mapServerIssues,
  validate,
  type DraftState,
  type FieldErrors,
  type FieldName,
  type FormValues,
} from './productForm';

const s = stylex.create({
  statusRow: { display: 'flex', alignItems: 'center', gap: space.s8 },
  statusLabel: { fontSize: type.small, fontWeight: type.wBold, color: color.text },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.s8 },
  group: { display: 'flex', flexWrap: 'wrap', gap: space.s8 },
});

interface Props {
  product: Product;
  /** Cancel, Escape: the page closes the panel and returns focus to the row. */
  onClose: () => void;
  /** The page reads this at the moment of a row click (slice 025). Cleared on unmount. */
  draftRef?: MutableRefObject<(() => DraftState) | null>;
}

/** Options of the Category select: the active categories, plus the product's own category when it is inactive. */
function categoryOptions(product: Product, active: readonly CategoryOption[] | undefined): CategoryOption[] {
  // Until the list is known, the stored category alone keeps the trigger showing the right value.
  if (active === undefined) return [{ id: product.category.id, name: product.category.name }];
  const options = active.map((c) => ({ id: c.id, name: c.name }));
  if (!options.some((c) => c.id === product.category.id)) {
    options.push({ id: product.category.id, name: `${product.category.name} (inactive)` });
    options.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id - b.id);
  }
  return options;
}

/**
 * "Edit product" form (slice 005): the 004 panel shell and fields, filled from the stored product. Only changed fields
 * are sent. The page keys it by product id, so nothing of one product, and no late reply for it, can reach another.
 */
export function ProductEditForm({ product, onClose, draftRef }: Props) {
  const categories = useCategories('active', { refetchOnMount: 'always' });
  const queryClient = useQueryClient();
  const update = useUpdateProduct();
  const setActive = useSetProductActive();
  // A status change locks the form like a save does: fields read-only, Cancel / Save / Escape off.
  const pending = update.isPending || setActive.isPending;
  const [confirming, setConfirming] = useState(false);
  const [toggleTick, setToggleTick] = useState(0);
  const handledToggle = useRef(0);
  const toggleInFlight = useRef(false);

  // null = untouched: the field shows the stored value, so a saved or refreshed product is reflected at once.
  const [skuDraft, setSkuDraft] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState<number | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const handledTick = useRef(0);
  const inFlight = useRef(false);

  const values: FormValues = {
    sku: skuDraft ?? product.sku,
    name: nameDraft ?? product.name,
    categoryId: categoryDraft ?? product.category.id,
    isActive: product.is_active,
  };
  const unchanged = !hasProductChanges(values, product);

  const active = categories.isSuccess ? categories.data.items : undefined;
  const options = categoryOptions(product, active);
  const catLoading = categories.isPending || (categories.isError && categories.isFetching);
  const catFailed = categories.isError && !categories.isFetching;

  const skuRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  });

  // What the page's row-click check reads. The success of a save writes it directly, so the page never sees changes
  // that are already stored. `inFlight` / `toggleInFlight` are set synchronously when a request starts.
  const probeRef = useRef({ values, product });
  useEffect(() => {
    probeRef.current = { values, product };
  });
  useEffect(() => {
    if (!draftRef) return;
    const probe = (): DraftState => ({
      dirty: hasProductChanges(probeRef.current.values, probeRef.current.product),
      saving: inFlight.current || toggleInFlight.current,
      storedSku: probeRef.current.product.sku,
    });
    draftRef.current = probe;
    return () => {
      if (draftRef.current === probe) draftRef.current = null;
    };
  }, [draftRef]);

  function focusField(field: FieldName) {
    const target = { sku: skuRef, name: nameRef, category: categoryRef, active: saveRef }[field].current;
    target?.focus();
  }

  const failureFocus = useFailureFocus<FieldName>({ pending, focusField, fallback: saveRef });

  /** Blur adds a client error; it never clears one (a server error stays until its field is edited). */
  const blurs = useDeferredBlur<FieldName>((fields) => {
    const found = validate(valuesRef.current);
    setErrors((prev) => {
      const next = { ...prev };
      for (const field of fields) {
        const message = found[field];
        if (message !== undefined && next[field] === undefined) next[field] = message;
      }
      return next;
    });
  });

  // Opening the panel puts the caret in SKU, the first field.
  useEffect(() => {
    skuRef.current?.focus();
  }, []);

  // After a save the pristine Save button is disabled: focus goes back to SKU once the form is editable again.
  useEffect(() => {
    if (focusTick === 0 || pending || handledTick.current === focusTick) return;
    handledTick.current = focusTick;
    blurs.withoutBlur(() => skuRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick, pending]);

  // After a status change the button (now with the other label) takes focus once it is enabled again.
  useEffect(() => {
    if (toggleTick === 0 || pending || handledToggle.current === toggleTick) return;
    handledToggle.current = toggleTick;
    blurs.withoutBlur(() => toggleRef.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleTick, pending]);

  /** A new action starts: the previous success banner goes, and the edited field's error with it. */
  function startEntry(field: FieldName) {
    setSaved(null);
    setErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function submit() {
    if (inFlight.current || pending || unchanged) return;
    const found = validate(values);
    const first = firstInvalid(found);
    blurs.clearHeld();
    setSaved(null);
    setFormError(null);
    if (first) {
      setAttempted(true);
      setErrors(found);
      focusField(first);
      return;
    }
    inFlight.current = true;
    failureFocus.remember();
    update.mutate(
      { id: product.id, body: changedFields(values, product) },
      {
        onSuccess: (stored) => {
          blurs.clearHeld();
          probeRef.current = {
            values: { sku: stored.sku, name: stored.name, categoryId: stored.category.id, isActive: stored.is_active },
            product: stored,
          };
          setSkuDraft(null);
          setNameDraft(null);
          setCategoryDraft(null);
          setErrors({});
          setAttempted(false);
          setFormError(null);
          setSaved(`Product ${stored.sku} updated`);
          setFocusTick((n) => n + 1);
        },
        onError: (err) => {
          const issues = err instanceof SubmitError ? err.issues : [];
          if (issues.length > 0) {
            const mapped = mapServerIssues(issues);
            setErrors(mapped.fields);
            setAttempted(true);
            setFormError(mapped.unmapped.length > 0 ? mapped.unmapped.join(' ') : null);
            failureFocus.request(firstInvalid(mapped.fields) ?? 'restore');
            // "Category is inactive" / "Unknown category": the options on screen are stale, read them again.
            if (mapped.fields.category !== undefined) void queryClient.invalidateQueries({ queryKey: categoriesKey });
          } else if (err instanceof SubmitError && err.detail !== null) {
            setFormError(err.detail); // e.g. 404: the product vanished
            failureFocus.request('restore');
          } else {
            setFormError(`Could not save the product. ${err.message}`);
            failureFocus.request('restore');
          }
        },
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  }

  /** Deactivate (after the dialog) / Reactivate: a status change only. Unsaved SKU, name and category stay as typed. */
  function changeStatus() {
    if (toggleInFlight.current || pending) return;
    const activate = !product.is_active;
    toggleInFlight.current = true;
    blurs.clearHeld();
    setSaved(null);
    setFormError(null);
    setActive.mutate(
      { id: product.id, active: activate },
      {
        onSuccess: (changed) => {
          setSaved(`Product ${changed.sku} ${changed.is_active ? 'reactivated' : 'deactivated'}`);
        },
        onError: (err) => {
          // 409 wrong state / 404: the detail text; the product is read again by the mutation (onSettled).
          setFormError(
            err instanceof SubmitError && err.detail !== null
              ? err.detail
              : `Could not ${activate ? 'reactivate' : 'deactivate'} the product. ${err.message}`,
          );
        },
        onSettled: () => {
          toggleInFlight.current = false;
          setToggleTick((n) => n + 1);
        },
      },
    );
  }

  const count = errorCount(errors);

  return (
    <>
    <FormPanel
      testId="product-form"
      title="Edit product"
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
        data-testid="product-form-body"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        {...stylex.props(f.form)}
      >
        <SkuField
          value={values.sku}
          isReadOnly={pending}
          onChange={(v) => {
            startEntry('sku');
            setSkuDraft(v);
          }}
          onBlur={() => blurs.handleBlur('sku')}
          error={errors.sku}
          inputRef={skuRef}
        />

        <NameField
          value={values.name}
          isReadOnly={pending}
          onChange={(v) => {
            startEntry('name');
            setNameDraft(v);
          }}
          onBlur={() => blurs.handleBlur('name')}
          error={errors.name}
          hint={`Up to ${NAME_MAX_LENGTH} characters`}
          inputRef={nameRef}
        />

        <CategoryField
          options={options}
          selectedId={values.categoryId}
          onChange={(id) => {
            startEntry('category');
            setCategoryDraft(id === product.category.id ? null : id);
          }}
          onBlur={() => blurs.handleBlur('category')}
          error={errors.category}
          isDisabled={pending}
          loading={catLoading}
          failed={catFailed}
          empty={false}
          onRetry={() => void categories.refetch()}
          triggerRef={categoryRef}
        />

        <div data-testid="product-status" {...stylex.props(s.statusRow)}>
          <span data-testid="product-status-label" {...stylex.props(s.statusLabel)}>
            Status
          </span>
          <StatusBadge active={product.is_active} />
        </div>

        <div data-testid="form-actions" {...stylex.props(s.actions)}>
          <Button
            ref={toggleRef}
            variant="secondary"
            size="field"
            data-testid={product.is_active ? 'deactivate' : 'reactivate'}
            isDisabled={pending}
            onPress={product.is_active ? () => setConfirming(true) : changeStatus}
          >
            {product.is_active ? 'Deactivate' : 'Reactivate'}
          </Button>
          <div data-testid="form-actions-main" {...stylex.props(s.group)}>
            <Button variant="secondary" size="field" data-testid="form-cancel" isDisabled={pending} onPress={onClose}>
              Cancel
            </Button>
            <Button ref={saveRef} variant="primary" size="field" type="submit" data-testid="form-save" isDisabled={pending || unchanged}>
              Save
            </Button>
          </div>
        </div>
      </Form>
      <ProductHistory productId={product.id} />
    </FormPanel>
    <ConfirmDialog
      isOpen={confirming}
      title={`Deactivate ${product.sku}?`}
      text="It will no longer be offered. You can reactivate it at any time."
      confirmLabel="Deactivate"
      onCancel={() => setConfirming(false)}
      onConfirm={() => {
        setConfirming(false);
        changeStatus();
      }}
    />
    </>
  );
}
