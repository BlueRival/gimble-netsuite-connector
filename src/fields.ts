// Field definitions and the settings of an account. D stands for
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1545129726.html (GET metadata-catalog/{record} with Accept: application/schema+json)
// D section_0818023012.html (the currencies, which need the feature Multiple Currencies)
import { CurrencyCode, type FieldDefinition, type ObjectType, type Page } from '@gimble/core';
import { type FieldsContext, fail, type FieldsHandler, type Outcome } from '@gimble/core/connector';
import type { z } from 'zod';
import { classify } from './classify.js';
import { choiceDefinition, customDefinition, type Option, subsidiaryDefinition } from './map/fields.js';
import { taskStatuses } from './map/task.js';
import { readAll, request } from './requests.js';
import { readStatuses, stagesIn } from './statuses.js';
import { Currency, Metadata, Reason } from './vendor/field.js';
import type { Status } from './vendor/record.js';

/** The record type behind each object with fields of its own. */
const records = new Map<ObjectType, string>([
  ['organization', 'customer'],
  ['lead', 'customer'],
  ['contact', 'contact'],
  ['deal', 'opportunity'],
  ['task', 'task'],
  ['call', 'phoneCall'],
  ['meeting', 'calendarEvent'],
]);
/** The objects whose fields are not offered. */
const fieldless: ReadonlySet<ObjectType> = new Set(['user', 'pipeline']);

type Definitions = Outcome<readonly FieldDefinition[]>;

const statusOption = ({ id, name, isInactive }: Status): Option => ({
  key: id,
  label: name,
  active: isInactive !== true,
});

/** A list that an account may not have, or that the user who signed in may not see, counts as empty. */
const refusals: ReadonlySet<string> = new Set(['permission_denied', 'not_found', 'validation_failed', 'rejected']);

async function optional<T>(
  ctx: FieldsContext,
  asked: { readonly operation: string; readonly record: string },
  schema: z.ZodType<T>,
): Promise<Outcome<readonly T[]>> {
  const got = await readAll(ctx, asked, schema);
  return !got.ok && refusals.has(got.error.code) ? { ok: true, value: [] } : got;
}

const leadStatusField = async (ctx: FieldsContext): Promise<Definitions> => {
  const got = await readStatuses(ctx, 'fields.lead');
  if (!got.ok) return got;
  const options = got.value.filter(({ stage }) => stage.id === 'LEAD').map(statusOption);
  return {
    ok: true,
    value: [choiceDefinition('lead', 'entityStatus', { label: 'Status', options, unifiedField: 'leadStatus' })],
  };
};

/** The statuses of an organization. Those of a customer come first, since a new one gets the first. */
const organizationStatusField = async (ctx: FieldsContext): Promise<Definitions> => {
  const got = await readStatuses(ctx, 'fields.organization');
  if (!got.ok) return got;
  const of = (id: string) => got.value.filter(({ stage }) => stage.id === id).map(statusOption);
  const options = [...of('CUSTOMER'), ...of('PROSPECT')];
  return { ok: true, value: [choiceDefinition('organization', 'entityStatus', { label: 'Status', options })] };
};

const dealFields = async (ctx: FieldsContext): Promise<Definitions> => {
  const operation = 'fields.deal';
  const statuses = await readStatuses(ctx, operation);
  if (!statuses.ok) return statuses;
  const currencies = await optional(ctx, { operation, record: 'currency' }, Currency);
  if (!currencies.ok) return currencies;
  const reasons = await optional(ctx, { operation, record: 'winLossReason' }, Reason);
  if (!reasons.ok) return reasons;
  const codes = currencies.value.map(({ id, symbol, isInactive }) => ({
    key: id,
    label: symbol,
    active: isInactive !== true,
  }));
  const why = reasons.value.map(({ id, name, isInactive }) => ({ key: id, label: name, active: isInactive !== true }));
  const stages = stagesIn(statuses.value).map(statusOption);
  return {
    ok: true,
    value: [
      choiceDefinition('deal', 'entityStatus', { label: 'Status', options: stages, unifiedField: 'stageId' }),
      choiceDefinition('deal', 'currency', { label: 'Currency', options: codes, readOnly: true }),
      choiceDefinition('deal', 'winLossReason', { label: 'Win/Loss Reason', options: why, unifiedField: 'lostReason' }),
    ],
  };
};

const none = (): Promise<Definitions> => Promise.resolve({ ok: true, value: [] });

const taskFields = (): Promise<Definitions> => {
  const options = taskStatuses.map(([key, label]) => ({ key, label, active: true }));
  const status = choiceDefinition('task', 'status', { label: 'Status', options, unifiedField: 'taskStatus' });
  return Promise.resolve({ ok: true, value: [status] });
};

/** The fields of the vendor's own that need more than a unified field says. */
const ownFields = new Map<ObjectType, (ctx: FieldsContext) => Promise<Definitions>>([
  ['organization', organizationStatusField],
  ['lead', leadStatusField],
  ['deal', dealFields],
  ['task', taskFields],
]);

const withSubsidiary: ReadonlySet<ObjectType> = new Set(['organization', 'lead', 'contact']);

async function fieldsOf(
  ctx: FieldsContext,
  objectType: ObjectType,
  record: string,
): Promise<Outcome<Page<FieldDefinition>>> {
  const operation = `fields.${objectType}`;
  const asked = request(ctx, { operation, record: 'metadata-catalog' }, record);
  const got = await ctx.http.json({ ...asked, headers: { accept: 'application/schema+json' } }, Metadata, classify);
  if (!got.ok) return got;
  const own = await (ownFields.get(objectType) ?? none)(ctx);
  if (!own.ok) return own;
  const { properties } = got.value.value;
  const custom = Object.entries(properties)
    .filter(([, property]) => property['x-ns-custom-field'] === true)
    .map(([key, property]) => customDefinition(objectType, key, property));
  const hasSubsidiary = withSubsidiary.has(objectType) && Object.hasOwn(properties, 'subsidiary');
  const subsidiary = hasSubsidiary ? [subsidiaryDefinition(objectType)] : [];
  return { ok: true, value: { items: [...own.value, ...subsidiary, ...custom] } };
}

export const fields: FieldsHandler = {
  list: (ctx, objectType) => {
    const record = records.get(objectType);
    if (record !== undefined) return fieldsOf(ctx, objectType, record);
    if (fieldless.has(objectType)) return Promise.resolve({ ok: true, value: { items: [] } });
    return Promise.resolve(fail('unsupported', `This connection has no fields for ${objectType}.`));
  },
  settings: async (ctx) => {
    const got = await optional(ctx, { operation: 'settings', record: 'currency' }, Currency);
    if (!got.ok) return got;
    const base = got.value.find(({ isBaseCurrency }) => isBaseCurrency === true);
    const code = CurrencyCode.safeParse(base?.symbol);
    return { ok: true, value: code.success ? { defaultCurrency: code.data } : {} };
  },
};
