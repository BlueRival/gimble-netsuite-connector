// Opportunities as unified deals. Written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_0718040350.html (a new opportunity)
import type { Deal, DealCreate, DealUpdate } from '@gimble/core';
import { fail, type FeatureOf, normalizeName, type ObjectHandler } from '@gimble/core/connector';
import { common, kept, readOnly, readWrite, required, unreadable } from './features.js';
import { dealOf, dealSent } from './map/deal.js';
import { entry } from './map/record.js';
import { recordHandlers } from './records.js';
import { found } from './search.js';
import { firstStatusOf, withStatuses } from './statuses.js';
import { RemoteId } from '@gimble/core';

const handlers = recordHandlers<Deal, DealUpdate>({
  objectType: 'deal',
  record: 'opportunity',
  read: dealOf,
  sent: dealSent,
  complete: withStatuses,
});

export const deals: ObjectHandler<Deal, DealCreate, DealUpdate> = {
  ...handlers,
  create: async (ctx, input) => {
    if (input.stageId !== undefined) return handlers.create(ctx, input);
    const first = await firstStatusOf(ctx, 'deal');
    if (!first.ok) return first;
    return handlers.create(ctx, { ...input, ...entry('stageId', RemoteId.safeParse(first.value).data) });
  },
  search: async (ctx, { field, value, cursor }) => {
    if (field !== 'name') return fail('unsupported', 'This CRM searches deals by name only.');
    const name = normalizeName(value);
    const same = (deal: Deal) => normalizeName(deal.name) === name;
    const match = { fields: ['title'], operator: 'IS', text: value.trim(), same } as const;
    return found(handlers.search, ctx, { ...match, ...(cursor === undefined ? {} : { cursor }) });
  },
};

export const dealFeatures: FeatureOf<'deal'> = {
  ...common,
  searchFields: ['name'],
  searchConsistency: 'immediate',
  customFields: true,
  fields: {
    name: required,
    amount: kept,
    probability: kept,
    closeDate: kept,
    lostReason: readWrite,
    organizationId: required,
    ownerId: readWrite,
    source: unreadable,
    pipelineId: kept,
    stageId: kept,
    outcome: readOnly,
    closedAt: unreadable,
    contactIds: unreadable,
    status: readOnly,
  },
};
