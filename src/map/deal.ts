// How opportunities become unified deals and back. Written from the record opportunity of the REST API Browser, and
// D article_0718040350.html (a new opportunity) and section_N1066284.html (closed won and closed lost)
// D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
import { CurrencyCode, Deal, type DealUpdate, Decimal, type JsonObject, type Money, RemoteId } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import { outcomeOf, statusOf } from '../statuses.js';
import type { Row } from '../vendor/record.js';
import {
  baseOf,
  clearedSent,
  customSent,
  entry,
  idAt,
  idOf,
  invalid,
  joinParts,
  numberAt,
  type Part,
  refSent,
  text,
  type UnifiedFields,
  type View,
} from './record.js';
import { dateOf } from './time.js';

/** The one pipeline there is: the statuses of prospects and customers. */
export const pipelineId = RemoteId.parse('opportunity');

export const dealUnified: UnifiedFields = {
  id: 'id',
  createdDate: 'createdAt',
  lastModifiedDate: 'updatedAt',
  title: 'name',
  projectedTotal: 'amount',
  probability: 'probability',
  expectedCloseDate: 'closeDate',
  winLossReason: 'lostReason',
  entity: 'organizationId',
  salesRep: 'ownerId',
  entityStatus: 'stageId',
};

const currencies = ({ definitions }: View) => definitions.find(({ key }) => key === 'currency')?.options ?? [];

/** The currency of an opportunity: its own, else that of the account. */
function currencyOf(row: Row, view: View) {
  const id = idAt(row, 'currency');
  const code = currencies(view).find(({ key }) => key === id)?.label;
  return id === undefined ? view.settings.defaultCurrency : CurrencyCode.safeParse(code).data;
}

function amountOf(row: Row, view: View) {
  const amount = Decimal.safeParse(String(numberAt(row, 'projectedTotal'))).data;
  return amount === undefined ? undefined : { amount, ...entry('currency', currencyOf(row, view)) };
}

/** The unified deal, or nothing for an opportunity without a status that can be read. */
export function dealOf(row: Row, view: View): Deal | undefined {
  const status = statusOf(row);
  if (status === undefined) return undefined;
  const outcome = outcomeOf(status);
  const closed = outcome === 'open' ? undefined : dateOf(text(row, 'closeDate'));
  return Deal.parse({
    ...baseOf(row, view),
    name: text(row, 'title') ?? text(row, 'tranId') ?? row.id,
    ...entry('amount', amountOf(row, view)),
    ...entry('probability', Decimal.safeParse(String(numberAt(row, 'probability'))).data),
    ...entry('closeDate', closed ?? dateOf(text(row, 'expectedCloseDate'))),
    ...entry('lostReason', idAt(row, 'winLossReason')),
    ...entry('organizationId', idOf(row, 'entity', 'organization')),
    ...entry('ownerId', idOf(row, 'salesRep', 'user')),
    pipelineId,
    stageId: status.id,
    outcome,
    contactIds: [],
    status: 'active',
  });
}

/** The amount, and the currency it names. */
function amountSent(amount: Money | undefined, view: View): Part {
  if (amount === undefined) return { ok: true, value: {} };
  const { currency } = amount;
  const value = { projectedTotal: Number(amount.amount) };
  const id = currencies(view).find(({ label, active }) => active && label === currency)?.key;
  if (id !== undefined) return { ok: true, value: { ...value, currency: { id } } };
  if (currency === undefined || currency === view.settings.defaultCurrency) return { ok: true, value };
  return invalid('amount.currency', `This CRM account does not use the currency ${currency}.`);
}

export const dealSent = (changes: DealUpdate, view: View, clear: readonly string[]): Outcome<JsonObject> =>
  joinParts([
    clearedSent(dealUnified, clear),
    { ok: true, value: { ...entry('title', changes.name), ...entry('expectedCloseDate', changes.closeDate) } },
    amountSent(changes.amount, view),
    refSent('organizationId', 'entity', changes.organizationId),
    refSent('ownerId', 'salesRep', changes.ownerId),
    refSent('lostReason', 'winLossReason', changes.lostReason),
    refSent('stageId', 'entityStatus', changes.stageId),
    {
      ok: true,
      value: entry('probability', changes.probability === undefined ? undefined : Number(changes.probability)),
    },
    customSent(changes, view),
  ]);
