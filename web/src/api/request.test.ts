import { describe, expect, it } from 'vitest';
import { dataOf, problemOf } from './request';

const answer = <T>(status: number, body: { data?: T; error?: unknown }) =>
  Promise.resolve({ ...body, response: new Response(null, { status }) });

describe('dataOf', () => {
  it('returns the body of a successful response', async () => {
    await expect(dataOf(answer(200, { data: { id: 7 } }))).resolves.toEqual({ id: 7 });
  });

  it('throws with the error body as the cause and the status in the message when there is no data', async () => {
    const problem = { status: 422, code: 'MERCHANT_CLOSED' };
    const failure = await dataOf(answer(422, { error: problem })).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain('422');
    expect((failure as Error).cause).toBe(problem);
  });

  it('passes on a failed connection as it is', async () => {
    const offline = new TypeError('Failed to fetch');

    await expect(dataOf(Promise.reject(offline))).rejects.toBe(offline);
  });
});

describe('problemOf', () => {
  it('returns the Problem Details a request failed with', () => {
    const problem = { status: 404, code: 'MERCHANT_NOT_FOUND' };

    expect(problemOf(new Error('failed', { cause: problem }))).toBe(problem);
  });

  it.each([
    ['no cause', new Error('failed')],
    ['a text cause', new Error('failed', { cause: 'Bad Gateway' })],
    ['a null cause', new Error('failed', { cause: null })],
  ])('returns undefined for %s', (_, failure) => {
    expect(problemOf(failure)).toBeUndefined();
  });
});
