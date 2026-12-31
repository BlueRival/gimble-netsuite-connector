// Searches, written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_1545222128.html
// (IS and CONTAIN on a text; OR; AND binds tighter than OR; parentheses). Whether IS minds the case is not stated.
import type { EmailAddress, Page, SearchQuery } from '@gimble/core';
import { type CallContext, fail, normalizeEmail, type Outcome } from '@gimble/core/connector';
import { quoted } from './requests.js';
import type { Wanted } from './records.js';

type Search<Unified> = (ctx: CallContext, query: Wanted) => Promise<Outcome<Page<Unified>>>;

/** How to find records: one of these fields holds the text, and then only the records that are the same count. */
interface Match<Unified> {
  readonly fields: readonly string[];
  readonly operator: 'IS' | 'CONTAIN';
  readonly text: string;
  readonly same: (record: Unified) => boolean;
}

/** The records that match exactly. */
export async function found<Unified>(
  search: Search<Unified>,
  ctx: CallContext,
  { fields, operator, text, same, cursor }: Match<Unified> & Pick<SearchQuery, 'cursor'>,
): Promise<Outcome<Page<Unified>>> {
  const value = quoted(text);
  if (value === undefined) {
    const message = 'This CRM cannot search for a text with a quotation mark in it.';
    return fail('validation_failed', message, { issues: [{ path: 'value', message }] });
  }
  const condition = `(${fields.map((field) => `${field} ${operator} ${value}`).join(' OR ')})`;
  const page = await search(ctx, { condition, ...(cursor === undefined ? {} : { cursor }) });
  return page.ok ? { ok: true, value: { ...page.value, items: page.value.items.filter(same) } } : page;
}

/** Finds people by email address, in both fields for one. */
export const emailSearch =
  <Unified extends { readonly emails: readonly EmailAddress[] }>(search: Search<Unified>) =>
  (ctx: CallContext, { field, value, cursor }: SearchQuery): Promise<Outcome<Page<Unified>>> => {
    if (field !== 'email') return Promise.resolve(fail('unsupported', 'This CRM searches people by email only.'));
    const wanted = normalizeEmail(value);
    const same = ({ emails }: Unified) => emails.some(({ address }) => normalizeEmail(address) === wanted);
    const match = { fields: ['email', 'altEmail'], operator: 'IS', text: value.trim(), same } as const;
    return found(search, ctx, { ...match, ...(cursor === undefined ? {} : { cursor }) });
  };
