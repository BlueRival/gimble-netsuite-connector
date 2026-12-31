// The ways to sign in, and the refresh of a token. D stands for
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_158081944642.html (the sign-in page; the redirect names the account in `company`)
// D section_158081952044.html (the token, refresh and revoke requests)
import {
  type AuthContext,
  type BrowserSignIn,
  type ConnectorAuth,
  type Credentials,
  fail,
  type Outcome,
} from '@gimble/core/connector';
import { accountOf, authorizeUrl } from './api.js';
import { certificate, renewCertificate } from './certificate.js';
import { classifyToken } from './classify.js';
import type { Options } from './options.js';
import { askToken, type Form, post, scope, signedIn } from './token.js';

/** How the credentials go on a request. */
export function apply(credentials: Credentials) {
  const token = credentials.kind === 'oauth' ? credentials.accessToken : credentials.apiKey;
  return { headers: { authorization: `Bearer ${token}` } };
}

interface Client {
  readonly id: string;
  readonly headers: Form;
}

function clientOf({ clientId: id, clientSecret }: Options): Client | undefined {
  if (id === undefined || clientSecret === undefined) return undefined;
  return { id, headers: { authorization: `Basic ${Buffer.from(`${id}:${clientSecret}`).toString('base64')}` } };
}

/** The sign-in of a person, who picks the account and the role on the vendor's page. */
const browserSignIn = ({ id, headers }: Client): BrowserSignIn => ({
  fields: [],
  pkce: true,
  authorizationUrl: ({ returnUrl, state, pkceChallenge }) => {
    const pkce = pkceChallenge === undefined ? {} : { code_challenge: pkceChallenge, code_challenge_method: 'S256' };
    const query = { response_type: 'code', client_id: id, redirect_uri: returnUrl, scope, state };
    return { ok: true, value: `${authorizeUrl}?${new URLSearchParams({ ...query, ...pkce }).toString()}` };
  },
  exchange: async (ctx, { returnUrl, returned, pkceVerifier }) => {
    const accountId = accountOf(returned['company']);
    if (accountId === undefined) return fail('response_invalid', 'The CRM did not name the account of this sign-in.');
    const verifier = pkceVerifier === undefined ? {} : { code_verifier: pkceVerifier };
    const code = returned['code'] ?? '';
    const form = { grant_type: 'authorization_code', code, redirect_uri: returnUrl, ...verifier };
    const got = await askToken(ctx, { accountId, form, headers });
    return got.ok ? { ok: true, value: signedIn(got.value, accountId) } : got;
  },
});

/** The account and the refresh token of credentials from the browser, with the client they belong to. */
function grantOf(client: Client | undefined, credentials: Credentials) {
  const accountId = accountOf(credentials.attributes['accountId']);
  const refreshToken = credentials.kind === 'oauth' ? credentials.refreshToken : undefined;
  if (client === undefined || accountId === undefined || refreshToken === undefined) return undefined;
  return { accountId, refreshToken, headers: client.headers };
}

const refreshWith =
  (client: Client | undefined) =>
  async (ctx: AuthContext, credentials: Credentials): Promise<Outcome<Credentials>> => {
    const renew = renewCertificate(credentials);
    if (renew !== undefined) return renew(ctx);
    const grant = grantOf(client, credentials);
    if (grant === undefined) return fail('auth_required', 'These credentials cannot be refreshed. Sign in again.');
    const form = { grant_type: 'refresh_token', refresh_token: grant.refreshToken };
    return askToken(ctx, { accountId: grant.accountId, form, headers: grant.headers });
  };

const revokeWith =
  (client: Client | undefined) =>
  async (ctx: AuthContext, credentials: Credentials): Promise<Outcome<void>> => {
    const grant = grantOf(client, credentials);
    // A token from a certificate ends by itself within the hour, and has nothing to revoke.
    if (grant === undefined) return { ok: true, value: undefined };
    const { accountId, headers, refreshToken: token } = grant;
    const done = await ctx.http.text(post('revoke', { accountId, form: { token }, headers }), classifyToken);
    return done.ok ? { ok: true, value: undefined } : done;
  };

/** With a certificate always, and through the browser when the operator gave a client id and secret. */
export function authFor(options: Options): ConnectorAuth {
  const client = clientOf(options);
  return {
    apply,
    certificate,
    ...(client === undefined ? {} : { oauth: browserSignIn(client) }),
    refresh: refreshWith(client),
    revoke: revokeWith(client),
  };
}
