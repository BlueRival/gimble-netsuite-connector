import { generateKeyPairSync, verify, constants } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { authFor } from '../../src/auth.js';
import { classify, classifyToken } from '../../src/classify.js';
import { authContext, fakeHttp } from './http.js';
import { rsa } from './keys.js';

const made = authFor({ clientId: 'client-1', clientSecret: 'secret-1' });
if (!made.oauth || !made.certificate || !made.refresh || !made.revoke) throw new Error('auth');
const { oauth, certificate, refresh, revoke } = made;
const token = { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: '3600', token_type: 'bearer' };
const back = { returnUrl: 'https://a.test/cb', values: {}, pkceVerifier: 'v1' };
const tokenUrl = 'https://123456-sb1.suitetalk.api.netsuite.com/services/rest/auth/oauth2/v1/token';

const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pemOf = (key: typeof rsa.privateKey) => key.export({ type: 'pkcs8', format: 'pem' });
const answers = { accountId: ' 123456_SB1 ', clientId: 'client-2', certificateId: 'cert-1' };

/** The two readable parts of a signed token, the text that was signed, and the signature. */
function opened(form: object | undefined) {
  const jwt = String(new Map(Object.entries(form ?? {})).get('client_assertion'));
  const [head = '', claims = '', signature = ''] = jwt.split('.');
  const read = (part: string) => Buffer.from(part, 'base64url').toString();
  return {
    head: read(head),
    claims: read(claims),
    text: Buffer.from(`${head}.${claims}`),
    signature: Buffer.from(signature, 'base64url'),
  };
}

describe('the sign-in in the browser', () => {
  it('is offered only with the client id and secret of the operator', () => {
    expect(authFor({}).oauth).toBeUndefined();
    expect(authFor({}).certificate).toBeDefined();
  });

  it('asks nothing, and goes to the page that serves every account', () => {
    const page = oauth.authorizationUrl({
      returnUrl: 'https://a.test/cb',
      state: 's1',
      pkceChallenge: 'c1',
      values: {},
    });
    const url = new URL(page.ok ? page.value : '');
    expect([oauth.pkce, oauth.fields]).toEqual([true, []]);
    expect(url.origin + url.pathname).toBe('https://system.netsuite.com/app/login/oauth2/authorize.nl');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'client-1',
      redirect_uri: 'https://a.test/cb',
      scope: 'rest_webservices',
      state: 's1',
      code_challenge: 'c1',
      code_challenge_method: 'S256',
    });
  });

  it('exchanges the code at the account that the address names', async () => {
    const { http, sent } = fakeHttp([token]);
    const got = await oauth.exchange(authContext(http), {
      ...back,
      returned: { code: 'code-1', company: '123456_SB1' },
    });
    const basic = Buffer.from('client-1:secret-1').toString('base64');
    expect(sent[0]).toMatchObject({
      url: tokenUrl,
      headers: { authorization: `Basic ${basic}` },
      body: { value: { code: 'code-1', code_verifier: 'v1', redirect_uri: 'https://a.test/cb' } },
    });
    expect(got).toMatchObject({
      ok: true,
      value: {
        tenant: { tenantId: '123456_SB1' },
        credentials: { refreshToken: 'refresh-1', accessTokenExpiresAt: '2026-01-01T01:00:00.000Z' },
      },
    });
  });

  it.each(['', 'evil.test/', '1.evil', 'a b'])('sends the secret nowhere for the account "%s"', async (company) => {
    const { http, sent } = fakeHttp([]);
    const got = await oauth.exchange(authContext(http), { ...back, returned: { code: 'code-1', company } });
    expect(got.ok || got.error.code).toBe('response_invalid');
    expect(sent).toEqual([]);
  });

  it('refreshes at the same account, and revokes the refresh token', async () => {
    const { http, sent } = fakeHttp([{ access_token: 'access-2', expires_in: 3600 }, null]);
    const old = {
      kind: 'oauth',
      accessToken: 'a',
      refreshToken: 'refresh-1',
      attributes: { accountId: '123456_SB1' },
    } as const;
    const got = await refresh(authContext(http), old);
    await revoke(authContext(http), old);
    expect(sent[0]).toMatchObject({ url: tokenUrl, body: { value: { refresh_token: 'refresh-1' } } });
    expect(sent[1]).toMatchObject({
      url: tokenUrl.replace(/token$/, 'revoke'),
      body: { value: { token: 'refresh-1' } },
    });
    expect(got).toMatchObject({
      ok: true,
      value: { accessToken: 'access-2', attributes: { accountId: '123456_SB1' } },
    });
  });
});

