// The token request and what its answer becomes, written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_158081952044.html (a form; the client id and
// secret as Basic credentials; the answer to a refresh has no new refresh token, and core keeps the old one)
import { type AuthContext, Credentials, type HttpRequest, type Outcome, SignedIn } from '@gimble/core/connector';
import { signInUrl } from './api.js';
import { classifyToken } from './classify.js';
import { Token } from './vendor/auth.js';

/** The one scope a link needs: the REST API. */
export const scope = 'rest_webservices';

export type Form = Readonly<Record<string, string>>;

/** A request to the sign-in service of an account. */
export interface Ask {
  readonly accountId: string;
  readonly form: Form;
  readonly headers?: Form;
}

export const post = (path: 'token' | 'revoke', { accountId, form, headers = {} }: Ask): HttpRequest => ({
  method: 'POST',
  url: signInUrl(accountId, path),
  operation: `oauth.${path}`,
  retrySafe: false,
  auth: 'none',
  headers,
  body: { kind: 'form', value: form },
});

/** Asks for a token. `kept` is what the connector needs to ask for the next one. */
export async function askToken(ctx: AuthContext, ask: Ask, kept: Form = {}): Promise<Outcome<Credentials>> {
  const got = await ctx.http.json(post('token', ask), Token, classifyToken);
  if (!got.ok) return got;
  const { access_token: accessToken, refresh_token: refreshToken, expires_in: seconds } = got.value.value;
  const credentials = Credentials.parse({
    kind: 'oauth',
    accessToken,
    accessTokenExpiresAt: new Date(ctx.clock.now() + seconds * 1000).toISOString(),
    scopes: [scope],
    attributes: { ...kept, accountId: ask.accountId },
    ...(refreshToken === undefined ? {} : { refreshToken }),
  });
  return { ok: true, value: credentials };
}

/** The credentials and the one account they reach. */
export const signedIn = (credentials: Credentials, accountId: string): SignedIn =>
  SignedIn.parse({ credentials, tenant: { tenantId: accountId, attributes: {} } });
