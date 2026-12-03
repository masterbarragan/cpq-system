import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { Form } from 'react-aria-components';
import { useCreateCategory, useRenameCategory, useSetCategoryActive, type Category } from '../../api/categories';
import { SubmitError } from '../../api/request';
import { StatusBadge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { FormPanel } from '../../components/form/FormPanel';
import { NameField } from '../../components/form/NameField';
import { f } from '../../components/form/formStyles';
import { trimmedName } from '../../components/form/nameRules';
import { countErrors } from '../../components/form/serverIssues';
import { useDeferredBlur } from '../../components/form/useDeferredBlur';
import { useFailureFocus } from '../../components/form/useFailureFocus';
import { color, space, type } from '../../design/tokens.stylex';
import { CATEGORY_NAME_MAX, mapCategoryIssues, usageLine, validateCategory, type CategoryFieldErrors } from './categoryRules';

const s = stylex.create({
  meta: { display: 'flex', flexDirection: 'column', gap: space.s6 },
  statusRow: { display: 'flex', alignItems: 'center', gap: space.s8 },
  statusLabel: { fontSize: type.small, fontWeight: type.wBold, color: color.text },
  usage: { margin: 0, fontSize: type.small, color: color.textMuted },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: space.s8 },
  actionsSplit: { justifyContent: 'space-between' },
  group: { display: 'flex', flexWrap: 'wrap', gap: space.s8 },
});

interface Props {
  /** The category being edited; null for the "New category" form. */
  category: Category | null;
  /** Cancel, Escape: the page closes the panel and returns focus. */
  onClose: () => void;
  /** Changes when "+ New category" is pressed while the new-category panel is open: focus Name again. */
  focusSignal?: number;
}

type FocusAfter = { target: 'name' | 'toggle'; n: number };

/**
 * One form for "New category" and "Edit category" (slice 007), built on the shared panel shell, name field, blur
 * deferral and failure focus of slice 004. The edit panel remounts per category (the page keys it by id), so nothing
 * of one category, and no late reply for it, can reach another.
 */
