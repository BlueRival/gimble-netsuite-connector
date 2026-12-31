import {
  CallCreate,
  ContactUpdate,
  DealCreate,
  FieldDefinition,
  type Issue,
  type JsonObject,
  LeadUpdate,
  MeetingCreate,
  MeetingUpdate,
  OrganizationCreate,
  OrganizationUpdate,
  RemoteId,
  TaskUpdate,
} from '@gimble/core';
import { type FieldCache, type HttpRequest, TenantSettings } from '@gimble/core/connector';
import { describe, expect, it } from 'vitest';
import { calls } from '../../src/call.js';
import { contacts } from '../../src/contact.js';
import { deals } from '../../src/deal.js';
import { fields } from '../../src/fields.js';
import { NetSuite } from '../../src/index.js';
import { leads } from '../../src/lead.js';
import { meetings } from '../../src/meeting.js';
import { organizations } from '../../src/organization.js';
import { pipelines } from '../../src/pipeline.js';
import { tasks } from '../../src/task.js';
import { users } from '../../src/user.js';
import { callContext, fakeHttp, idsOf, madeAt, refusedWith } from './http.js';

const definition = (key: string, type: string, more: JsonObject = {}) =>
  FieldDefinition.parse({
    objectType: 'organization',
    key,
    label: key,
    type,
    custom: true,
    required: false,
    readOnly: false,
    ...more,
  });
const cacheOf = (...definitions: readonly FieldDefinition[]): FieldCache => ({
  definitions: async () => ({ ok: true, value: definitions }),
  settings: async () => ({ ok: true, value: TenantSettings.parse({ defaultCurrency: 'USD' }) }),
});
const currency = definition('currency', 'enum', { custom: false, options: [{ key: '2', label: 'EUR', active: true }] });
interface Ended {
  readonly ok: boolean;
  readonly error?: { readonly code: string; readonly issues?: readonly Issue[] };
}
const codeOf = (got: Ended | undefined) => (got?.ok === true ? 'ok' : got?.error?.code);
const pathOf = (got: Ended | undefined) => got?.error?.issues?.[0]?.path;
const bodyOf = (request: HttpRequest | undefined) => (request?.body?.kind === 'json' ? request.body.value : undefined);
const id = RemoteId.parse('101');
const strange = RemoteId.parse('1/../2');
const link = { objectType: 'contact', id: RemoteId.parse('301') } as const;
const customer = { id: '101', entityStatus: { id: '13' }, companyName: 'Example Co' };
const status = { id: '13', name: 'Closed Won', stage: { id: 'CUSTOMER' }, probability: 100 };

describe('ids', () => {
  it('an id that is not a number names no record, and nothing is sent', async () => {
    const { http, sent } = fakeHttp([]);
    expect(codeOf(await organizations.get?.(callContext(http), strange, {}))).toBe('not_found');
    expect(codeOf(await contacts.delete?.(callContext(http), strange, {}))).toBe('not_found');
    expect(sent).toEqual([]);
  });

  it('refuses a link to an id that is not a number', async () => {
    const { http, sent } = fakeHttp([]);
    const changes = ContactUpdate.parse({ organizationId: strange });
    const got = await contacts.update?.(callContext(http), id, { changes, options: {} });
    expect(pathOf(got)).toBe('organizationId');
    expect(sent).toEqual([]);
  });
});

