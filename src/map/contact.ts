// How contacts become unified contacts and back. Written from the record contact of the REST API Browser.
// Pages contradict each other on whether a contact has addresses, so they are not offered.
import { Contact, type ContactUpdate, type JsonObject } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import type { Row } from '../vendor/record.js';
import {
  emailsOf,
  emailsSent,
  emailsUnified,
  type PhoneFields,
  phonesOf,
  phonesSent,
  phonesUnified,
} from './points.js';
import {
  baseOf,
  clearedSent,
  customSent,
  entry,
  idOf,
  joinParts,
  refSent,
  statusAt,
  text,
  type UnifiedFields,
  type View,
} from './record.js';

const phones: PhoneFields = {
  work: 'phone',
  mobile: 'mobilePhone',
  home: 'homePhone',
  other: 'officePhone',
  fax: 'fax',
};

export const contactUnified: UnifiedFields = {
  id: 'id',
  dateCreated: 'createdAt',
  lastModifiedDate: 'updatedAt',
  firstName: 'firstName',
  lastName: 'lastName',
  title: 'title',
  company: 'organizationId',
  isInactive: 'status',
  ...emailsUnified,
  ...phonesUnified(phones),
};

export function contactOf(row: Row, view: View): Contact {
  const [firstName, lastName] = [text(row, 'firstName'), text(row, 'lastName')];
  const name = [firstName, lastName].filter((part) => part !== undefined).join(' ');
  return Contact.parse({
    ...baseOf(row, view),
    name: name === '' ? (text(row, 'entityId') ?? row.id) : name,
    ...entry('firstName', firstName),
    ...entry('lastName', lastName),
    ...entry('title', text(row, 'title')),
    ...entry('organizationId', idOf(row, 'company', 'organization')),
    emails: emailsOf(row),
    phones: phonesOf(row, phones),
    addresses: [],
    status: statusAt(row),
  });
}

export const contactSent = (changes: ContactUpdate, view: View, clear: readonly string[]): Outcome<JsonObject> =>
  joinParts([
    clearedSent(contactUnified, clear),
    {
      ok: true,
      value: {
        ...entry('firstName', changes.firstName),
        ...entry('lastName', changes.lastName),
        ...entry('title', changes.title),
      },
    },
    refSent('organizationId', 'company', changes.organizationId),
    emailsSent(changes.emails),
    phonesSent(changes.phones, phones),
    customSent(changes, view),
  ]);
