// Tasks as unified tasks. Written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_161039060436.html
import type { Task, TaskCreate, TaskUpdate } from '@gimble/core';
import type { FeatureOf, ObjectHandler } from '@gimble/core/connector';
import { common, kept, maxLinks, readWrite, required, unreadable } from './features.js';
import { taskOf, taskSent } from './map/task.js';
import { recordHandlers } from './records.js';

const {
  list,
  get,
  create,
  update,
  delete: remove,
} = recordHandlers<Task, TaskUpdate>({
  objectType: 'task',
  record: 'task',
  read: taskOf,
  sent: taskSent,
});

export const tasks: ObjectHandler<Task, TaskCreate, TaskUpdate> = { list, get, create, update, delete: remove };

export const taskFeatures: FeatureOf<'task'> = {
  ...common,
  searchFields: [],
  customFields: true,
  dueKinds: ['date'],
  maxLinks,
  fields: {
    subject: required,
    body: readWrite,
    bodyHtml: unreadable,
    ownerId: kept,
    due: kept,
    done: { ...kept, writtenThrough: 'taskStatus' },
    completedAt: unreadable,
    priority: kept,
    taskStatus: kept,
    links: kept,
  },
};