describe('a new record', () => {
  const input = OrganizationCreate.parse({ type: 'company', name: 'Example Co' });

  it('is named by the failure when it cannot be read back', async () => {
    const { http } = fakeHttp([madeAt('customer/101'), refusedWith(500)]);
    const got = await organizations.create?.(callContext(http), input);
    expect(got).toMatchObject({ ok: false, error: { partial: [{ objectType: 'organization', id: '101' }] } });
  });

  it('fails when the CRM does not say where it is', async () => {
    const { http } = fakeHttp([null]);
    expect(codeOf(await organizations.create?.(callContext(http), input))).toBe('response_invalid');
  });

  it('goes to the subsidiary and the status the caller names', async () => {
    const cache = cacheOf(
      definition('entityStatus', 'enum', { options: [{ key: '13', label: 'Won', active: true }] }),
      definition('subsidiary', 'reference', { custom: false }),
    );
    const { http, sent } = fakeHttp([madeAt('customer/101'), { ...customer, subsidiary: { id: '3' } }, status]);
    const customFields = {
      entityStatus: { type: 'enum', value: '10' },
      subsidiary: { type: 'reference', value: { id: '3' } },
    };
    const got = await organizations.create?.(
      callContext(http, cache),
      OrganizationCreate.parse({ ...input, customFields }),
    );
    expect(bodyOf(sent[0])).toMatchObject({ entityStatus: { id: '10' }, subsidiary: { id: '3' } });
    expect(got).toMatchObject({ value: { customFields: { subsidiary: { type: 'reference', value: { id: '3' } } } } });
  });
});

describe('a shared type of record', () => {
  it('a customer is not changed or deleted as a lead', async () => {
    const { http, sent } = fakeHttp([customer, status, customer, status]);
    const changes = LeadUpdate.parse({ title: 'Buyer' });
    expect(codeOf(await leads.update?.(callContext(http), id, { changes, options: {} }))).toBe('not_found');
    expect(codeOf(await leads.delete?.(callContext(http), id, {}))).toBe('not_found');
    expect(sent.every(({ method }) => method === 'GET')).toBe(true);
  });
});

describe('searches', () => {
  it('leave out a record that only looks alike', async () => {
    const other = { ...customer, url: 'https://notexample.test' };
    const { http } = fakeHttp([idsOf(['101']), other, status]);
    const got = await organizations.search?.(callContext(http), { field: 'domain', value: 'example.test' });
    expect(got).toEqual({ ok: true, value: { items: [] } });
  });

  it('refuse a quotation mark, which could end the condition', async () => {
    const { http, sent } = fakeHttp([]);
    const got = await organizations.search?.(callContext(http), { field: 'name', value: 'a" OR id IS "1' });
    expect(codeOf(got)).toBe('validation_failed');
    expect(sent).toEqual([]);
  });

  it('refuse a field the CRM cannot search by', async () => {
    const ctx = callContext(fakeHttp([]).http);
    const query = { field: 'phone', value: '1' } as const;
    const all = [organizations.search, contacts.search, leads.search, deals.search, users.search];
    const codes = await Promise.all(all.map(async (search) => codeOf(await search?.(ctx, query))));
    expect(codes).toEqual(codes.map(() => 'unsupported'));
  });
});

describe('phones and emails', () => {
  const update = async (changes: JsonObject) => {
    const { http, sent } = fakeHttp([null, { id: '301' }]);
    const got = await contacts.update?.(callContext(http), id, { changes: ContactUpdate.parse(changes), options: {} });
    return { got, body: bodyOf(sent[0]) };
  };

  it('a list replaces every field, and the primary address goes first', async () => {
    const emails = [
      { address: 'b@example.test', kind: 'work', primary: false },
      { address: 'a@example.test', kind: 'work', primary: true },
    ];
    const { body } = await update({ emails, phones: [{ number: '1', kind: 'home', primary: true }] });
    expect(body).toMatchObject({ email: 'a@example.test', altEmail: 'b@example.test', homePhone: '1', phone: null });
  });

  it('refuses what has no field', async () => {
    const email = { address: 'a@example.test', kind: 'work', primary: false };
    const phone = { number: '1', kind: 'work', primary: false };
    expect(pathOf((await update({ emails: [email, email, email] })).got)).toBe('emails');
    expect(pathOf((await update({ phones: [phone, phone] })).got)).toBe('phones');
  });
});

