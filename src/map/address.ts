// The address book of a customer. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_156337267817.html (a new record with addressBook.items; the country as its two-letter code)
// The record customer-addressBookElement of the REST API Browser (defaultBilling, defaultShipping; country is a choice)
// Pages contradict each other on changing the addresses of a record that exists, so they are written on create only.
import { Address, type JsonObject } from '@gimble/core';
import { z } from 'zod';
import { linesOf, Ref, type Row } from '../vendor/record.js';
import { entry, invalid, type Part, valueAt } from './record.js';

const Text = z.string().nullish();
const Line = z.looseObject({
  defaultBilling: z.boolean().optional(),
  defaultShipping: z.boolean().optional(),
  addressBookAddress: z.looseObject({
    addr1: Text,
    addr2: Text,
    addr3: Text,
    city: Text,
    state: Text,
    zip: Text,
    country: Ref.optional().catch(undefined),
  }),
});
type Line = z.infer<typeof Line>;

function kindsOf({ defaultBilling, defaultShipping }: Line) {
  const kinds = [...(defaultBilling === true ? ['billing'] : []), ...(defaultShipping === true ? ['shipping'] : [])];
  return kinds.length === 0 ? ['other'] : kinds;
}

/** The part of an address in each text field. */
const parts = { addr1: 'line1', addr2: 'line2', addr3: 'line3', city: 'city', state: 'region', zip: 'postalCode' };

function partsOf({ addressBookAddress: held }: Line) {
  const { country, ...rest } = held;
  const values = new Map(Object.entries(rest));
  const texts = Object.entries(parts).map(([key, part]) => entry(part, values.get(key) ?? undefined));
  const countryCode = Address.unwrap().shape.countryCode.safeParse(country?.id).data;
  return Object.fromEntries(
    [...texts, entry('country', country?.refName), entry('countryCode', countryCode)].flatMap((part) =>
      Object.entries(part),
    ),
  );
}

/** An address that is the default for billing and for shipping comes once for each. */
export function addressesOf(row: Row): readonly Address[] {
  const book = linesOf(Line).safeParse(valueAt(row, 'addressBook'));
  if (!book.success) return [];
  return book.data.items.flatMap((line) => kindsOf(line).map((kind) => Address.parse({ kind, ...partsOf(line) })));
}

const lineSent = ({ kind, line1, line2, line3, city, region, postalCode, countryCode }: Address): JsonObject => ({
  defaultBilling: kind === 'billing',
  defaultShipping: kind === 'shipping',
  addressBookAddress: {
    ...entry('addr1', line1),
    ...entry('addr2', line2),
    ...entry('addr3', line3),
    ...entry('city', city),
    ...entry('state', region),
    ...entry('zip', postalCode),
    ...entry('country', countryCode),
  },
});

export function addressesSent(addresses: readonly Address[] | undefined): Part {
  if (addresses === undefined || addresses.length === 0) return { ok: true, value: {} };
  for (const [index, { kind, countryCode }] of addresses.entries()) {
    const path = `addresses.${String(index)}`;
    if (kind === 'mailing') return invalid(`${path}.kind`, 'This CRM keeps billing, shipping and other addresses.');
    if (countryCode === undefined)
      return invalid(`${path}.countryCode`, 'This CRM needs the country code of an address.');
    if (kind !== 'other' && addresses.findIndex((each) => each.kind === kind) !== index) {
      return invalid(`${path}.kind`, `This CRM keeps one ${kind} address on a record.`);
    }
  }
  return { ok: true, value: { addressBook: { items: addresses.map(lineSent) } } };
}
