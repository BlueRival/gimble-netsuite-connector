// How tasks become unified tasks and back. Written from the record task of the REST API Browser, and
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_161039060436.html (a new task)
// The date of completion has no time of day, so the moment a task was completed is not known.
import { type JsonObject, Task, type TaskUpdate } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import type { Row } from '../vendor/record.js';
import { activityOf, activitySent, activityUnified } from './activity.js';
import {
  baseOf,
  clearedSent,
  customSent,
  entry,
  idAt,
  idOf,
  invalid,
  joinParts,
  type Part,
  refSent,
  text,
  type UnifiedFields,
  type View,
} from './record.js';
import { dateOf } from './time.js';

export const taskUnified: UnifiedFields = {
  ...activityUnified,
  assigned: 'ownerId',
  dueDate: 'due',
  priority: 'priority',
  status: 'taskStatus',
};

const completed = 'COMPLETE';
export const taskStatuses = [
  ['NOTSTART', 'Not Started'],
  ['PROGRESS', 'In Progress'],
  [completed, 'Completed'],
] as const;
const [[notStarted]] = taskStatuses;

const priorities = { low: 'LOW', normal: 'MEDIUM', high: 'HIGH' } as const;

export function taskOf(row: Row, view: View): Task {
  const status = idAt(row, 'status');
  const due = dateOf(text(row, 'dueDate'));
  const priority = Object.entries(priorities).find(([, id]) => id === idAt(row, 'priority'))?.[0];
  return Task.parse({
    ...baseOf(row, view),
    ...activityOf(row),
    ...entry('ownerId', idOf(row, 'assigned', 'user')),
    ...entry('due', due === undefined ? undefined : { kind: 'date', date: due }),
    done: status === completed,
    ...entry('priority', priority),
    ...entry('taskStatus', status),
  });
}

function statusSent({ done, taskStatus }: TaskUpdate): Part {
  if (taskStatus === undefined) {
    return { ok: true, value: done === undefined ? {} : { status: done ? completed : notStarted } };
  }
  if (!taskStatuses.some(([id]) => id === taskStatus)) return invalid('taskStatus', 'Give the key of a task status.');
  if (done !== undefined && done !== (taskStatus === completed)) {
    return invalid('taskStatus', 'The status Completed goes with a finished task, and every other with an open one.');
  }
  return { ok: true, value: { status: taskStatus } };
}

function dueSent(due: TaskUpdate['due']): Part {
  if (due === undefined) return { ok: true, value: {} };
  if (due.kind !== 'date') return invalid('due', 'This CRM keeps the day a task is due. Give a date.');
  return { ok: true, value: { dueDate: due.date } };
}

export const taskSent = (changes: TaskUpdate, view: View, clear: readonly string[]): Outcome<JsonObject> =>
  joinParts([
    clearedSent(taskUnified, clear),
    activitySent(changes),
    refSent('ownerId', 'assigned', changes.ownerId),
    dueSent(changes.due),
    statusSent(changes),
    { ok: true, value: entry('priority', changes.priority === undefined ? undefined : priorities[changes.priority]) },
    customSent(changes, view),
  ]);