describe('addresses', () => {
  const create = async (addresses: readonly JsonObject[]) => {
    const { http } = fakeHttp([]);
    const input = OrganizationCreate.parse({ type: 'company', name: 'Example Co', addresses });
    return pathOf(await organizations.create?.(callContext(http), input));
  };

  it('refuses a kind the CRM lacks, two of a kind, and one without a country code', async () => {
    expect(await create([{ kind: 'mailing', countryCode: 'US' }])).toBe('addresses.0.kind');
    expect(
      await create([
        { kind: 'billing', countryCode: 'US' },
        { kind: 'billing', countryCode: 'US' },
      ]),
    ).toBe('addresses.1.kind');
    expect(await create([{ kind: 'other', country: 'United States' }])).toBe('addresses.0.countryCode');
  });
});

describe('deals', () => {
  const create = async (amount: JsonObject) => {
    const { http, sent } = fakeHttp([refusedWith(400)]);
    const input = DealCreate.parse({ name: 'Example deal', organizationId: '101', stageId: '10', amount });
    return { got: await deals.create?.(callContext(http, cacheOf(currency)), input), body: bodyOf(sent[0]) };
  };

  it('refuses a currency the account does not use', async () => {
    expect(pathOf((await create({ amount: '5', currency: 'CAD' })).got)).toBe('amount.currency');
  });

  it('leaves out the currency of the account when the CRM has no list of currencies', async () => {
    expect((await create({ amount: '5', currency: 'USD' })).body).not.toHaveProperty('currency');
  });
});

describe('activities', () => {
  const update = async (changes: JsonObject) => {
    const { http, sent } = fakeHttp([null, { id: '501' }]);
    const got = await tasks.update?.(callContext(http), id, { changes: TaskUpdate.parse(changes), options: {} });
    return { got, body: bodyOf(sent[0]) };
  };

  it('a task that is done gets the status of a completed one', async () => {
    expect((await update({ done: true })).body).toEqual({ status: 'COMPLETE' });
    expect((await update({ done: false })).body).toEqual({ status: 'NOTSTART' });
  });

  it('refuses a status that contradicts done, one that does not exist, and a time of day', async () => {
    expect(pathOf((await update({ done: true, taskStatus: 'PROGRESS' })).got)).toBe('taskStatus');
    expect(pathOf((await update({ taskStatus: 'LATER' })).got)).toBe('taskStatus');
    expect(pathOf((await update({ due: { kind: 'instant', at: '2026-03-10T10:00:00Z' } })).got)).toBe('due');
  });

  it('new links take away the ones left out, and a second one of a kind is refused', async () => {
    const { body } = await update({ links: [link] });
    expect(body).toEqual({ company: null, contact: { id: '301' }, transaction: null });
    expect(pathOf((await update({ links: [link, link] })).got)).toBe('links.1');
  });

  it('a list leaves out a call without a date and tells the operator', async () => {
    const { http } = fakeHttp([idsOf(['1']), { id: '1', title: 'No date' }]);
    const ctx = callContext(http);
    const warned: string[] = [];
    const logger = { ...ctx.logger, warn: (event: string) => void warned.push(event) };
    expect(await calls.list?.({ ...ctx, logger }, {})).toEqual({ ok: true, value: { items: [] } });
    expect(warned).toEqual(['records_left_out']);
    expect(CallCreate.safeParse({}).success).toBe(false);
  });
});

