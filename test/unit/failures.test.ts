import {
  ContactUpdate,
  DealCreate,
  FieldDefinition,
  FieldKey,
  type JsonObject,
  LeadCreate,
  LeadUpdate,
  MeetingUpdate,
  OrganizationCreate,
  RemoteId,
} from '@gimble/core';
import { type CallContext, fail, TenantSettings } from '@gimble/core/connector';
import { describe, expect, it } from 'vitest';
import { contacts } from '../../src/contact.js';
import { deals } from '../../src/deal.js';
import { fields } from '../../src/fields.js';
import { leads } from '../../src/lead.js';
import { meetings } from '../../src/meeting.js';
import { organizations } from '../../src/organization.js';
import { pipelines } from '../../src/pipeline.js';
import { users } from '../../src/user.js';
import { callContext, fakeHttp, idsOf, refusedWith } from './http.js';

const id = RemoteId.parse('101');
const customer = { id: '101', entityStatus: { id: '13' }, companyName: 'Example Co', email: 'pat@example.test' };
const lead = { ...customer, isPerson: true, lastName: 'Example', entityStatus: { id: '6' } };
const won = { id: '13', name: 'Closed Won', stage: { id: 'CUSTOMER' }, probability: 100 };
const fresh = { id: '6', name: 'New', stage: { id: 'LEAD' }, probability: 0 };
const deal = { id: '101', title: 'Example deal', entityStatus: { id: '13' }, entity: { id: '7' } };
const page = { pageSize: 50 } as const;
const options = {};

type Call = (ctx: CallContext) => Promise<{ readonly ok: boolean }> | undefined;
type Case = readonly [name: string, call: Call, answers: readonly (object | null)[]];
const newOrganization = OrganizationCreate.parse({ type: 'company', name: 'Example Co' });
const newLead = LeadCreate.parse({ lastName: 'Example' });
const newDeal = DealCreate.parse({
  name: 'Example deal',
  organizationId: '7',
  pipelineId: 'opportunity',
  stageId: '13',
});
const cases: readonly Case[] = [
  ['organization.list', (ctx) => organizations.list?.(ctx, page), [idsOf(['101']), customer, won]],
  ['organization.get', (ctx) => organizations.get?.(ctx, id, options), [customer, won]],
  ['organization.delete', (ctx) => organizations.delete?.(ctx, id, options), [customer, won, null]],
  [
    'lead.update',
    (ctx) => leads.update?.(ctx, id, { changes: LeadUpdate.parse({ title: 'Buyer' }), options }),
    [lead, fresh, null, lead, fresh],
  ],
  ['contact.delete', (ctx) => contacts.delete?.(ctx, id, options), [null]],
  ['deal.list', (ctx) => deals.list?.(ctx, page), [idsOf(['101']), deal, won]],
  ['pipeline.list', (ctx) => pipelines.list?.(ctx, {}), [idsOf(['13']), won]],
  [
    'user.search',
    (ctx) => users.search?.(ctx, { field: 'email', value: 'pat@example.test' }),
    [idsOf(['5']), { id: '5', email: 'pat@example.test' }],
  ],
];

describe('a request that fails', () => {
  it.each(cases)('ends %s with that failure, whichever request it is', async (_name, call, answers) => {
    const whole = fakeHttp(answers);
    expect(await call(callContext(whole.http))).toMatchObject({ ok: true });
    expect(whole.sent).toHaveLength(answers.length);
    for (const at of answers.keys()) {
      const { http, sent } = fakeHttp(answers.with(at, refusedWith(500)));
      expect(await call(callContext(http))).toMatchObject({ ok: false, error: { code: 'unavailable' } });
      expect(sent).toHaveLength(at + 1);
    }
  });

  it('makes no record when the first status of its stage cannot be read', async () => {
    const calls: readonly Call[] = [
      (ctx) => organizations.create?.(ctx, newOrganization),
      (ctx) => leads.create?.(ctx, newLead),
    ];
    for (const call of calls) {
      const { http, sent } = fakeHttp([refusedWith(500)]);
      expect(await call(callContext(http))).toMatchObject({ ok: false, error: { code: 'unavailable' } });
      expect(sent).toHaveLength(1);
    }
  });
});

