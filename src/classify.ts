// What an answer means, in Gimble's terms. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1545141947.html and the pages next to it (status codes; the error body with o:errorDetails)
// D section_158081952044.html (the errors of the token address: invalid_client with 401, others with 400)
import { type Classification, type Classifier, type HttpResponse, parseJson } from '@gimble/core/connector';
import { z } from 'zod';

const Detail = z.looseObject({ detail: z.string().optional(), 'o:errorCode': z.string().optional() });
const ErrorBody = z.looseObject({ 'o:errorDetails': z.array(Detail) });
const TokenError = z.looseObject({ error: z.string() });
type Code = Extract<Classification, { kind: 'error' }>['error']['code'];
type Meaning = readonly [Code, string];

/** What the connector says for each kind of failure. */
export const messages = {
  auth: 'The CRM refused the credentials. Ask the user to sign in again.',
  permission: 'The user who signed in may not do this in the CRM. Ask an administrator to allow it.',
  missing: 'The CRM has no such record.',
  input: 'The CRM refused the input.',
  redirect: 'The CRM answered with a redirect, which Gimble does not follow.',
  rejected: 'The CRM refused the request.',
  app: 'The sign-in service refused this application. Check its client id and secret.',
  down: 'The CRM could not handle the request.',
} as const;

const byStatus = new Map<number, Meaning>([
  [400, ['validation_failed', messages.input]],
  [401, ['auth_required', messages.auth]],
  [403, ['permission_denied', messages.permission]],
  [404, ['not_found', messages.missing]],
]);

const refused = ([code, message]: Meaning, diagnostic: { code?: string; message?: string }): Classification => ({
  kind: 'error',
  error: { code, message, retryable: false },
  diagnostic,
});

/** The answers that ask for another try, which a request gets when it is safe to send again. */
const retried = new Map<number, 'rate_limited' | 'unavailable'>([
  [429, 'rate_limited'],
  [503, 'unavailable'],
]);

/** The vendor's own words about a failure, for the log of the operator. */
function vendorWords(bodyText: string) {
  const parsed = parseJson(bodyText, ErrorBody);
  const first = parsed.ok ? parsed.value['o:errorDetails'][0] : undefined;
  const { 'o:errorCode': code, detail: message } = first ?? {};
  return { ...(code === undefined ? {} : { code }), ...(message === undefined ? {} : { message }) };
}

function failed({ status, bodyText }: HttpResponse): Classification {
  const diagnostic = vendorWords(bodyText);
  const reason = retried.get(status);
  if (reason !== undefined) return { kind: 'retry', reason, diagnostic };
  if (status >= 500) return refused(['unavailable', messages.down], diagnostic);
  return refused(byStatus.get(status) ?? ['rejected', messages.rejected], diagnostic);
}

export const classify: Classifier = (response) => {
  const { status } = response;
  if (status >= 200 && status < 300) return { kind: 'ok' };
  if (status >= 300 && status < 400) return refused(['response_invalid', messages.redirect], {});
  return failed(response);
};

/** The errors of the token address that are about the application, not the user. */
const appErrors: ReadonlySet<string> = new Set(['invalid_client', 'unauthorized_client', 'invalid_scope']);

/** The meaning of an answer of the token address, which names a failure in `error`. */
export const classifyToken: Classifier = (response) => {
  const parsed = parseJson(response.bodyText, TokenError);
  if (!parsed.ok || response.status === 429 || response.status >= 500) return classify(response);
  const { error: code } = parsed.value;
  return refused(appErrors.has(code) ? ['rejected', messages.app] : ['auth_required', messages.auth], { code });
};
