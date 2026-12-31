// The sign-in with a certificate that the customer has in their own account. No person signs in, and there is no
// refresh token, so the connector keeps the answers with the credentials and asks for each new token with them. From:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_162755359851.html
import {
  type AuthContext,
  type Credentials,
  type DirectSignIn,
  fail,
  type InputField,
  type Outcome,
} from '@gimble/core/connector';
import { accountOf, signInUrl } from './api.js';
import { signedToken, signerFrom } from './jwt.js';
import { accountId, certificateId, clientId, privateKey } from './profile.js';
import { askToken, type Form, scope, signedIn } from './token.js';

const refused =
  'The CRM refused these values. Check them, and that the certificate is valid and belongs to this client ID.';

/** One of the kept answers. Core lets no sign-in start without the required ones. */
const answerTo = ({ key }: InputField, kept: Form) => kept[key] ?? '';

const refuse = ({ key, label }: InputField, message: string) =>
  fail('validation_failed', `This answer is not valid: ${label}.`, { issues: [{ path: key, message }] });

async function ask(ctx: AuthContext, account: string, kept: Form): Promise<Outcome<Credentials>> {
  const signer = signerFrom(answerTo(privateKey, kept));
  if (signer === undefined)
    return refuse(privateKey, 'Enter an RSA or EC private key in PEM form, without a passphrase.');
  const assertion = signedToken(signer, {
    clientId: answerTo(clientId, kept),
    certificateId: answerTo(certificateId, kept),
    scope,
    audience: signInUrl(account, 'token'),
    now: ctx.clock.now(),
  });
  const form = {
    grant_type: 'client_credentials',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: assertion,
  };
  return askToken(ctx, { accountId: account, form }, kept);
}

export const certificate: DirectSignIn = {
  fields: [accountId, clientId, certificateId, privateKey],
  signIn: async (ctx, values) => {
    const kept = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]));
    const account = accountOf(kept[accountId.key]);
    if (account === undefined) return refuse(accountId, 'Enter the account ID, such as 123456 or 123456_SB1.');
    const got = await ask(ctx, account, kept);
    if (got.ok) return { ok: true, value: signedIn(got.value, account) };
    return got.error.code === 'auth_required' ? { ...got, error: { ...got.error, message: refused } } : got;
  },
};

/** Asks for the next token. Undefined when the credentials are not from a certificate. */
export function renewCertificate({ attributes }: Credentials) {
  const account = accountOf(attributes[accountId.key]);
  if (account === undefined || attributes[privateKey.key] === undefined) return undefined;
  return (ctx: AuthContext) => ask(ctx, account, attributes);
}
