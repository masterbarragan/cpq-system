import type { RefObject } from 'react';
import { DateTextField } from '../../components/form/DateTextField';
import { NameField } from '../../components/form/NameField';
import { PRICE_BOOK_NAME_MAX, type PriceBookField, type PriceBookFieldErrors, type PriceBookValues } from './priceBookRules';

interface Props {
  values: PriceBookValues;
  errors: PriceBookFieldErrors;
  isReadOnly: boolean;
  onChange: (field: PriceBookField, value: string) => void;
  onBlur: (field: PriceBookField) => void;
  nameRef: RefObject<HTMLInputElement>;
  validFromRef: RefObject<HTMLInputElement>;
  validToRef: RefObject<HTMLInputElement>;
}

/** Name, Valid from and Valid to: the same fields in "New price book" (slice 016) and "Edit price book" (slice 021). */
export function PriceBookFields({ values, errors, isReadOnly, onChange, onBlur, nameRef, validFromRef, validToRef }: Props) {
  return (
    <>
      <NameField
        value={values.name}
        isReadOnly={isReadOnly}
        onChange={(v) => onChange('name', v)}
        onBlur={() => onBlur('name')}
        error={errors.name}
        hint={`Up to ${PRICE_BOOK_NAME_MAX} characters`}
        inputRef={nameRef}
      />
      <DateTextField
        name="valid-from"
        label="Valid from"
        value={values.validFrom}
        isRequired
        isReadOnly={isReadOnly}
        onChange={(v) => onChange('validFrom', v)}
        onBlur={() => onBlur('validFrom')}
        error={errors.validFrom}
        inputRef={validFromRef}
      />
      <DateTextField
        name="valid-to"
        label="Valid to"
        value={values.validTo}
        isReadOnly={isReadOnly}
        onChange={(v) => onChange('validTo', v)}
        onBlur={() => onBlur('validTo')}
        error={errors.validTo}
        hint="Leave empty for no end date"
        inputRef={validToRef}
      />
    </>
  );
}
