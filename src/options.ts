import { LimitRule } from '@gimble/core/connector';
import { z } from 'zod';
import { API_VERSION } from './api.js';

/** The settings of the operator, set once for every account. */
export const Options = z
  .strictObject({
    /** The client id of the operator's integration record. With `clientSecret`, people can sign in with the browser. */
    clientId: z.string().min(1).exactOptional(),
    /** The client secret of the same integration record. */
    clientSecret: z.string().min(1).exactOptional(),
    defaultVersion: z.enum([API_VERSION]).exactOptional(),
    /** The request limits, in place of the connector's own. For accounts whose service tier allows more. */
    limits: z.array(LimitRule).readonly().exactOptional(),
    /** How long one try of a request may take. The default is 30 seconds. */
    timeoutMs: z.number().int().positive().exactOptional(),
  })
  .refine(({ clientId, clientSecret }) => (clientId === undefined) === (clientSecret === undefined), {
    error: 'Give clientId and clientSecret together, or neither.',
  })
  .readonly();
export type Options = z.infer<typeof Options>;
/** What `new NetSuite()` takes. */
export type NetSuiteOptions = z.input<typeof Options>;