describe('meetings', () => {
  const base = { subject: 'Kickoff', attendees: [], links: [link] };
  const create = async (times: JsonObject) => {
    const { http, sent } = fakeHttp([refusedWith(400)]);
    const got = await meetings.create?.(callContext(http), MeetingCreate.parse({ ...base, ...times }));
    return { got, body: bodyOf(sent[0]) };
  };
  const read = async (row: JsonObject) => meetings.get?.(callContext(fakeHttp([{ id: '1', ...row }]).http), id, {});

  it('an all-day meeting is one day', async () => {
    const day = { startAt: '2026-03-10T00:00:00Z', allDay: true };
    expect((await create({ ...day, endAt: '2026-03-11T00:00:00Z' })).body).toMatchObject({
      startDate: '2026-03-10',
      allDayEvent: true,
    });
    expect(pathOf((await create({ ...day, endAt: '2026-03-12T00:00:00Z' })).got)).toBe('endAt');
    const late = { startAt: '2026-03-10T09:00:00Z', endAt: '2026-03-11T09:00:00Z', allDay: true };
    expect(pathOf((await create(late)).got)).toBe('startAt');
    expect(await read({ startDate: '2026-03-10', allDayEvent: true })).toMatchObject({
      value: { startAt: '2026-03-10T00:00:00.000Z', endAt: '2026-03-11T00:00:00.000Z', allDay: true },
    });
  });

  it('refuses one that runs past midnight UTC, and one that ends before it starts', async () => {
    const start = { startAt: '2026-03-10T23:00:00Z', allDay: false };
    expect(pathOf((await create({ ...start, endAt: '2026-03-11T01:00:00Z' })).got)).toBe('endAt');
    expect(pathOf((await create({ ...start, endAt: '2026-03-10T22:00:00Z' })).got)).toBe('endAt');
  });

  it('refuses a new start without an end', async () => {
    const changes = MeetingUpdate.parse({ startAt: '2026-03-10T10:00:00Z' });
    const got = await meetings.update?.(callContext(fakeHttp([]).http), id, { changes, options: {} });
    expect(pathOf(got)).toBe('endAt');
  });

  it('reads the times of day in the time zone of the event, also on the day the clocks change', async () => {
    const times = { startDate: '2026-03-08', startTime: '01:30', endTime: '03:30', timezone: 'America/New_York' };
    expect(await read(times)).toMatchObject({
      value: { startAt: '2026-03-08T06:30:00.000Z', endAt: '2026-03-08T07:30:00.000Z' },
    });
  });

  it('does not guess the time of an event in a time zone it does not know', async () => {
    const times = { startDate: '2026-03-08', startTime: '01:30', endTime: '03:30', timezone: 'Nowhere' };
    expect(codeOf(await read(times))).toBe('response_invalid');
  });
});

describe('fields and settings', () => {
  it('an account without several currencies has no default currency', async () => {
    const { http } = fakeHttp([refusedWith(400)]);
    expect(await fields.settings(callContext(http))).toEqual({ ok: true, value: {} });
  });

  it('a CRM that is down is no account without currencies', async () => {
    const { http } = fakeHttp([refusedWith(500)]);
    expect(codeOf(await fields.settings(callContext(http)))).toBe('unavailable');
  });

  it('asks for the description of a record, and the sign-in does not change that', async () => {
    const { http, sent } = fakeHttp([{ properties: {} }]);
    const ctx = callContext(http);
    await fields.list(ctx, 'contact');
    expect(sent[0]?.headers).toEqual({ accept: 'application/schema+json' });
    // Core lets the headers of the sign-in win over those of a request.
    expect(Object.keys(new NetSuite().auth.apply(ctx.credentials).headers ?? {})).toEqual(['authorization']);
  });

  it('lists the subsidiary when the account has it', async () => {
    const { http } = fakeHttp([{ properties: { subsidiary: { title: 'Subsidiary' } } }]);
    expect(await fields.list(callContext(http), 'contact')).toMatchObject({
      value: { items: [{ key: 'subsidiary', type: 'reference', custom: false }] },
    });
  });

  it('has none for a user, and does not know the fields of a note', async () => {
    const ctx = callContext(fakeHttp([]).http);
    expect(await fields.list(ctx, 'user')).toEqual({ ok: true, value: { items: [] } });
    expect(codeOf(await fields.list(ctx, 'note'))).toBe('unsupported');
  });

  it('stops when the CRM gives the same page of a list again and again', async () => {
    const page = { ...idsOf(['1']), hasMore: true };
    const { http } = fakeHttp([page, page, page]);
    expect(codeOf(await pipelines.list?.(callContext(http), {}))).toBe('response_invalid');
  });
});

describe('an update with nothing to send', () => {
  it('reads the record and writes nothing', async () => {
    const { http, sent } = fakeHttp([customer, status, customer, status]);
    const input = { changes: OrganizationUpdate.parse({}), options: {} };
    expect(codeOf(await organizations.update?.(callContext(http), id, input))).toBe('ok');
    expect(sent.every(({ method }) => method === 'GET')).toBe(true);
  });
});
