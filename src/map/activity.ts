// What tasks, phone calls and events share. Written from the records task, phoneCall and calendarEvent of the REST API
// Browser (title, message, company, contact, transaction).
// A company can be a customer in any stage. The link does not say which, so it is read as an organization.
import type { ObjectType, RecordRef } from '@gimble/core';
import type { Row } from '../vendor/record.js';
import { entry, idOf, invalid, joinParts, type Part, refSent, text, type UnifiedFields } from './record.js';

const linkFields = [
  ['company', 'organization'],
  ['contact', 'contact'],
  ['transaction', 'deal'],
] as const satisfies readonly (readonly [string, ObjectType])[];

/** The record fields every activity has. */
export const activityUnified: UnifiedFields = {
  id: 'id',
  createdDate: 'createdAt',
  lastModifiedDate: 'updatedAt',
  title: 'subject',
  message: 'body',
  company: 'links',
  contact: 'links',
  transaction: 'links',
};

export const activityOf = (row: Row) => ({
  ...entry('subject', text(row, 'title')),
  ...entry('body', text(row, 'message')),
  links: linkFields.flatMap(([key, objectType]) => {
    const id = idOf(row, key, objectType);
    return id === undefined ? [] : [{ objectType, id }];
  }),
});

/** Points an activity to its records. A kind of record that the list leaves out is taken away. */
function linksSent(links: readonly RecordRef[] | undefined): Part {
  if (links === undefined) return { ok: true, value: {} };
  const kinds = linkFields.map(([, objectType]): ObjectType => objectType);
  const wrong = links.findIndex(({ objectType }, index) => {
    const first = links.findIndex((each) => each.objectType === objectType);
    return !kinds.includes(objectType) || first !== index;
  });
  if (wrong !== -1)
    return invalid(`links.${String(wrong)}`, 'Give at most one organization, one contact and one deal.');
  return joinParts(
    linkFields.map(([key, objectType]) => {
      const link = links.find((each) => each.objectType === objectType);
      return link === undefined ? { ok: true, value: { [key]: null } } : refSent('links', key, link.id);
    }),
  );
}

interface Changes {
  readonly subject?: string;
  readonly body?: string;
  readonly links?: readonly RecordRef[];
}

export const activitySent = ({ subject, body, links }: Changes): Part =>
  joinParts([{ ok: true, value: { ...entry('title', subject), ...entry('message', body) } }, linksSent(links)]);
