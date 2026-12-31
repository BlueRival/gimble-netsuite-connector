// The one pipeline: the statuses an opportunity can have, which can only be read. Written from:
// D section_N1036969.html (a status of the stage prospect or customer is in the list of statuses of an opportunity)
// D section_N1066284.html (Closed Lost has the probability 0, Closed Won 100)
// D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
import { Pipeline } from '@gimble/core';
import type { CallContext, FeatureOf, ObjectHandler, Outcome } from '@gimble/core/connector';
import { readOnly } from './features.js';
import { pipelineId } from './map/deal.js';
import { entry } from './map/record.js';
import { notFound } from './records.js';
import { outcomeOf, readStatuses, stagesIn } from './statuses.js';

async function thePipeline(ctx: CallContext, operation: string): Promise<Outcome<Pipeline>> {
  const got = await readStatuses(ctx, operation);
  if (!got.ok) return got;
  const stages = stagesIn(got.value).map((status, order) => ({
    id: status.id,
    name: status.name,
    order,
    outcome: outcomeOf(status),
    ...entry('probability', status.probability?.toString()),
    status: status.isInactive === true ? 'archived' : 'active',
  }));
  const value = Pipeline.parse({ id: pipelineId, name: 'Opportunities', stages, isDefault: true, status: 'active' });
  return { ok: true, value };
}

export const pipelines: ObjectHandler<Pipeline, never, never> = {
  list: async (ctx) => {
    const got = await thePipeline(ctx, 'pipeline.list');
    return got.ok ? { ok: true, value: { items: [got.value] } } : got;
  },
  get: async (ctx, id) => (id === pipelineId ? thePipeline(ctx, 'pipeline.get') : notFound()),
};

export const pipelineFeatures: FeatureOf<'pipeline'> = {
  modifiedSince: 'none',
  searchFields: [],
  customFields: false,
  optimisticConcurrency: false,
  fields: { name: readOnly, stages: readOnly, isDefault: readOnly, status: readOnly },
};
