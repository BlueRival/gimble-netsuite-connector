// How records are asked for. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1540810951.html and section_156414087576.html (a list gives ids only, 1000 at most, from an offset that is
// a multiple of the limit)
// D section_1545141500.html (GET of one record)
import { fail, type FieldsContext, type HttpRequest, type Outcome } from '@gimble/core/connector';
import type { RemoteId } from '@gimble/core';
import { z } from 'zod';
import { rest } from './api.js';
import { classify } from './classify.js';
import { IdPage } from './vendor/record.js';

/** The most ids the vendor gives in one answer. */
export const maxIds = 1000;

export interface Asked {
  readonly operation: string;
  /** The name of the record type, such as `customer`. */
  readonly record: string;
  readonly query?: Readonly<Record<string, string>>;
}

export const request = (ctx: FieldsContext, { operation, record, query = {} }: Asked, id?: string): HttpRequest => ({
  method: 'GET',
  url: rest(ctx.credentials, id === undefined ? record : `${record}/${id}`),
  operation,
  retrySafe: true,
  auth: 'grant',
  headers: { accept: 'application/json' },
  query,
});

export interface Span {
  readonly limit: number;
  readonly offset: number;
  /** The condition, in the language of the vendor. */
  readonly q?: string | undefined;
}

/** One page of ids, and where the next one starts. */
export async function readIds(
  ctx: FieldsContext,
  asked: Omit<Asked, 'query'>,
  { limit, offset, q }: Span,
): Promise<Outcome<{ readonly ids: readonly RemoteId[]; readonly next?: number }>> {
  const query = { ...(q === undefined ? {} : { q }), limit: String(limit), offset: String(offset) };
  const got = await ctx.http.json(request(ctx, { ...asked, query }), IdPage, classify);
  if (!got.ok) return got;
  const { items, hasMore, offset: start } = got.value.value;
  return { ok: true, value: { ids: items.map(({ id }) => id), ...(hasMore ? { next: start + limit } : {}) } };
}

/** The records with these ids. One that was deleted since its id was read is left out. */
export async function readEach<T>(
  ctx: FieldsContext,
  asked: Asked & { readonly ids: readonly string[] },
  schema: z.ZodType<T>,
): Promise<Outcome<readonly T[]>> {
  const answers = await Promise.all(asked.ids.map((id) => ctx.http.json(request(ctx, asked, id), schema, classify)));
  const found: T[] = [];
  for (const answer of answers) {
    if (answer.ok) found.push(answer.value.value);
    else if (answer.error.code !== 'not_found') return answer;
  }
  return { ok: true, value: found };
}

/** Every record of a type of which an account has few, such as its currencies. */
export async function readAll<T>(
  ctx: FieldsContext,
  asked: Omit<Asked, 'query'>,
  schema: z.ZodType<T>,
): Promise<Outcome<readonly T[]>> {
  const ids: string[] = [];
  let offset: number | undefined = 0;
  while (offset !== undefined) {
    const page: Awaited<ReturnType<typeof readIds>> = await readIds(ctx, asked, { limit: maxIds, offset });
    if (!page.ok) return page;
    const { next } = page.value;
    if (next !== undefined && next <= offset) return fail('response_invalid', 'The CRM gave the same page twice.');
    ids.push(...page.value.ids);
    offset = next;
  }
  return readEach(ctx, { ...asked, ids }, schema);
}

/** A text of a condition, in quotation marks. How to write a quotation mark inside one is not documented. */
export const quoted = (value: string) => (value.includes('"') ? undefined : `"${value}"`);
