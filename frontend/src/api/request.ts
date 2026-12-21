/** Shared plumbing of the typed API client: error classes, FastAPI error parsing, JSON requests. */

export class ApiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** One entry of the FastAPI `detail[]` array; `field` is the last element of `loc`. */
export interface FieldIssue {
  field: string;
  message: string;
}

/**
 * A failed create / update / status change. Two body shapes exist and both are read:
 * `detail[]` (422 and duplicate 409) fills `issues`; a string `detail` (wrong-state 409, 404, 405) fills `detail`.
 */
export class SubmitError extends ApiError {
  readonly issues: readonly FieldIssue[];
  readonly detail: string | null;
  constructor(message: string, status: number | null, issues: readonly FieldIssue[] = [], detail: string | null = null) {
    super(message, status);
    this.name = 'SubmitError';
    this.issues = issues;
    this.detail = detail;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Reads `{"detail":[{"loc":[...,"field"],"msg":"..."}]}`; anything else yields no issues. */
export function parseIssues(body: unknown): FieldIssue[] {
  if (!isRecord(body) || !Array.isArray(body.detail)) return [];
  const issues: FieldIssue[] = [];
  for (const entry of body.detail as unknown[]) {
    if (!isRecord(entry) || typeof entry.msg !== 'string' || !Array.isArray(entry.loc)) continue;
    const last = (entry.loc as unknown[]).at(-1);
    issues.push({ field: String(last ?? ''), message: entry.msg });
  }
  return issues;
}

/** Reads `{"detail":"Category 99 not found"}`; anything else yields null. */
export function parseDetail(body: unknown): string | null {
  return isRecord(body) && typeof body.detail === 'string' ? body.detail : null;
}

async function failure(res: Response): Promise<SubmitError> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return new SubmitError(`The API answered with status ${res.status}.`, res.status, parseIssues(body), parseDetail(body));
}

/** GET with a JSON answer. Network failures and non-2xx answers throw an ApiError. */
export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('The API is not reachable.', null);
  }
  if (!res.ok) throw new ApiError(`The API answered with status ${res.status}.`, res.status);
  return (await res.json()) as T;
}

/** POST / PATCH with an optional JSON body. Network failures and non-2xx answers throw a SubmitError. */
export async function sendJson<T>(method: 'POST' | 'PATCH', url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new SubmitError('The API is not reachable.', null);
  }
  if (!res.ok) throw await failure(res);
  return (await res.json()) as T;
}
