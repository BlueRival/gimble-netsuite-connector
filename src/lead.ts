// Customers in the stage of a lead as unified leads. Written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N1036969.html (the stages)
import type { Lead, LeadCreate, LeadUpdate } from '@gimble/core';
import type { CallContext, FeatureOf, LeadHandler, Outcome } from '@gimble/core/connector';
import { common, createOnly, kept, readOnly, readWrite, required, unreadable } from './features.js';
import { leadOf, leadSent, type Making } from './map/customer.js';
import { recordHandlers } from './records.js';
import { emailSearch } from './search.js';
import { firstStatusOf, statusOf, withStatuses } from './statuses.js';

const handlers = recordHandlers<Lead, LeadUpdate & Making>({
  objectType: 'lead',
  record: 'customer',
  read: leadOf,
  sent: leadSent,
  lines: true,
  archives: true,
  complete: withStatuses,
  belongs: (row) => statusOf(row)?.stage.id === 'LEAD',
});

async function create(ctx: CallContext, input: LeadCreate): Promise<Outcome<Lead>> {
  if (input.leadStatus !== undefined) return handlers.create(ctx, { ...input, isPerson: true });
  const status = await firstStatusOf(ctx, 'lead');
  return status.ok ? handlers.create(ctx, { ...input, isPerson: true, firstStatus: status.value }) : status;
}

export const leads: LeadHandler = { ...handlers, create, search: emailSearch(handlers.search) };

export const leadFeatures: FeatureOf<'lead'> = {
  ...common,
  searchFields: ['email'],
  searchConsistency: 'immediate',
  customFields: true,
  fields: {
    name: readOnly,
    firstName: readWrite,
    lastName: required,
    title: readWrite,
    ownerId: readWrite,
    organizationName: readWrite,
    website: readWrite,
    source: unreadable,
    leadStatus: kept,
    emails: readWrite,
    phones: readWrite,
    addresses: createOnly,
    converted: readOnly,
    convertedAt: unreadable,
    convertedContactId: unreadable,
    convertedOrganizationId: unreadable,
    convertedDealId: unreadable,
    status: readOnly,
  },
};
