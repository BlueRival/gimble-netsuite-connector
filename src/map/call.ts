// How phone calls become unified calls and back. Written from the record phoneCall of the REST API Browser, and
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_161038772855.html (a new phone call)
// A phone call has a date. A time of day needs a reserved place in a calendar, so a call is known to the day.
import { Call, type CallUpdate, type JsonObject } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import type { Row } from '../vendor/record.js';
import { activityOf, activitySent, activityUnified } from './activity.js';
import {
  baseOf,
  clearedSent,
  customSent,
  entry,
  idOf,
  joinParts,
  refSent,
  text,
  type UnifiedFields,
  type View,
} from './record.js';
import { dayOf, midnightOf } from './time.js';

export const callUnified: UnifiedFields = {
  ...activityUnified,
  assigned: 'ownerId',
  startDate: 'at',
  phone: 'phone',
};

/** The unified call, or nothing for one without a date. */
export function callOf(row: Row, view: View): Call | undefined {
  const at = midnightOf(text(row, 'startDate'));
  if (at === undefined) return undefined;
  return Call.parse({
    ...baseOf(row, view),
    ...activityOf(row),
    ...entry('ownerId', idOf(row, 'assigned', 'user')),
    at,
    ...entry('phone', text(row, 'phone')),
  });
}

/** What only a new call needs: its status. */
export interface Logged {
  readonly status?: 'COMPLETE';
}

export const callSent = (changes: CallUpdate & Logged, view: View, clear: readonly string[]): Outcome<JsonObject> =>
  joinParts([
    clearedSent(callUnified, clear),
    activitySent(changes),
    {
      ok: true,
      value: {
        ...entry('startDate', changes.at === undefined ? undefined : dayOf(changes.at)),
        ...entry('phone', changes.phone),
        ...entry('status', changes.status),
      },
    },
    refSent('ownerId', 'assigned', changes.ownerId),
    customSent(changes, view),
  ]);
