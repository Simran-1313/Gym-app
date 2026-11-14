/** Messages that come from the runtime or a library, never meant for a person. */
const TECHNICAL = /\b(undefined|null is not|is not a function|TypeError|ReferenceError|SyntaxError|Network Error|Network request failed|status code|ECONN|ETIMEDOUT|JSON|Unexpected token|AxiosError|\[object)/i;

/**
 * The text to show a member for a failure. API errors already carry
 * reviewed copy (see requestPolicy.failureMessage); our own thrown Errors
 * are written for people; anything else — runtime crashes, library
 * internals — falls back to `fallback` so stack-trace language never
 * reaches the screen. Log the original error separately if needed.
 */
export function userMessage(err: unknown, fallback: string): string {
  // ApiError (requestPolicy) — matched by shape so this file stays dependency-free.
  if (err instanceof Error && typeof (err as { kind?: unknown }).kind === 'string') {
    return err.message || fallback;
  }
  if (err instanceof Error) {
    const m = err.message?.trim();
    if (m && m.length <= 160 && !TECHNICAL.test(m)) return m;
  }
  return fallback;
}
