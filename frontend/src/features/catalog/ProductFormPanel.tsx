import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type CompositionEvent, type KeyboardEvent, type PointerEvent } from 'react';
import {
  Button as RacButton,
  FieldError,
  Form,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
  Switch,
  Text,
  TextField,
} from 'react-aria-components';
import { useCategories } from '../../api/categories';
import { ProductCreateError, useCreateProduct } from '../../api/products';
import { Button } from '../../components/Button';
import { ui } from '../../design/ui';
import {
  defaultCategoryId,
  errorCount,
  fieldsNeedFixing,
  firstInvalid,
  mapServerIssues,
  toCreateBody,
  uppercaseSku,
  validate,
  type FieldErrors,
  type FieldName,
  type FormValues,
} from './productForm';
import { f } from './productFormStyles';

const FOCUS_RING = ui.focusRing;

function Req({ id }: { id: string }) {
  return (
    <span aria-hidden="true" data-testid={`${id}-required`} {...stylex.props(f.required)}>
      {' *'}
    </span>
  );
}

interface Props {
  /** Cancel, Escape: the page closes the panel and returns focus to "+ New product". */
  onClose: () => void;
  /** Changes when "+ New product" is pressed while the panel is already open: focus SKU again. */
  focusSignal?: number;
}

/** "New product" side panel (slice 004). One validate(values), one server-error mapping, no price fields. */
export function ProductFormPanel({ onClose, focusSignal = 0 }: Props) {
  const categories = useCategories();
  const create = useCreateProduct();

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [choice, setChoice] = useState<number | null>(null); // null = the default category
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // Focus to place once the form is editable again (a disabled Save / Select cannot take it while pending).
  const [focusAfter, setFocusAfter] = useState<{ target: FieldName | 'restore'; n: number } | null>(null);
  const handledFocus = useRef(0);
  const pending = create.isPending;

  const list = categories.data?.items ?? [];
  const categoryId = choice !== null && list.some((c) => c.id === choice) ? choice : defaultCategoryId(list);
  const values: FormValues = { sku, name, categoryId, isActive };
  const catLoading = categories.isPending || (categories.isError && categories.isFetching);
  const catFailed = categories.isError && !categories.isFetching;
  const catEmpty = categories.isSuccess && list.length === 0;

  const skuRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLButtonElement>(null);
  const activeRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const composing = useRef(false);
  const inFlight = useRef(false);
  const suppressBlur = useRef(false);
  const pressing = useRef(false);
  const pendingBlur = useRef<Set<FieldName>>(new Set());
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  });

  function focusField(field: FieldName) {
    const target = { sku: skuRef, name: nameRef, category: categoryRef, active: activeRef }[field].current;
    target?.focus();
  }

  // Opening the panel (and "+ New product" while it is open) puts the caret in SKU.
  useEffect(() => {
    skuRef.current?.focus();
  }, [focusSignal]);

  // After a failed save, once the form is editable again: first invalid field, else back to where the user was.
  useEffect(() => {
    if (focusAfter === null || pending || handledFocus.current === focusAfter.n) return;
    handledFocus.current = focusAfter.n;
    if (focusAfter.target === 'restore') {
      const last = lastFocus.current;
      const target = last && last.isConnected && !last.hasAttribute('disabled') ? last : saveRef.current;
      target?.focus();
    } else focusField(focusAfter.target);
  }, [focusAfter, pending]);

  // After a save: back to SKU for the next entry. The blur of the field that had focus must not raise "required".
  useEffect(() => {
    if (focusTick === 0) return;
    suppressBlur.current = true;
    skuRef.current?.focus();
    suppressBlur.current = false;
  }, [focusTick]);

  /**
   * React rewrites a controlled input's value (and moves the caret to the end) after the event, even when the
   * converted text equals the current state and nothing re-renders. So the caret is put back after that, in a microtask.
   */
  function restoreCaret(el: HTMLInputElement, caret: number | null) {
    if (caret === null) return;
    queueMicrotask(() => {
      if (el.isConnected) el.setSelectionRange(caret, caret);
    });
  }

  function startEntry(field?: FieldName) {
    setSaved(null);
    if (field) {
      setErrors((prev) => {
        if (prev[field] === undefined) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function changeSku(raw: string) {
    startEntry('sku');
    if (composing.current) {
      setSku(raw); // IME in progress: leave the text alone, convert on compositionend
      return;
    }
    const up = uppercaseSku(raw);
    if (skuRef.current) restoreCaret(skuRef.current, skuRef.current.selectionStart);
    setSku(up);
  }

  function endComposition(e: CompositionEvent<HTMLInputElement>) {
    composing.current = false;
    const el = e.currentTarget;
    const up = uppercaseSku(el.value);
    if (up !== el.value) {
      // Order matters: React renders this update in its own microtask, so the caret restore must be queued after it.
      const caret = el.selectionStart;
      setSku(up);
      restoreCaret(el, caret);
    }
  }

  /** Blur adds a client error; it never clears one (a server error stays until its field is edited). */
  function applyBlur(fields: Iterable<FieldName>) {
    const found = validate(valuesRef.current);
    setErrors((prev) => {
      const next = { ...prev };
      for (const field of fields) {
        const message = found[field];
        if (message !== undefined && next[field] === undefined) next[field] = message;
      }
      return next;
    });
  }

  function handleBlur(field: FieldName) {
    if (suppressBlur.current) return;
    if (pressing.current) pendingBlur.current.add(field);
    else applyBlur([field]);
  }

  // A blur error adds a line and moves everything below it. If that happened between pointer-down and pointer-up on
  // a button, the click would be lost. So while the pointer is down on anything but a text field, blur errors wait
  // until the click has finished.
  function pointerDown(e: PointerEvent<HTMLElement>) {
    if (e.target instanceof Element && e.target.closest('input, textarea')) return;
    pressing.current = true;
    const release = () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      setTimeout(() => {
        pressing.current = false;
        const fields = [...pendingBlur.current];
        pendingBlur.current.clear();
        if (fields.length > 0) applyBlur(fields);
      }, 0);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
  }

  function submit() {
    if (inFlight.current || pending) return;
    const found = validate(values);
    const body = toCreateBody(values);
    const first = firstInvalid(found);
    pendingBlur.current.clear(); // Save validates everything itself; a deferred blur must not fire on a form we reset
    setSaved(null);
    setFormError(null);
    if (first || body === null) {
      setAttempted(true);
      setErrors(found);
      if (first) focusField(first);
      return;
    }
    inFlight.current = true;
    lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    create.mutate(body, {
      onSuccess: (product) => {
        pendingBlur.current.clear();
        setSku('');
        setName('');
        setChoice(null);
        setIsActive(true);
        setErrors({});
        setAttempted(false);
        setFormError(null);
        setSaved(`Product ${product.sku} created`);
        setFocusTick((n) => n + 1);
      },
      onError: (err) => {
        const issues = err instanceof ProductCreateError ? err.issues : [];
        if (issues.length > 0) {
          const mapped = mapServerIssues(issues);
          setErrors(mapped.fields);
          setAttempted(true);
          setFormError(mapped.unmapped.length > 0 ? mapped.unmapped.join(' ') : null);
          setFocusAfter((prev) => ({ target: firstInvalid(mapped.fields) ?? 'restore', n: (prev?.n ?? 0) + 1 }));
        } else {
          setFormError(`Could not create the product. ${err.message}`);
          setFocusAfter((prev) => ({ target: 'restore', n: (prev?.n ?? 0) + 1 }));
        }
      },
      onSettled: () => {
        inFlight.current = false;
      },
    });
  }

  function keyDown(e: KeyboardEvent<HTMLElement>) {
    // An open Category popover handles (and stops) its own Escape; only an unhandled Escape closes the panel.
    if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing && !pending) onClose();
  }

  const count = errorCount(errors);
  const showCount = attempted && count > 0;

  return (
    <section
      aria-labelledby="product-form-title"
      data-testid="product-form"
      onKeyDown={keyDown}
      onPointerDownCapture={pointerDown}
      {...stylex.props(ui.panel, f.panel)}
    >
      <h2 id="product-form-title" data-testid="product-form-title" {...stylex.props(f.title)}>
        New product
      </h2>
      {/* One always-mounted live region announces the message once; the banner inside it is plain markup. */}
      <div role="status" data-testid="saved-status" {...stylex.props(f.live)}>
        {saved !== null && (
          <div data-testid="saved-banner" {...stylex.props(f.banner, f.bannerSaved)}>
            <p data-testid="saved-banner-text" {...stylex.props(f.bannerLine)}>
              {saved}
            </p>
          </div>
        )}
      </div>
      {(showCount || formError !== null) && (
        <div role="alert" data-testid="error-banner" {...stylex.props(f.banner, f.bannerError)}>
          {showCount && (
            <p data-testid="error-banner-count" {...stylex.props(f.bannerLine)}>
              {fieldsNeedFixing(count)}
            </p>
          )}
          {formError !== null && (
            <p data-testid="error-banner-message" {...stylex.props(f.bannerLine)}>
              {formError}
            </p>
          )}
        </div>
      )}
      <Form
        validationBehavior="aria"
        data-testid="product-form-body"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        {...stylex.props(f.form)}
      >
        <TextField
          value={sku}
          isReadOnly={pending}
          onChange={changeSku}
          onBlur={() => handleBlur('sku')}
          isRequired
          isInvalid={errors.sku !== undefined}
          validationBehavior="aria"
          autoComplete="off"
          data-testid="field-sku"
          {...stylex.props(f.field)}
        >
          <Label data-testid="field-sku-label" {...stylex.props(f.label)}>
            SKU
            <Req id="field-sku" />
          </Label>
          <Input
            ref={skuRef}
            autoCapitalize="characters"
            spellCheck={false}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={endComposition}
            data-testid="field-sku-input"
            {...stylex.props(f.input, f.mono, errors.sku !== undefined && f.invalid, FOCUS_RING)}
          />
          <Text slot="description" data-testid="field-sku-hint" {...stylex.props(f.hint)}>
            A–Z, 0–9 and single hyphens, 3–20 characters
          </Text>
          <FieldError data-testid="field-sku-error" {...stylex.props(f.error)}>
            {errors.sku}
          </FieldError>
        </TextField>

        <TextField
          value={name}
          isReadOnly={pending}
          onChange={(v: string) => {
            startEntry('name');
            setName(v);
          }}
          onBlur={() => handleBlur('name')}
          isRequired
          isInvalid={errors.name !== undefined}
          validationBehavior="aria"
          autoComplete="off"
          data-testid="field-name"
          {...stylex.props(f.field)}
        >
          <Label data-testid="field-name-label" {...stylex.props(f.label)}>
            Name
            <Req id="field-name" />
          </Label>
          <Input
            ref={nameRef}
            data-testid="field-name-input"
            {...stylex.props(f.input, errors.name !== undefined && f.invalid, FOCUS_RING)}
          />
          <Text slot="description" data-testid="field-name-hint" {...stylex.props(f.hint)}>
            Up to 120 characters
          </Text>
          <FieldError data-testid="field-name-error" {...stylex.props(f.error)}>
            {errors.name}
          </FieldError>
        </TextField>

        <div data-testid="field-category-group" {...stylex.props(f.field)}>
          <Select
            selectedKey={categoryId}
            onSelectionChange={(key) => {
              startEntry('category');
              setChoice(typeof key === 'number' ? key : null);
            }}
            onBlur={() => handleBlur('category')}
            isRequired
            isDisabled={pending}
            isInvalid={errors.category !== undefined}
            validationBehavior="aria"
            placeholder={catLoading ? 'Loading categories…' : catFailed ? 'Unavailable' : 'Select a category'}
            data-testid="field-category"
            {...stylex.props(f.field)}
          >
            <Label data-testid="field-category-label" {...stylex.props(f.label)}>
              Category
              <Req id="field-category" />
            </Label>
            <RacButton
              ref={categoryRef}
              data-testid="field-category-trigger"
              className={({ isDisabled }) =>
                stylex.props(f.input, f.trigger, errors.category !== undefined && f.invalid, isDisabled && f.inputDisabled, FOCUS_RING)
                  .className ?? ''
              }
            >
              <SelectValue data-testid="field-category-value" {...stylex.props(f.triggerValue)} />
              <span aria-hidden="true" data-testid="field-category-caret">
                ▾
              </span>
            </RacButton>
            <FieldError data-testid="field-category-error" {...stylex.props(f.error)}>
              {errors.category}
            </FieldError>
            <Popover data-testid="category-popover" {...stylex.props(f.popover)}>
              <ListBox
                items={list}
                aria-label="Category"
                renderEmptyState={() => (
                  <div data-testid="category-listbox-empty" {...stylex.props(f.option)}>
                    {catLoading ? 'Loading categories…' : 'No categories to choose from'}
                  </div>
                )}
                data-testid="category-listbox"
                {...stylex.props(f.listbox)}
              >
                {(c) => (
                  <ListBoxItem
                    id={c.id}
                    textValue={c.name}
                    data-testid={`category-option-${c.id}`}
                    className={({ isFocused, isSelected }) =>
                      stylex.props(f.option, isFocused && f.optionFocused, isSelected && f.optionSelected).className ?? ''
                    }
                  >
                    {c.name}
                  </ListBoxItem>
                )}
              </ListBox>
            </Popover>
          </Select>
          {catLoading && (
            <p role="status" data-testid="category-loading" {...stylex.props(f.notice)}>
              Loading categories…
            </p>
          )}
          {catFailed && (
            <div role="alert" data-testid="category-load-error" {...stylex.props(f.notice, f.noticeError)}>
              <span data-testid="category-load-error-text">Could not load categories.</span>
              <Button variant="secondary" size="chip" data-testid="category-retry" onPress={() => void categories.refetch()}>
                Retry
              </Button>
            </div>
          )}
          {catEmpty && (
            <p data-testid="category-empty" {...stylex.props(f.notice)}>
              There are no categories yet, so a product cannot be saved.
            </p>
          )}
        </div>

        <div {...stylex.props(f.field)} data-testid="field-active-group">
          <Switch
            isSelected={isActive}
            isReadOnly={pending}
            onChange={(v) => {
              startEntry('active');
              setIsActive(v);
            }}
            inputRef={activeRef}
            data-testid="field-active"
            {...stylex.props(f.switchRoot)}
          >
            {({ isSelected, isFocusVisible }) => (
              <>
                <span
                  aria-hidden="true"
                  data-testid="field-active-track"
                  {...stylex.props(f.track, isSelected ? f.trackOn : f.trackOff, isFocusVisible && ui.focusRingOn)}
                >
                  <span data-testid="field-active-thumb" {...stylex.props(f.thumb, isSelected ? f.thumbOn : f.thumbOff)} />
                </span>
                <span data-testid="field-active-label" {...stylex.props(f.switchLabel)}>
                  Active
                </span>
              </>
            )}
          </Switch>
          {errors.active !== undefined && (
            <p data-testid="field-active-error" {...stylex.props(f.error)}>
              {errors.active}
            </p>
          )}
        </div>

        <div data-testid="form-actions" {...stylex.props(f.actions)}>
          <Button variant="secondary" size="field" data-testid="form-cancel" isDisabled={pending} onPress={onClose}>
            Cancel
          </Button>
          <Button ref={saveRef} variant="primary" size="field" type="submit" data-testid="form-save" isDisabled={create.isPending}>
            Save
          </Button>
        </div>
      </Form>
    </section>
  );
}