describe('the fields of the account', () => {
  const down = async () => fail('unavailable', 'Down.');
  const none = async () => ({ ok: true, value: [] }) as const;

  it.each([
    ['definitions', { definitions: down, settings: down }],
    ['settings', { definitions: none, settings: down }],
  ])('nothing is sent when the %s cannot be read', async (_name, cache) => {
    const { http, sent } = fakeHttp([]);
    const ctx = callContext(http, cache);
    const changes = ContactUpdate.parse({ title: 'Buyer' });
    const got = [
      await contacts.list?.(ctx, page),
      await contacts.update?.(ctx, id, { changes, options }),
      await deals.create?.(ctx, newDeal),
      await organizations.create?.(ctx, newOrganization),
    ];
    expect(got.map((one) => one?.ok)).toEqual([false, false, false, false]);
    expect(sent.filter(({ method }) => method !== 'GET')).toEqual([]);
  });

  const parts: readonly (readonly ['deal' | 'lead', readonly object[]])[] = [
    ['deal', [{ properties: {} }, idsOf(['13']), won, idsOf([]), idsOf([])]],
    ['lead', [{ properties: {} }, idsOf(['6']), fresh]],
  ];
  it.each(parts)(
    'the list of the fields of a %s fails when a part of it cannot be read',
    async (objectType, answers) => {
      const whole = fakeHttp(answers);
      expect(await fields.list(callContext(whole.http), objectType)).toMatchObject({ ok: true });
      for (const at of whole.sent.keys()) {
        const { http } = fakeHttp(answers.with(at, refusedWith(500)));
        expect(await fields.list(callContext(http), objectType)).toMatchObject({ ok: false });
      }
    },
  );
});

describe('the next page of a search', () => {
  it('starts after the one before it', async () => {
    const { http, sent } = fakeHttp([{ ...idsOf(['101']), hasMore: true }, customer, won, idsOf([])]);
    const ctx = callContext(http);
    const query = { field: 'domain', value: 'example.test' } as const;
    const cursorOf = (got: Awaited<ReturnType<NonNullable<typeof organizations.search>>> | undefined) =>
      got?.ok === true ? got.value.nextCursor : undefined;
    const cursor = cursorOf(await organizations.search?.(ctx, query)) ?? '';
    const last = await organizations.search?.(ctx, { ...query, cursor });
    expect(last).toEqual({ ok: true, value: { items: [] } });
    const offsets = sent.filter(({ query: asked }) => asked?.['q'] !== undefined).map(({ query: asked }) => asked);
    expect(offsets).toHaveLength(2);
    expect(offsets[0]).not.toEqual(offsets[1]);
  });
});

describe('custom fields', () => {
  const definition = (type: string) =>
    FieldDefinition.parse({
      objectType: 'contact',
      key: type,
      label: type,
      type,
      custom: true,
      required: false,
      readOnly: false,
    });
  const cache = {
    definitions: async () =>
      ({ ok: true, value: ['number', 'datetime', 'text', 'multi_enum'].map(definition) }) as const,
    settings: async () => ({ ok: true, value: TenantSettings.parse({}) }) as const,
  };

  it('are read by their type, and only the ones asked for', async () => {
    const row = { id: '101', lastName: 'Example', number: 1.5, datetime: '2026-02-01T09:00:00Z', text: 'x' };
    const { http } = fakeHttp([row]);
    const got = await contacts.get?.(callContext(http, cache), id, {
      fields: [FieldKey.parse('number'), FieldKey.parse('datetime')],
    });
    expect(got?.ok === true ? got.value.customFields : got).toEqual({
      number: { type: 'number', value: '1.5' },
      datetime: { type: 'datetime', value: '2026-02-01T09:00:00.000Z' },
    });
  });

  it('are cleared with a null, and one of a type that cannot be written is refused', async () => {
    const change = async (customFields: JsonObject) => {
      const { http, sent } = fakeHttp([null, { id: '101', lastName: 'Example' }]);
      const changes = ContactUpdate.parse({ customFields });
      return { got: await contacts.update?.(callContext(http, cache), id, { changes, options }), sent };
    };
    expect((await change({ text: { type: 'clear' } })).sent[0]?.body).toEqual({ kind: 'json', value: { text: null } });
    const refused = await change({ multi_enum: { type: 'multi_enum', value: ['1'] } });
    expect(refused.got).toMatchObject({ error: { code: 'validation_failed' } });
    expect(refused.sent).toEqual([]);
  });
});

describe('the parts of a record that can be missing', () => {
  it('an attendee is a record only when it is a user or a contact, and may have no answer yet', async () => {
    const times = { startDate: '2026-03-10', startTime: '10:00', endTime: '11:00', timezone: 'GMT' };
    const room = { id: '9', refName: 'Room 1' };
    const { http } = fakeHttp([{ id: '101', title: 'Kickoff', ...times, attendee: { items: [{ attendee: room }] } }]);
    expect(await meetings.get?.(callContext(http), id, options)).toMatchObject({
      value: { attendees: [{ name: 'Room 1' }] },
    });
  });

  it('a meeting does not get an end without its start', async () => {
    const { http, sent } = fakeHttp([]);
    const changes = MeetingUpdate.parse({ endAt: '2026-01-05T11:00:00Z' });
    const got = await meetings.update?.(callContext(http), id, { changes, options });
    expect(got).toMatchObject({ error: { issues: [{ path: 'startAt' }] } });
    expect(sent).toEqual([]);
  });

  it('an answer that sends the caller elsewhere is not followed', async () => {
    const { http } = fakeHttp([refusedWith(302)]);
    expect(await contacts.get?.(callContext(http), id, options)).toMatchObject({ error: { code: 'response_invalid' } });
  });
});
