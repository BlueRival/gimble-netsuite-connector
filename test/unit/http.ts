import {
  type AuthContext,
  type CallContext,
  type Classifier,
  Credentials,
  fail,
  type FieldCache,
  type HttpClient,
  type HttpRequest,
  type HttpResponse,
  type Outcome,
  parseJson,
  TenantSettings,
  TenantSummary,
} from '@gimble/core/connector';
import { fakeClock } from '@gimble/core/testkit';

const root = 'https://123456.suitetalk.api.netsuite.com/services/rest/record/v1/';

/** The answer to a create: empty, with the address of the new record. */
export const madeAt = (path: string) => ({ made: `${root}${path}` });
/** A refusal with this status. */
export const refusedWith = (refused: number) => ({ refused });
/** A page with these ids, and no other after it. */
export const idsOf = (ids: readonly string[]) => ({ items: ids.map((id) => ({ id })), hasMore: false, offset: 0 });

/** The answer that one of the bodies stands for. */
function responseOf(body: object | null | undefined): HttpResponse {
  if (body === null) return { status: 204, headers: {}, bodyText: '' };
  if (body !== undefined && 'made' in body)
    return { status: 204, headers: { location: String(body.made) }, bodyText: '' };
  if (body !== undefined && 'refused' in body) return { status: Number(body.refused), headers: {}, bodyText: '{}' };
  return { status: 200, headers: {}, bodyText: JSON.stringify(body ?? {}) };
}

/**
 * An HTTP client that answers each request with the next body in `bodies`, and keeps the requests. A null is an empty
 * answer with status 204, and `madeAt` and `refusedWith` give the others. The classifier decides about each answer, as
 * it does in core.
 */
export function fakeHttp(bodies: readonly (object | null)[]) {
  const sent: HttpRequest[] = [];
  const answer = (request: HttpRequest, classify: Classifier): Outcome<HttpResponse> => {
    sent.push(request);
    const response = responseOf(bodies[sent.length - 1]);
    const meaning = classify(response);
    if (meaning.kind === 'ok') return { ok: true, value: response };
    if (meaning.kind === 'error') return { ok: false, error: meaning.error };
    return fail(meaning.reason, 'retry');
  };
  const http: HttpClient = {
    json: async (request, schema, classify) => {
      const got = answer(request, classify);
      if (!got.ok) return got;
      const parsed = parseJson(got.value.bodyText, schema);
      return parsed.ok
        ? { ok: true, value: { value: parsed.value, response: got.value } }
        : fail('response_invalid', 'bad');
    },
    text: async (request, classify) => answer(request, classify),
  };
  return { http, sent };
}

const ignore = () => undefined;
const logger = { debug: ignore, info: ignore, warn: ignore, error: ignore };

/** An auth context around `http`, with the clock at 2026-01-01T00:00:00Z. */
export function authContext(http: HttpClient): AuthContext {
  return { http, clock: fakeClock(), logger, signal: new AbortController().signal };
}

const noFields: FieldCache = {
  definitions: async () => ({ ok: true, value: [] }),
  settings: async () => ({ ok: true, value: TenantSettings.parse({}) }),
};

/** A call context around `http`, for tenant 123456 signed in to account 123456, with `fields` as the field cache. */
export function callContext(http: HttpClient, fields: FieldCache = noFields): CallContext {
  return {
    ...authContext(http),
    tenant: TenantSummary.parse({ tenantId: '123456', attributes: {} }),
    credentials: Credentials.parse({
      kind: 'oauth',
      accessToken: 'access-1',
      attributes: { accountId: '123456' },
    }),
    fields,
  };
}
