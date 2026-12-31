import { type ConnectorVersion, type CrmConnector, UsageError } from '@gimble/core/connector';
import { allowedHosts, API_VERSION } from './api.js';
import { authFor } from './auth.js';
import { callFeatures, calls } from './call.js';
import { contactFeatures, contacts } from './contact.js';
import { dealFeatures, deals } from './deal.js';
import { fields } from './fields.js';
import { leadFeatures, leads } from './lead.js';
import { meetingFeatures, meetings } from './meeting.js';
import { type NetSuiteOptions, Options } from './options.js';
import { organizationFeatures, organizations } from './organization.js';
import { pipelineFeatures, pipelines } from './pipeline.js';
import { displayName, limits } from './profile.js';
import { taskFeatures, tasks } from './task.js';
import { userFeatures, users } from './user.js';

export type { NetSuiteOptions } from './options.js';

const version: ConnectorVersion = {
  features: {
    user: userFeatures,
    organization: organizationFeatures,
    contact: contactFeatures,
    lead: leadFeatures,
    deal: dealFeatures,
    task: taskFeatures,
    call: callFeatures,
    meeting: meetingFeatures,
    pipeline: pipelineFeatures,
  },
  objects: {
    user: users,
    organization: organizations,
    contact: contacts,
    lead: leads,
    deal: deals,
    pipeline: pipelines,
    task: tasks,
    call: calls,
    meeting: meetings,
  },
  fields,
};

function checked(given: NetSuiteOptions): Options {
  const parsed = Options.safeParse(given);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map(({ path, message }) => `${path.join('.') || 'options'}: ${message}`);
  throw new UsageError(`The connector options are not valid. ${problems.join(' ')}`);
}

/** The NetSuite connector, for `connectors` of `createCore`. Options that are wrong throw a `UsageError`. */
export class NetSuite implements CrmConnector {
  readonly name = 'netsuite';
  readonly displayName = displayName;
  readonly allowedHosts = allowedHosts;
  readonly versions = { [API_VERSION]: version };
  readonly defaultVersion: string;
  readonly auth: CrmConnector['auth'];
  readonly limits: CrmConnector['limits'];
  readonly timeoutMs: number | undefined;

  constructor(options: NetSuiteOptions = {}) {
    const given = checked(options);
    this.auth = authFor(given);
    this.defaultVersion = given.defaultVersion ?? API_VERSION;
    this.limits = given.limits ?? limits;
    this.timeoutMs = given.timeoutMs;
  }
}
