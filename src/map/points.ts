// How a customer or a contact keeps phone numbers and email addresses: one field per kind. Written from the records
// customer and contact of the REST API Browser, which D section_157373386674.html links to
// D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
import { EmailAddress, PhoneNumber } from '@gimble/core';
import type { Row } from '../vendor/record.js';
import { invalid, type Part, text } from './record.js';

/** The field that holds the phone number of each kind. */
export type PhoneFields = Readonly<Partial<Record<PhoneNumber['kind'], string>>>;

/** The fields that hold email addresses, the primary one first. */
const emailFields = ['email', 'altEmail'] as const;
export const emailsUnified = Object.fromEntries(emailFields.map((key) => [key, 'emails']));
export const phonesUnified = (phones: PhoneFields) =>
  Object.fromEntries(Object.values(phones).map((key) => [key, 'phones']));

export const phonesOf = (row: Row, phones: PhoneFields): readonly PhoneNumber[] =>
  Object.entries(phones).flatMap(([kind, key]) => {
    const parsed = PhoneNumber.safeParse({ number: text(row, key), kind, primary: kind === 'work' });
    return parsed.success ? [parsed.data] : [];
  });

export const emailsOf = (row: Row): readonly EmailAddress[] =>
  emailFields.flatMap((key, index) => {
    const parsed = EmailAddress.safeParse({ address: text(row, key), kind: 'other', primary: index === 0 });
    return parsed.success ? [parsed.data] : [];
  });

/** The phone fields to send. Every kind the list leaves out is emptied. */
export function phonesSent(phones: readonly PhoneNumber[] | undefined, fields: PhoneFields): Part {
  if (phones === undefined) return { ok: true, value: {} };
  const kinds = Object.keys(fields);
  const found = new Map<string, string>(phones.map(({ kind, number }) => [kind, number]));
  if (found.size < phones.length || [...found.keys()].some((kind) => !kinds.includes(kind))) {
    const message = `This CRM keeps one number of each of these kinds: ${kinds.join(', ')}. Give no other.`;
    return invalid('phones', message);
  }
  return {
    ok: true,
    value: Object.fromEntries(Object.entries(fields).map(([kind, key]) => [key, found.get(kind) ?? null])),
  };
}

/** The email fields to send: the primary address first. A field with no address is emptied. */
export function emailsSent(emails: readonly EmailAddress[] | undefined): Part {
  if (emails === undefined) return { ok: true, value: {} };
  const most = emailFields.length;
  if (emails.length > most) return invalid('emails', `This CRM keeps ${String(most)} email addresses on a record.`);
  const sorted = emails.toSorted((a, b) => Number(b.primary) - Number(a.primary));
  const value = Object.fromEntries(emailFields.map((key, index) => [key, sorted[index]?.address ?? null]));
  return { ok: true, value };
}
