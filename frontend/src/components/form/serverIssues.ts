import type { FieldIssue } from '../../api/request';

export interface MappedIssues<F extends string> {
  fields: Partial<Record<F, string>>;
  /** Errors for fields the form does not have: shown in the banner, never swallowed. */
  unmapped: string[];
}

/** One mapping path for 409 and 422: `loc`'s last element (`FieldIssue.field`) picks the field slot. */
export function mapIssues<F extends string>(issues: readonly FieldIssue[], fieldMap: Readonly<Record<string, F>>): MappedIssues<F> {
  const fields: Partial<Record<F, string>> = {};
  const unmapped: string[] = [];
  for (const issue of issues) {
    const field = Object.hasOwn(fieldMap, issue.field) ? fieldMap[issue.field] : undefined;
    if (field === undefined) unmapped.push(`${issue.field}: ${issue.message}`);
    else if (fields[field] === undefined) fields[field] = issue.message;
  }
  return { fields, unmapped };
}

export function fieldsNeedFixing(count: number): string {
  return count === 1 ? '1 field needs fixing' : `${count} fields need fixing`;
}

/** Same count as the visible messages: one per field with an error. */
export function countErrors(errors: Readonly<Record<string, string | undefined>>): number {
  return Object.values(errors).filter((m) => m !== undefined).length;
}
