import type { components } from './generated/order';

/** Problem Details as every service answers a failed request (merchant-service sends the same shape). */
type Problem = components['schemas']['Problem'];

/**
 * The body of a successful response from one of the typed clients. Any other answer throws an Error whose `cause` is
 * the response's body (usually Problem Details), read with `problemOf`; a failed connection throws as fetch does.
 */
export async function dataOf<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await request;
  if (data === undefined) throw new Error(`${response.url} answered ${String(response.status)}`, { cause: error });
  return data;
}

/** The Problem Details a request made through `dataOf` failed with, or undefined when there were none (no connection). */
export function problemOf(failure: Error): Partial<Problem> | undefined {
  const cause: unknown = failure.cause;
  return typeof cause === 'object' && cause !== null ? cause : undefined;
}