export function CategoryForm({ category, onClose, focusSignal = 0 }: Props) {
  const create = useCreateCategory();
  const rename = useRenameCategory();
  const setActive = useSetCategoryActive();
  const editing = category !== null;
  const pending = create.isPending || rename.isPending || setActive.isPending;

  // null = untouched: the field shows the stored name, so a refresh of the category is reflected until the user types.
  const [draft, setDraft] = useState<string | null>(null);
  const [errors, setErrors] = useState<CategoryFieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // Focus to place once the form is editable again after a success (a disabled button cannot take it while pending).
  const [after, setAfter] = useState<FocusAfter | null>(null);
  const handledAfter = useRef(0);
  const inFlight = useRef(false);

  const name = draft ?? category?.name ?? '';
  const unchanged = category !== null && trimmedName(name) === category.name;
  const nameRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const nameValue = useRef(name);
  useEffect(() => {
    nameValue.current = name;
  });

  const failureFocus = useFailureFocus<'name'>({ pending, focusField: () => nameRef.current?.focus(), fallback: nameRef });
  const blurs = useDeferredBlur<'name'>((fields) => {
    const found = validateCategory(nameValue.current);
    setErrors((prev) => (fields.includes('name') && found.name !== undefined && prev.name === undefined ? { ...prev, name: found.name } : prev));
  });

  // Opening the panel (and "+ New category" while it is open) puts the caret in Name.
  useEffect(() => {
    nameRef.current?.focus();
  }, [focusSignal]);

  useEffect(() => {
    if (after === null || pending || handledAfter.current === after.n) return;
    handledAfter.current = after.n;
    blurs.withoutBlur(() => (after.target === 'toggle' ? toggleRef.current : nameRef.current)?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [after, pending]);

  /** The next action starts: the previous success banner and any error banner text go. */
  function startAction() {
    setSaved(null);
    setFormError(null);
  }

  function handleFailure(err: Error, verb: string) {
    const issues = err instanceof SubmitError ? err.issues : [];
    if (issues.length > 0) {
      const mapped = mapCategoryIssues(issues);
      setErrors(mapped.fields);
      setAttempted(true);
      setFormError(mapped.unmapped.length > 0 ? mapped.unmapped.join(' ') : null);
      failureFocus.request(mapped.fields.name !== undefined ? 'name' : 'restore');
    } else if (err instanceof SubmitError && err.detail !== null) {
      // Wrong state (409), or the category vanished (404, the panel then switches to "not found" by itself).
      setFormError(err.detail);
      failureFocus.request('restore');
    } else {
      setFormError(`Could not ${verb} the category. ${err.message}`);
      failureFocus.request('restore');
    }
  }

  function save() {
    if (inFlight.current || pending || unchanged) return;
    const found = validateCategory(name);
    blurs.clearHeld();
    startAction();
    if (found.name !== undefined) {
      setAttempted(true);
      setErrors(found);
      nameRef.current?.focus();
      return;
    }
    const trimmed = trimmedName(name);
    inFlight.current = true;
    failureFocus.remember();
    const settled = {
      onSettled: () => {
        inFlight.current = false;
      },
    };
    if (category === null) {
      create.mutate(trimmed, {
        onSuccess: (made) => {
          blurs.clearHeld();
          setDraft(null);
          setErrors({});
          setAttempted(false);
          setSaved(`Category ${made.name} created`);
          setAfter((prev) => ({ target: 'name', n: (prev?.n ?? 0) + 1 }));
        },
        onError: (err) => handleFailure(err, 'create'),
        ...settled,
      });
    } else {
      rename.mutate(
        { id: category.id, name: trimmed },
        {
          onSuccess: (renamed) => {
            blurs.clearHeld();
            setDraft(null);
            setErrors({});
            setAttempted(false);
            setSaved(`Category ${renamed.name} updated`);
            setAfter((prev) => ({ target: 'name', n: (prev?.n ?? 0) + 1 }));
          },
          onError: (err) => handleFailure(err, 'save'),
          ...settled,
        },
      );
    }
  }

  /** Deactivate / Reactivate: a status change only. Text typed in Name is neither saved nor lost. */
  function toggleActive() {
    if (category === null || inFlight.current || pending) return;
    startAction();
    inFlight.current = true;
    failureFocus.remember();
    const activate = !category.is_active;
    setActive.mutate(
      { id: category.id, active: activate },
      {
        onSuccess: (changed) => {
          setSaved(`Category ${changed.name} ${changed.is_active ? 'reactivated' : 'deactivated'}`);
          setAfter((prev) => ({ target: 'toggle', n: (prev?.n ?? 0) + 1 }));
        },
        onError: (err) => handleFailure(err, activate ? 'reactivate' : 'deactivate'),
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  }

  const count = countErrors(errors);

  return (
    <FormPanel
      testId="category-form"
      title={editing ? 'Edit category' : 'New category'}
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
        data-testid="category-form-body"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        {...stylex.props(f.form)}
      >
        <NameField
          value={name}
          isReadOnly={pending}
          onChange={(v) => {
            setSaved(null);
            setErrors((prev) => (prev.name === undefined ? prev : {}));
            setDraft(v);
          }}
          onBlur={() => blurs.handleBlur('name')}
          error={errors.name}
          hint={`Up to ${CATEGORY_NAME_MAX} characters`}
          inputRef={nameRef}
        />
        {category !== null && (
          <div data-testid="category-meta" {...stylex.props(s.meta)}>
            <div data-testid="category-status" {...stylex.props(s.statusRow)}>
              <span data-testid="category-status-label" {...stylex.props(s.statusLabel)}>
                Status
              </span>
              <StatusBadge active={category.is_active} />
            </div>
            <p data-testid="category-usage" {...stylex.props(s.usage)}>
              {usageLine(category.product_count)}
            </p>
          </div>
        )}
        <div data-testid="form-actions" {...stylex.props(s.actions, category !== null && s.actionsSplit)}>
          {category !== null && (
            <Button
              ref={toggleRef}
              variant="secondary"
              size="field"
              data-testid={category.is_active ? 'deactivate' : 'reactivate'}
              isDisabled={pending}
              onPress={toggleActive}
            >
              {category.is_active ? 'Deactivate' : 'Reactivate'}
            </Button>
          )}
          <div data-testid="form-actions-main" {...stylex.props(s.group)}>
            <Button variant="secondary" size="field" data-testid="form-cancel" isDisabled={pending} onPress={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="field" type="submit" data-testid="form-save" isDisabled={pending || unchanged}>
              Save
            </Button>
          </div>
        </div>
      </Form>
    </FormPanel>
  );
}
