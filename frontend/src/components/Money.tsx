import { formatExact, formatMoney, hasHiddenPrecision } from '../lib/money';
import { PrecisionValue } from './PrecisionValue';

interface Props {
  /** The API's decimal string, never converted to a number. */
  value: string;
  currency: string;
  /** From `GET /api/currencies`. `undefined` (unknown currency): the exact value is shown, decimals are not guessed. */
  minorUnits: number | undefined;
}

/** A money amount without its currency code (that has its own column or label). */
export function Money({ value, currency, minorUnits }: Props) {
  if (minorUnits === undefined) return <span data-testid="money">{formatExact(value)}</span>;
  const display = formatMoney(value, minorUnits);
  if (!hasHiddenPrecision(value, minorUnits)) return <span data-testid="money">{display}</span>;
  return <PrecisionValue display={display} exact={formatExact(value)} currency={currency} />;
}
