// The statuses of leads, prospects and customers. An opportunity has one of them as its stage. Written from:
// D section_N1036969.html (a status belongs to the stage lead, prospect or customer, and has a probability)
// D section_N1066284.html (Closed Lost has the probability 0, Closed Won 100)
// D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
import type { CallContext, FieldsContext, Outcome } from '@gimble/core/connector';
import type { StageOutcome } from '@gimble/core';
import { refAt } from './map/record.js';
import { readAll, readEach } from './requests.js';
import { type Row, Status } from './vendor/record.js';

const record = 'customerStatus';

/** What an opportunity with this status is. */
export function outcomeOf({ stage, probability }: Pick<Status, 'stage' | 'probability'>): StageOutcome {
  if (stage.id === 'CUSTOMER') return 'won';
  return probability === 0 ? 'lost' : 'open';
}

const ranks = { open: 0, won: 1, lost: 2 } as const;
const rank = (status: Status) => ranks[outcomeOf(status)];

/** The statuses an opportunity can have, in order: the open ones by their probability, then won, then lost. */
export const stagesIn = (statuses: readonly Status[]): readonly Status[] =>
  statuses
    .filter(({ stage }) => stage.id !== 'LEAD')
    .toSorted((a, b) => rank(a) - rank(b) || (a.probability ?? 0) - (b.probability ?? 0));

export const readStatuses = (ctx: FieldsContext, operation: string) => readAll(ctx, { operation, record }, Status);

/** The field with the status itself, which this module adds to a row that names one. */
export const statusField = 'gimble.status';

export const statusOf = (row: Row): Status | undefined => Status.safeParse(row[statusField]).data;

/** Adds to each row the status it names. */
export async function withStatuses(
  ctx: FieldsContext,
  operation: string,
  rows: readonly Row[],
): Promise<Outcome<readonly Row[]>> {
  const ids = [...new Set(rows.flatMap((row) => refAt(row, 'entityStatus')?.id ?? []))];
  const got = await readEach(ctx, { operation, record, ids }, Status);
  if (!got.ok) return got;
  const byId = new Map<string, Status>(got.value.map((status) => [status.id, status]));
  const value = rows.map((row) => {
    const status = byId.get(refAt(row, 'entityStatus')?.id ?? '');
    if (status === undefined) return row;
    const { id, name, stage, probability } = status;
    const kept = { id, name, stage: { id: stage.id }, ...(probability === undefined ? {} : { probability }) };
    return { ...row, [statusField]: kept };
  });
  return { ok: true, value };
}

/** The status for a new record that names none: the first of its object that is in use. */
export async function firstStatusOf(
  ctx: CallContext,
  objectType: 'lead' | 'organization' | 'deal',
): Promise<Outcome<string | undefined>> {
  const got = await ctx.fields.definitions(objectType);
  if (!got.ok) return got;
  const options = got.value.find(({ key }) => key === 'entityStatus')?.options ?? [];
  return { ok: true, value: options.find(({ active }) => active)?.key };
}
