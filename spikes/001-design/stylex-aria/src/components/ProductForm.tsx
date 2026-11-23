import * as stylex from '@stylexjs/stylex';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type RefObject } from 'react';
import {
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
  TextField,
  Button as RacButton,
  type Key,
} from 'react-aria-components';
import { CATEGORIES, CURRENCIES } from '../data';
import { color, density, font, radius, space, type } from '../tokens.stylex';
import { Button } from './Button';
import { ui } from './ui';

const s = stylex.create({
  panel: { width: 320, flexShrink: 0, padding: space.s18, display: 'flex', flexDirection: 'column' },
  form: { display: 'flex', flexDirection: 'column', gap: density.fieldGap, flexGrow: 1 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s8 },
  h2: { margin: 0, fontSize: type.h2, fontWeight: type.wXBold, letterSpacing: '-0.02em' },
  banner: { fontSize: type.small, fontWeight: type.wSemi, paddingBlock: space.s8, paddingInline: space.s12, borderRadius: radius.control },
  bannerError: { backgroundColor: color.errorBanner, color: color.onErrorBanner },
  bannerOk: { backgroundColor: color.accentSoft, color: color.onAccentSoft },
  field: { display: 'flex', flexDirection: 'column', gap: space.s5 },
  label: { fontSize: type.small, fontWeight: type.wBold, color: color.text },
  labelDisabled: { color: color.textMuted },
  input: {
    height: density.fieldHeight,
    backgroundColor: color.bg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: color.border,
    borderRadius: radius.control,
    color: color.text,
    paddingInline: space.s12,
    fontFamily: font.sans,
    fontSize: type.body,
    width: '100%',
  },
  inputMono: { fontFamily: font.mono, fontSize: type.small, fontVariantNumeric: 'tabular-nums' },
  inputRight: { textAlign: 'right' },
  inputInvalid: { borderWidth: 2, borderColor: color.errorBorder },
  inputDisabled: { backgroundColor: color.surfaceDisabled, borderColor: color.divider, color: color.textMuted },
  error: { fontSize: type.small, color: color.errorText },
  row: { display: 'flex', gap: space.s10 },
  grow: { flexGrow: 1, minWidth: 0 },
  cur: { width: 92, flexShrink: 0 },
  selectBtn: {
    height: density.fieldHeight,
    width: '100%',
    backgroundColor: color.bg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: color.border,
    borderRadius: radius.control,
    color: color.text,
    paddingInline: space.s10,
    fontFamily: font.sans,
    fontSize: type.body,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s4,
    cursor: 'pointer',
    textAlign: 'left',
  },
  popover: {
    minWidth: 'var(--trigger-width)',
    backgroundColor: color.surface,
    color: color.text,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: color.border,
    borderRadius: radius.control,
    padding: space.s4,
    boxShadow: color.panelShadow,
    fontFamily: font.sans,
    fontSize: type.body,
  },
  listbox: { outline: 'none', maxHeight: 240, overflow: 'auto' },
  option: {
    paddingBlock: space.s6,
    paddingInline: space.s10,
    borderRadius: radius.badge,
    cursor: 'pointer',
    outline: 'none',
    backgroundColor: { default: 'transparent', ':hover': color.rowHover, ':focus': color.rowHover },
  },
  optionSelected: { color: color.accentText, fontWeight: type.wBold },
  switchRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' },
  track: { width: 44, height: 24, borderRadius: radius.pill, position: 'relative', flexShrink: 0, borderWidth: 1, borderStyle: 'solid' },
  trackOn: { backgroundColor: color.accent, borderColor: color.accent },
  trackOff: { backgroundColor: color.bg, borderColor: color.textMuted },
  thumb: { position: 'absolute', top: 2, width: 18, height: 18, borderRadius: radius.pill },
  thumbOn: { insetInlineEnd: 3, backgroundColor: color.onAccent },
  thumbOff: { insetInlineStart: 3, backgroundColor: color.textMuted },
  spacer: { flexGrow: 1 },
  actions: { display: 'flex', gap: space.s8, justifyContent: 'flex-end', paddingTop: space.s8 },
  switchRoot: { outline: 'none' },
});

