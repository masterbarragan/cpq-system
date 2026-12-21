/** Name rules shared by the product, category and price book forms. Messages are part of the contract (backend/app/catalog/rules.py). */
export const NAME_REQUIRED_MESSAGE = 'Name is required';
export const NAME_INVALID_MESSAGE = 'Name contains invalid characters';
export const nameTooLongMessage = (max: number) => `At most ${max} characters`;

/** Name as the server sees it: trimmed. Length is counted in code points (Python `len`), not UTF-16 units. */
export function trimmedName(name: string): string {
  return name.trim();
}

/** First broken rule, in the server's order: required, invalid characters (control / lone surrogate), length. */
export function validateName(name: string, max: number): string | undefined {
  const trimmed = trimmedName(name);
  if (trimmed === '') return NAME_REQUIRED_MESSAGE;
  if (/[\p{Cc}\p{Cs}]/u.test(trimmed)) return NAME_INVALID_MESSAGE;
  if ([...trimmed].length > max) return nameTooLongMessage(max);
  return undefined;
}
