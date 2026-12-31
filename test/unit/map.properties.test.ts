import { TenantSettings } from '@gimble/core/connector';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { accountOf, allowedHosts, signInUrl } from '../../src/api.js';
import { activityUnified } from '../../src/map/activity.js';
import { callOf, callUnified } from '../../src/map/call.js';
import { contactOf, contactUnified } from '../../src/map/contact.js';
import { leadOf, leadUnified, organizationOf, organizationUnified } from '../../src/map/customer.js';
import { dealOf, dealUnified } from '../../src/map/deal.js';
import { meetingOf, meetingUnified } from '../../src/map/meeting.js';
import type { View } from '../../src/map/record.js';
import { taskOf, taskUnified } from '../../src/map/task.js';
import { quoted } from '../../src/requests.js';
import { statusField } from '../../src/statuses.js';
import { userOf } from '../../src/user.js';
import { Row } from '../../src/vendor/record.js';

// The seed is fixed, so a run is the same every time.
const runs = { seed: 20261231, numRuns: 100 };
const view: View = { definitions: [], settings: TenantSettings.parse({}) };
const href = 'https://123456.suitetalk.api.netsuite.com/services/rest/record/v1/customer/7';
const value = fc.oneof(
  fc.jsonValue(),
  fc.constantFrom('', ' ', '7', '2026-02-30', '2026-02-01', '2026-02-01T00:00:00Z', '25:00', '10:00', 'GMT', 'a@b'),
  fc.constantFrom({ id: '7' }, { id: '7', links: [{ rel: 'self', href }] }, { items: [{}] }),
  fc.constant({ id: '7', name: 'Open', stage: { id: 'PROSPECT' } }),
  fc.integer(),
  fc.boolean(),
);
const readers = [
  ['organization', organizationOf, organizationUnified],
  ['contact', contactOf, contactUnified],
  ['lead', leadOf, leadUnified],
  ['deal', dealOf, { ...dealUnified, closeDate: '', currency: '', [statusField]: '' }],
  ['task', taskOf, taskUnified],
  ['call', callOf, callUnified],
  ['meeting', meetingOf, { ...meetingUnified, timezone: '' }],
  ['user', userOf, { ...activityUnified, firstName: '', lastName: '', entityId: '', email: '', isInactive: '' }],
] as const;

describe('whatever the CRM sends in its fields', () => {
  it.each(readers)('a %s is read or left out, and never throws', async (_name, read, fields) => {
    const keys = Object.keys(fields).filter((key) => key !== 'id');
    await fc.assert(
      fc.property(fc.dictionary(fc.constantFrom(...keys), value, { maxKeys: 12 }), (held) => {
        const row = Row.parse({ ...held, id: '7' });
        expect(read(row, view)?.id ?? '7').toBe('7');
      }),
      runs,
    );
  });
});

describe('text from outside', () => {
  it('stays one value in a condition', async () => {
    await fc.assert(
      fc.property(fc.string(), (text) => {
        const inside = quoted(text)?.slice(1, -1);
        expect(inside).toBe(text.includes('"') ? undefined : text);
      }),
      runs,
    );
  });

  it('gives a host of the vendor or no account', async () => {
    const [, wildcard = ''] = allowedHosts;
    await fc.assert(
      fc.property(fc.oneof(fc.string(), fc.webUrl(), fc.domain()), (text) => {
        const account = accountOf(text);
        const host = account === undefined ? undefined : new URL(signInUrl(account, 'token')).hostname;
        expect(host?.endsWith(wildcard.slice(1)) ?? true).toBe(true);
      }),
      runs,
    );
  });
});
