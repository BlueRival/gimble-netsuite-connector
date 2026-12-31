// Calendar events as unified meetings. Written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_161013672126.html
import type { Meeting, MeetingCreate, MeetingUpdate } from '@gimble/core';
import type { FeatureOf, ObjectHandler } from '@gimble/core/connector';
import { common, kept, maxLinks, readOnly, readWrite, required, unreadable } from './features.js';
import { meetingOf, meetingSent, type Planned } from './map/meeting.js';
import { recordHandlers } from './records.js';

const {
  list,
  get,
  create,
  update,
  delete: remove,
} = recordHandlers<Meeting, MeetingUpdate & Planned>({
  objectType: 'meeting',
  record: 'calendarEvent',
  read: meetingOf,
  sent: meetingSent,
  lines: true,
});

export const meetings: ObjectHandler<Meeting, MeetingCreate, MeetingUpdate> = {
  list,
  get,
  create: (ctx, input) => create(ctx, { ...input, status: 'CONFIRMED' }),
  update,
  delete: remove,
};

export const meetingFeatures: FeatureOf<'meeting'> = {
  ...common,
  searchFields: [],
  customFields: true,
  timePrecision: 'minute',
  maxLinks,
  fields: {
    subject: required,
    body: readWrite,
    bodyHtml: unreadable,
    ownerId: kept,
    startAt: required,
    endAt: required,
    allDay: kept,
    location: readWrite,
    attendees: readOnly,
    links: kept,
  },
};
