/** Date rules of the text date fields. Messages are part of the contract (backend/app/catalog/rules.py). */
export const DATE_FORMAT_MESSAGE = 'Enter a date as YYYY-MM-DD';

// [0-9], not a Unicode digit class: ASCII digits only.
const ISO_DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

/**
 * Exactly `YYYY-MM-DD` naming a real day, 0001-01-01 to 9999-12-31. Counted by hand: `Date` rolls 2027-02-30 over to
 * March and treats years below 100 oddly. Valid values order correctly as plain strings.
 */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= days;
}