describe('the sign-in with a certificate', () => {
  it('signs a token for the account with an RSA key, whose line breaks may be lost', async () => {
    const { http, sent } = fakeHttp([{ access_token: 'access-1', expires_in: 3600 }]);
    const privateKey = pemOf(rsa.privateKey).replaceAll('\n', ' ');
    const got = await certificate.signIn(authContext(http), { ...answers, privateKey });
    const form = sent[0]?.body?.kind === 'form' ? sent[0].body.value : undefined;
    const jwt = opened(form);
    expect(form).toMatchObject({
      grant_type: 'client_credentials',
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    });
    expect(JSON.parse(jwt.head)).toEqual({ typ: 'JWT', alg: 'PS256', kid: 'cert-1' });
    expect(JSON.parse(jwt.claims)).toEqual({
      iss: 'client-2',
      scope: 'rest_webservices',
      aud: tokenUrl,
      iat: 1767225600,
      exp: 1767225900,
    });
    const pss = { key: rsa.publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 };
    expect(verify('sha256', jwt.text, pss, jwt.signature)).toBe(true);
    expect(got).toMatchObject({ ok: true, value: { tenant: { tenantId: '123456_SB1' } } });
  });

  it('signs with an EC key, and asks for the next token with the kept answers', async () => {
    const { http, sent } = fakeHttp([token, token]);
    const got = await certificate.signIn(authContext(http), { ...answers, privateKey: pemOf(ec.privateKey) });
    if (!got.ok) throw new Error(got.error.message);
    const again = await refresh(authContext(http), got.value.credentials);
    const jwt = opened(sent[1]?.body?.kind === 'form' ? sent[1].body.value : undefined);
    expect(again.ok).toBe(true);
    expect(JSON.parse(jwt.head)).toMatchObject({ alg: 'ES256' });
    const key = { key: ec.publicKey, dsaEncoding: 'ieee-p1363' } as const;
    expect(verify('sha256', jwt.text, key, jwt.signature)).toBe(true);
  });

  it.each([
    [{ ...answers, privateKey: 'not a key' }, 'privateKey'],
    [{ ...answers, accountId: 'evil.test', privateKey: pemOf(ec.privateKey) }, 'accountId'],
  ])('refuses an answer that cannot be right, and sends nothing', async (values, path) => {
    const { http, sent } = fakeHttp([]);
    const got = await certificate.signIn(authContext(http), values);
    expect(got.ok ? undefined : got.error.issues?.[0]?.path).toBe(path);
    expect(sent).toEqual([]);
  });
});

const answer = (status: number, body: object) => ({ status, headers: {}, bodyText: JSON.stringify(body) });
const failure = (code: string) => ({ 'o:errorDetails': [{ detail: 'About Ada Example', 'o:errorCode': code }] });

describe('classify', () => {
  it.each([
    [400, 'INVALID_CONTENT', 'validation_failed'],
    [401, 'INVALID_LOGIN', 'auth_required'],
    [403, 'INSUFFICIENT_PERMISSION', 'permission_denied'],
    [404, 'NONEXISTENT_ID', 'not_found'],
    [405, '', 'rejected'],
    [500, 'UNEXPECTED_ERROR', 'unavailable'],
  ])('reads %i %s as %s, and keeps the words of the vendor out of it', (status, code, unified) => {
    const got = classify(answer(status, failure(code)));
    expect(got.kind === 'error' && got.error.code).toBe(unified);
    expect(got.kind === 'error' && got.error.message).not.toContain('Ada');
  });

  it('tries again when the account has too many requests at once', () => {
    expect(classify(answer(429, failure('CONCURRENCY_LIMIT_EXCEEDED')))).toMatchObject({
      kind: 'retry',
      reason: 'rate_limited',
    });
  });

  it('tells a user who has to sign in again from an application that is set up wrong', () => {
    const codeOf = (error: string) => {
      const got = classifyToken(answer(400, { error }));
      return got.kind === 'error' && got.error.code;
    };
    expect(['invalid_grant', 'invalid_client'].map(codeOf)).toEqual(['auth_required', 'rejected']);
  });
});
