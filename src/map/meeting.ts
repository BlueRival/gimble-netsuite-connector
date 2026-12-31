// How calendar events become unified meetings and back. Written from the records calendarEvent and
// calendarEvent-attendeeElement of the REST API Browser, and
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_161013672126.html (a new event)
// An event has one date, a start and an end on it, and a time zone. How attendees are written is not documented.
import { type JsonObject, Meeting, type MeetingUpdate } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import { z } from 'zod';
import { linesOf, Ref, type Row } from '../vendor/record.js';
import { activityOf, activitySent, activityUnified } from './activity.js';
import {
  baseOf,
  clearedSent,
  customSent,
  entry,
  idOf,
  invalid,
  joinParts,
  objectTypeOf,
  type Part,
  refSent,
  text,
  type UnifiedFields,
  valueAt,
  type View,
} from './record.js';
import { dayMs, dayOf, midnightOf, momentOf, timeOf, writtenZone } from './time.js';

export const meetingUnified: UnifiedFields = {
  ...activityUnified,
  organizer: 'ownerId',
  startDate: 'startAt',
  startTime: 'startAt',
  endTime: 'endAt',
  allDayEvent: 'allDay',
  location: 'location',
  attendee: 'attendees',
};

const Attendee = z.looseObject({ attendee: Ref, response: Ref.optional() });
const responses = new Map([
  ['ACCEPTED', 'accepted'],
  ['DECLINED', 'declined'],
  ['TENTATIVE', 'tentative'],
  ['NO_RESPONSE', 'none'],
]);

function attendeeOf({ attendee, response }: z.infer<typeof Attendee>) {
  const objectType = objectTypeOf(attendee);
  const isPerson = objectType === 'user' || objectType === 'contact';
  return {
    ...entry('name', attendee.refName),
    ...entry('ref', isPerson ? { objectType, id: attendee.id } : undefined),
    ...entry('response', responses.get(response?.id ?? '')),
  };
}

const attendeesOf = (row: Row) => {
  const lines = linesOf(Attendee).safeParse(valueAt(row, 'attendee'));
  return lines.success ? lines.data.items.map(attendeeOf) : [];
};

function timesOf(row: Row) {
  const date = text(row, 'startDate');
  if (valueAt(row, 'allDayEvent') === true) {
    const startAt = midnightOf(date);
    if (startAt === undefined) return undefined;
    return { startAt, endAt: new Date(Date.parse(startAt) + dayMs).toISOString(), allDay: true };
  }
  const zone = text(row, 'timezone') ?? '';
  const startAt = momentOf(date, text(row, 'startTime'), zone);
  const endAt = momentOf(date, text(row, 'endTime'), zone);
  if (startAt === undefined || endAt === undefined || endAt < startAt) return undefined;
  return { startAt, endAt, allDay: false };
}

/** The unified meeting, or nothing for an event that does not say when it is. */
export function meetingOf(row: Row, view: View): Meeting | undefined {
  const times = timesOf(row);
  if (times === undefined) return undefined;
  return Meeting.parse({
    ...baseOf(row, view),
    ...activityOf(row),
    ...times,
    ...entry('ownerId', idOf(row, 'organizer', 'user')),
    ...entry('location', text(row, 'location')),
    attendees: attendeesOf(row),
  });
}

function allDaySent(startAt: string, endAt: string): Part {
  if (Date.parse(startAt) % dayMs !== 0) return invalid('startAt', 'An all-day meeting starts at midnight UTC.');
  if (Date.parse(endAt) - Date.parse(startAt) !== dayMs) {
    return invalid('endAt', 'An all-day meeting in this CRM lasts one day. Give the next midnight UTC.');
  }
  return { ok: true, value: { startDate: dayOf(startAt), allDayEvent: true } };
}

function timedSent(startAt: string, endAt: string, allDay: false | undefined): Part {
  if (endAt < startAt) return invalid('endAt', 'A meeting ends after it starts. Give a later end.');
  if (dayOf(startAt) !== dayOf(endAt)) {
    return invalid('endAt', 'A meeting in this CRM starts and ends on the same day, in UTC.');
  }
  const times = { startDate: dayOf(startAt), startTime: timeOf(startAt), endTime: timeOf(endAt) };
  return { ok: true, value: { ...times, timezone: writtenZone, timedEvent: true, ...entry('allDayEvent', allDay) } };
}

function timesSent({ startAt, endAt, allDay }: MeetingUpdate): Part {
  if ([startAt, endAt, allDay].every((each) => each === undefined)) return { ok: true, value: {} };
  if (startAt === undefined || endAt === undefined) {
    return invalid(startAt === undefined ? 'startAt' : 'endAt', 'Give the start and the end of the meeting together.');
  }
  return allDay === true ? allDaySent(startAt, endAt) : timedSent(startAt, endAt, allDay);
}

/** What only a new meeting needs: its status. */
export interface Planned {
  readonly status?: 'CONFIRMED';
}

export const meetingSent = (
  changes: MeetingUpdate & Planned,
  view: View,
  clear: readonly string[],
): Outcome<JsonObject> =>
  joinParts([
    clearedSent(meetingUnified, clear),
    activitySent(changes),
    timesSent(changes),
    { ok: true, value: { ...entry('location', changes.location), ...entry('status', changes.status) } },
    refSent('ownerId', 'organizer', changes.ownerId),
    customSent(changes, view),
  ]);