export interface FormValues {
  sku: string;
  name: string;
  category: string;
  currency: string;
  price: string;
  active: boolean;
}

type FieldName = 'sku' | 'name' | 'price';
const FIELD_ORDER: readonly FieldName[] = ['sku', 'name', 'price'];

const EMPTY: FormValues = { sku: '', name: '', category: 'Hardware', currency: 'USD', price: '', active: true };
const INVALID_EXAMPLE: FormValues = { ...EMPTY, sku: 'srv r740', name: '', price: '12.34567' };

/** Validation: returns messages for invalid fields only. Format checks only, no money maths. */
export function validate(v: FormValues): Partial<Record<FieldName, string>> {
  const e: Partial<Record<FieldName, string>> = {};
  if (!/^[A-Z0-9-]{3,20}$/.test(v.sku)) e.sku = 'SKU must be 3–20 characters: A–Z, 0–9, hyphen';
  if (v.name.trim() === '') e.name = 'Name is required';
  if (v.price.trim() === '') e.price = 'List price is required';
  else if (!/^\d+(\.\d+)?$/.test(v.price)) e.price = 'Enter a number, e.g. 1249.99';
  else if (!/^\d+(\.\d{1,4})?$/.test(v.price)) e.price = 'At most 4 decimal places';
  return e;
}

export interface ProductFormHandle {
  focusFirst: () => void;
}

interface TextFieldBoxProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur: () => void;
  error?: string | undefined;
  inputRef?: RefObject<HTMLInputElement>;
  mono?: boolean;
  right?: boolean;
  testId: string;
  required?: boolean;
}

function TextFieldBox({ label, value, onChange, onBlur, error, inputRef, mono, right, testId, required }: TextFieldBoxProps) {
  return (
    <TextField value={value} onChange={onChange} onBlur={onBlur} isInvalid={!!error} isRequired={required} validationBehavior="aria" {...stylex.props(s.field)}>
      <Label {...stylex.props(s.label)}>{label}</Label>
      <Input ref={inputRef} data-testid={testId} {...stylex.props(s.input, mono && s.inputMono, right && s.inputRight, !!error && s.inputInvalid, ui.focusRing)} />
      <FieldError {...stylex.props(s.error)} data-testid={`${testId}-error`}>
        {error}
      </FieldError>
    </TextField>
  );
}

