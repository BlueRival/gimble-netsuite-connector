// Employees as unified users, which can only be read. Written from the record employee of the REST API Browser, and
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_161886175135.html (the permissions it needs)
import { User } from '@gimble/core';
import { fail, type FeatureOf, normalizeEmail, type ObjectHandler } from '@gimble/core/connector';
import { readOnly, unreadable } from './features.js';
import { baseOf, entry, statusAt, text, type View } from './map/record.js';
import { recordHandlers } from './records.js';
import { found } from './search.js';
import type { Row } from './vendor/record.js';

export function userOf(row: Row, view: View): User {
  const [firstName, lastName] = [text(row, 'firstName'), text(row, 'lastName')];
  const name = [firstName, lastName].filter((part) => part !== undefined).join(' ');
  return User.parse({
    ...baseOf(row, view),
    name: name === '' ? (text(row, 'entityId') ?? row.id) : name,
    ...entry('firstName', firstName),
    ...entry('lastName', lastName),
    ...entry('email', text(row, 'email')),
    status: statusAt(row),
  });
}

const { list, get, search } = recordHandlers<User, never>({
  objectType: 'user',
  record: 'employee',
  read: userOf,
  sent: () => ({ ok: true, value: {} }),
  archives: true,
});

export const users: ObjectHandler<User, never, never> = {
  list,
  get,
  search: (ctx, { field, value, cursor }) => {
    if (field !== 'email') return Promise.resolve(fail('unsupported', 'This CRM searches users by email only.'));
    const wanted = normalizeEmail(value);
    const same = ({ email }: User) => email !== undefined && normalizeEmail(email) === wanted;
    const match = { fields: ['email'], operator: 'IS', text: value.trim(), same } as const;
    return found(search, ctx, { ...match, ...(cursor === undefined ? {} : { cursor }) });
  },
};

export const userFeatures: FeatureOf<'user'> = {
  modifiedSince: 'none',
  searchFields: ['email'],
  searchConsistency: 'immediate',
  customFields: false,
  optimisticConcurrency: false,
  fields: {
    name: readOnly,
    firstName: readOnly,
    lastName: readOnly,
    email: readOnly,
    status: readOnly,
    timeZone: unreadable,
  },
};
