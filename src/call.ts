// Phone calls as unified calls. Written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_161038772855.html
// A logged call has taken place, so a new one is made with the status of a completed call.
import type { Call, CallCreate, CallUpdate } from '@gimble/core';
import type { FeatureOf, ObjectHandler } from '@gimble/core/connector';
import { common, kept, maxLinks, readWrite, required, unreadable } from './features.js';
import { callOf, callSent, type Logged } from './map/call.js';
import { recordHandlers } from './records.js';

const {
  list,
  get,
  create,
  update,
  delete: remove,
} = recordHandlers<Call, CallUpdate & Logged>({
  objectType: 'call',
  record: 'phoneCall',
  read: callOf,
  sent: callSent,
});

export const calls: ObjectHandler<Call, CallCreate, CallUpdate> = {
  list,
  get,
  create: (ctx, input) => create(ctx, { ...input, status: 'COMPLETE' }),
  update,
  delete: remove,
};

export const callFeatures: FeatureOf<'call'> = {
  ...common,
  searchFields: [],
  customFields: true,
  timePrecision: 'day',
  maxLinks,
  fields: {
    subject: required,
    body: readWrite,
    bodyHtml: unreadable,
    ownerId: kept,
    at: required,
    direction: unreadable,
    durationSeconds: unreadable,
    outcome: unreadable,
    phone: readWrite,
    links: kept,
  },
};