function SelectBox({ label, value, options, onChange, testId }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void; testId: string }) {
  return (
    <Select selectedKey={value} onSelectionChange={(k: Key | null) => k !== null && onChange(String(k))} {...stylex.props(s.field)}>
      <Label {...stylex.props(s.label)}>{label}</Label>
      <RacButton data-testid={testId} {...stylex.props(s.selectBtn, ui.focusRing)}>
        <SelectValue />
        <span aria-hidden="true">{'▾'}</span>
      </RacButton>
      <Popover placement="bottom start" offset={4} {...stylex.props(s.popover)}>
        <ListBox {...stylex.props(s.listbox)}>
          {options.map((o) => (
            <ListBoxItem
              key={o}
              id={o}
              textValue={o}
              className={({ isSelected }) => stylex.props(s.option, isSelected && s.optionSelected).className ?? ''}
            >
              {o}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}

interface ProductFormProps {
  onErrorCount: (n: number) => void;
}

export const ProductForm = forwardRef<ProductFormHandle, ProductFormProps>(function ProductForm({ onErrorCount }, ref) {
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const refs: Record<FieldName, RefObject<HTMLInputElement>> = {
    sku: useRef<HTMLInputElement>(null),
    name: useRef<HTMLInputElement>(null),
    price: useRef<HTMLInputElement>(null),
  };

  const errors = validate(values);
  const visible = (f: FieldName): string | undefined => (touched[f] || submitted ? errors[f] : undefined);
  const visibleCount = FIELD_ORDER.filter((f) => visible(f)).length;
  // Header badge mirrors what the user can currently see as errors.
  useEffect(() => onErrorCount(visibleCount), [visibleCount, onErrorCount]);

  useImperativeHandle(ref, () => ({ focusFirst: () => refs.sku.current?.focus() }));

  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => {
    setSaved(false);
    setValues((p) => ({ ...p, [k]: v }));
  };
  const blur = (f: FieldName) => setTouched((t) => ({ ...t, [f]: true }));

  const focusFirstInvalid = (errs: Partial<Record<FieldName, string>>) => {
    const first = FIELD_ORDER.find((f) => errs[f]);
    if (first) refs[first].current?.focus();
    return first;
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const first = focusFirstInvalid(validate(values));
    if (!first) {
      setSaved(true);
      setValues(EMPTY);
      setTouched({});
      setSubmitted(false);
    }
  };

  const reset = () => {
    setValues(EMPTY);
    setTouched({});
    setSubmitted(false);
    setSaved(false);
  };

  const fillInvalid = () => {
    setValues(INVALID_EXAMPLE);
    setSaved(false);
    setSubmitted(true);
    focusFirstInvalid(validate(INVALID_EXAMPLE));
  };

  return (
    <section aria-labelledby="form-title" data-testid="product-form-panel" {...stylex.props(ui.panel, s.panel)}>
      <Form onSubmit={onSubmit} validationBehavior="aria" data-testid="product-form" {...stylex.props(s.form)}>
        <div {...stylex.props(s.titleRow)}>
          <h2 id="form-title" {...stylex.props(s.h2)}>New product</h2>
          <Button variant="surface" size="chip" onPress={fillInvalid} data-testid="fill-invalid">
            Fill invalid example
          </Button>
        </div>
        {submitted && visibleCount > 0 && (
          <div role="alert" data-testid="error-banner" {...stylex.props(s.banner, s.bannerError)}>
            {visibleCount} {visibleCount === 1 ? 'field needs' : 'fields need'} fixing
          </div>
        )}
        {saved && (
          <div role="status" data-testid="saved-banner" {...stylex.props(s.banner, s.bannerOk)}>
            Product saved (mock only, nothing is stored)
          </div>
        )}
        <TextFieldBox label="SKU *" required value={values.sku} onChange={(v) => set('sku', v)} onBlur={() => blur('sku')} error={visible('sku')} inputRef={refs.sku} mono testId="field-sku" />
        <TextFieldBox label="Name *" required value={values.name} onChange={(v) => set('name', v)} onBlur={() => blur('name')} error={visible('name')} inputRef={refs.name} testId="field-name" />
        <div {...stylex.props(s.row)}>
          <div {...stylex.props(s.grow)}>
            <SelectBox label="Category" value={values.category} options={CATEGORIES} onChange={(v) => set('category', v)} testId="field-category" />
          </div>
          <div {...stylex.props(s.cur)}>
            <SelectBox label="Currency" value={values.currency} options={CURRENCIES} onChange={(v) => set('currency', v)} testId="field-currency" />
          </div>
        </div>
        <TextFieldBox label="List price *" required value={values.price} onChange={(v) => set('price', v)} onBlur={() => blur('price')} error={visible('price')} inputRef={refs.price} mono right testId="field-price" />
        <TextField isDisabled value={'Standard 2026 · USD'} {...stylex.props(s.field)}>
          <Label {...stylex.props(s.label, s.labelDisabled)}>Price book (read-only)</Label>
          <Input data-testid="field-pricebook" {...stylex.props(s.input, s.inputDisabled)} />
        </TextField>
        <Switch isSelected={values.active} onChange={(v) => set('active', v)} data-testid="field-active" {...stylex.props(s.switchRow)}>
          {({ isSelected, isFocusVisible }) => (
            <>
              <span {...stylex.props(s.label)}>Active</span>
              <span {...stylex.props(s.track, isSelected ? s.trackOn : s.trackOff, isFocusVisible && ui.focusRingOn)}>
                <span {...stylex.props(s.thumb, isSelected ? s.thumbOn : s.thumbOff)} />
              </span>
            </>
          )}
        </Switch>
        <div {...stylex.props(s.spacer)} />
        <div {...stylex.props(s.actions)}>
          <Button variant="secondary" size="field" onPress={reset} data-testid="form-cancel">
            Cancel
          </Button>
          <Button variant="primary" size="field" type="submit" data-testid="form-save">
            Save
          </Button>
        </div>
      </Form>
    </section>
  );
});
