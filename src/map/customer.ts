// How customers become unified organizations and leads, and back. A lead, a prospect and a customer are one type of
// record, and its status says which it is. Written from the record customer of the REST API Browser, and
// D section_N1036969.html (the stages) and article_161581923822.html (a new customer)
// D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
import { type JsonObject, Lead, type LeadUpdate, Organization, type OrganizationUpdate } from '@gimble/core';
import { domainToWebsite, normalizeDomain, type Outcome } from '@gimble/core/connector';
import type { Row } from '../vendor/record.js';
import { addressesOf, addressesSent } from './address.js';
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
  idAt,
  joinParts,
  refSent,
  statusAt,
  text,
  type UnifiedFields,
  valueAt,
  type View,
} from './record.js';

const phones: PhoneFields = {
  work: 'phone',
  mobile: 'mobilePhone',
  home: 'homePhone',
  other: 'altPhone',
  fax: 'fax',
};

const shared: UnifiedFields = {
  id: 'id',
  dateCreated: 'createdAt',
  lastModifiedDate: 'updatedAt',
  url: 'website',
  salesRep: 'ownerId',
  isInactive: 'status',
  addressBook: 'addresses',
  ...emailsUnified,
  ...phonesUnified(phones),
};

export const organizationUnified: UnifiedFields = {
  ...shared,
  companyName: 'name',
  comments: 'description',
  parent: 'parentOrganizationId',
};

export const leadUnified: UnifiedFields = {
  ...shared,
  firstName: 'firstName',
  lastName: 'lastName',
  title: 'title',
  companyName: 'organizationName',
  entityStatus: 'leadStatus',
};

const fullName = (row: Row) =>
  [text(row, 'firstName'), text(row, 'lastName')].filter((part) => part !== undefined).join(' ') || undefined;

/** The name of a customer: that of the person when it is one, else that of the company. */
const nameOf = (row: Row) =>
  (valueAt(row, 'isPerson') === true ? fullName(row) : text(row, 'companyName')) ?? text(row, 'entityId') ?? row.id;

const sharedOf = (row: Row, view: View) => ({
  ...baseOf(row, view),
  name: nameOf(row),
  ...entry('website', text(row, 'url')),
  ...entry('ownerId', idAt(row, 'salesRep')),
  emails: emailsOf(row),
  phones: phonesOf(row, phones),
  addresses: addressesOf(row),
  status: statusAt(row),
});

export function organizationOf(row: Row, view: View): Organization {
  const website = text(row, 'url');
  return Organization.parse({
    type: 'company',
    ...sharedOf(row, view),
    ...entry('domain', website === undefined ? undefined : normalizeDomain(website)),
    ...entry('description', text(row, 'comments')),
    ...entry('parentOrganizationId', idAt(row, 'parent')),
  });
}

/** The unified lead. A lead that was converted is no longer in the stage of a lead, and so is no lead any more. */
export const leadOf = (row: Row, view: View): Lead =>
  Lead.parse({
    ...sharedOf(row, view),
    ...entry('firstName', text(row, 'firstName')),
    ...entry('lastName', text(row, 'lastName')),
    ...entry('title', text(row, 'title')),
    ...entry('organizationName', text(row, 'companyName')),
    ...entry('leadStatus', idAt(row, 'entityStatus')),
    converted: false,
  });

/** What an update never has: whether the new record is a person, and its status. */
export interface Making {
  readonly isPerson?: boolean;
  readonly firstStatus?: string | undefined;
}

const sharedSent = (changes: OrganizationUpdate & Making, view: View) => [
  { ok: true, value: entry('isPerson', changes.isPerson) } as const,
  refSent('customFields.entityStatus', 'entityStatus', changes.firstStatus),
  { ok: true, value: entry('url', changes.website) } as const,
  refSent('ownerId', 'salesRep', changes.ownerId),
  emailsSent(changes.emails),
  phonesSent(changes.phones, phones),
  addressesSent(changes.addresses),
  customSent(changes, view),
];

export function organizationSent(
  given: OrganizationUpdate & Making,
  view: View,
  emptied: readonly string[],
): Outcome<JsonObject> {
  const written = domainToWebsite({ changes: given, clear: emptied });
  if (!written.ok) return written;
  const { changes, clear } = written.value;
  return joinParts([
    clearedSent(organizationUnified, clear),
    { ok: true, value: { ...entry('companyName', changes.name), ...entry('comments', changes.description) } },
    refSent('parentOrganizationId', 'parent', changes.parentOrganizationId),
    ...sharedSent(changes, view),
  ]);
}

export function leadSent(changes: LeadUpdate & Making, view: View, clear: readonly string[]): Outcome<JsonObject> {
  const plain = {
    ...entry('firstName', changes.firstName),
    ...entry('lastName', changes.lastName),
    ...entry('title', changes.title),
    ...entry('companyName', changes.organizationName),
  };
  const { firstName, lastName, title, organizationName, leadStatus, source, ...rest } = changes;
  return joinParts([
    clearedSent(leadUnified, clear),
    { ok: true, value: plain },
    ...sharedSent(rest, view),
    refSent('leadStatus', 'entityStatus', leadStatus),
  ]);
}
