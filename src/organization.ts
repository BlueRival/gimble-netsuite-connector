// Prospects and customers as unified organizations. Written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N1036969.html (the stages)
// How a condition on the status is written is not documented, so a page leaves out the leads it read, and can hold
// fewer records than were asked for.
import type { Organization, OrganizationCreate, OrganizationUpdate, Page, SearchQuery } from '@gimble/core';
import {
  type CallContext,
  fail,
  type FeatureOf,
  normalizeDomain,
  normalizeName,
  type ObjectHandler,
  type Outcome,
} from '@gimble/core/connector';
import { common, createOnly, readOnly, readWrite, required, unreadable } from './features.js';
import { type Making, organizationOf, organizationSent } from './map/customer.js';
import { recordHandlers } from './records.js';
import { found } from './search.js';
import { firstStatusOf, statusOf, withStatuses } from './statuses.js';

const handlers = recordHandlers<Organization, OrganizationUpdate & Making>({
  objectType: 'organization',
  record: 'customer',
  read: organizationOf,
  sent: organizationSent,
  lines: true,
  archives: true,
  complete: withStatuses,
  belongs: (row) => statusOf(row)?.stage.id !== 'LEAD',
});

async function create(ctx: CallContext, input: OrganizationCreate): Promise<Outcome<Organization>> {
  const { type, ...changes } = input;
  const status = await firstStatusOf(ctx, 'organization');
  if (!status.ok) return status;
  return handlers.create(ctx, { ...changes, isPerson: false, firstStatus: status.value });
}

/** How a search finds its records. */
function matchOf({ field, value }: SearchQuery) {
  if (field === 'name') {
    const name = normalizeName(value);
    const same = (organization: Organization) => normalizeName(organization.name) === name;
    return { fields: ['companyName'], operator: 'IS', text: value.trim(), same } as const;
  }
  const domain = normalizeDomain(value);
  const same = (organization: Organization) => organization.domain === domain;
  return { fields: ['url'], operator: 'CONTAIN', text: domain, same } as const;
}

async function search(ctx: CallContext, query: SearchQuery): Promise<Outcome<Page<Organization>>> {
  const { field, value, cursor } = query;
  if (field !== 'name' && field !== 'domain') {
    return fail('unsupported', 'This CRM searches organizations by name or domain only.');
  }
  if (field === 'domain' && normalizeDomain(value) === '') return { ok: true, value: { items: [] } };
  return found(handlers.search, ctx, { ...matchOf(query), ...(cursor === undefined ? {} : { cursor }) });
}

export const organizations: ObjectHandler<Organization, OrganizationCreate, OrganizationUpdate> = {
  ...handlers,
  create,
  search,
};

export const organizationFeatures: FeatureOf<'organization'> = {
  ...common,
  types: [{ key: 'company', label: 'Company' }],
  searchFields: ['domain', 'name'],
  searchConsistency: 'immediate',
  customFields: true,
  fields: {
    type: createOnly,
    name: required,
    domain: { ...readWrite, writtenThrough: 'website' },
    website: readWrite,
    industry: unreadable,
    description: readWrite,
    employeeCount: unreadable,
    annualRevenue: unreadable,
    emails: readWrite,
    phones: readWrite,
    addresses: createOnly,
    parentOrganizationId: readWrite,
    ownerId: readWrite,
    status: readOnly,
  },
};
