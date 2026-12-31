import { UsageError } from '@gimble/core/connector';
import { describe, expect, it } from 'vitest';
import { NetSuite } from '../../src/index.js';

describe('NetSuite', () => {
  it('needs no options, and then offers the certificate only', () => {
    const { auth } = new NetSuite();
    expect(auth.certificate).toBeDefined();
    expect(auth.oauth).toBeUndefined();
  });

  it('offers the sign-in through the browser when it has a client id and secret', () => {
    expect(new NetSuite({ clientId: 'client-1', clientSecret: 'secret-1' }).auth.oauth).toBeDefined();
  });

  it('refuses a client id without its secret', () => {
    expect(() => new NetSuite({ clientId: 'client-1' })).toThrow(UsageError);
  });

  it('takes the limits, the time limit and the version of the options', () => {
    const limits = [{ kind: 'concurrency', scope: 'tenant', limit: 15 }] as const;
    const given = { limits, timeoutMs: 5000, defaultVersion: 'v1' } as const;
    expect(new NetSuite(given)).toMatchObject(given);
  });
});
