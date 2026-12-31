// Where the REST API lives. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_158081944642.html (the sign-in page that serves every account)
// D section_158081952044.html (the token address of one account)
// D section_1498251763.html (in a host name, account 123456_SB1 is 123456-sb1)
import type { Credentials } from '@gimble/core/connector';

/** The version of the record API every call uses, and the name of the connector's one adapter. */
export const API_VERSION = 'v1';

const LOGIN_HOST = 'system.netsuite.com';
export const allowedHosts = [LOGIN_HOST, '*.suitetalk.api.netsuite.com'];
export const authorizeUrl = `https://${LOGIN_HOST}/app/login/oauth2/authorize.nl`;

/** An account id, such as 123456 or 123456_SB1 for a sandbox. */
const account = /^[A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*$/;

/** The account id in a text, or nothing when the text cannot be one. */
export function accountOf(text: string | undefined): string | undefined {
  const id = text?.trim() ?? '';
  return account.test(id) ? id.toUpperCase().replaceAll('-', '_') : undefined;
}

const services = (accountId: string) =>
  `https://${accountId.toLowerCase().replaceAll('_', '-')}.suitetalk.api.netsuite.com/services/rest`;

/** The address of the sign-in service of an account: `token` or `revoke`. */
export const signInUrl = (accountId: string, path: 'token' | 'revoke') =>
  `${services(accountId)}/auth/oauth2/v1/${path}`;

/** The address of a path of the record API, such as `customer/12`, in the account of the credentials. */
export const rest = ({ attributes }: Pick<Credentials, 'attributes'>, path: string) =>
  `${services(attributes['accountId'] ?? '')}/record/${API_VERSION}/${path}`;
