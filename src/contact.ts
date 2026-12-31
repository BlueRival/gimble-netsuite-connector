// Contacts as unified contacts. Written from the record contact of the REST API Browser.
import type { Contact, ContactCreate, ContactUpdate } from '@gimble/core';
import type { FeatureOf, ObjectHandler } from '@gimble/core/connector';
import { common, readOnly, readWrite, required, unreadable } from './features.js';
import { contactOf, contactSent } from './map/contact.js';
import { recordHandlers } from './records.js';
import { emailSearch } from './search.js';

const handlers = recordHandlers<Contact, ContactUpdate>({
  objectType: 'contact',
  record: 'contact',
  read: contactOf,
  sent: contactSent,
  archives: true,
});

export const contacts: ObjectHandler<Contact, ContactCreate, ContactUpdate> = {
  ...handlers,
  search: emailSearch(handlers.search),
};

export const contactFeatures: FeatureOf<'contact'> = {
  ...common,
  searchFields: ['email'],
  searchConsistency: 'immediate',
  customFields: true,
  fields: {
    name: readOnly,
    firstName: readWrite,
    lastName: required,
    title: readWrite,
    ownerId: unreadable,
    organizationId: readWrite,
    birthday: unreadable,
    emails: readWrite,
    phones: readWrite,
    addresses: unreadable,
    status: readOnly,
  },
};
