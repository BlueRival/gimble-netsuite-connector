# NetSuite REST web services: facts from official sources

Read in Oracle's public documentation on 2026-12-31, and never tried on a real account. "NOT STATED" means that no page read
says it. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/, and a name after it is that of a page, such as
https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_1545222128.html.

## Where the field names are

- REST API Browser, linked from D section_157373386674.html: https://system.netsuite.com/help/helpcenter/en_US/APIs/REST_API_Browser/record/v1/2026.1/index.html
  Other releases and plain requests (curl, fetch) get "Page Not Found"; it opens only in a browser and takes about 40 s to load.
- Records REST supports: D chapter_1558962745.html. Customer, contact, opportunity, employee, task, phone call, event, message, customer status: yes.
  Lead and prospect: no record of their own (a `customer` whose `entityStatus` has stage LEAD, PROSPECT or CUSTOMER). User note: NOT in REST, only SOAP (D article_3100712104.html).

## Sign-in (D section_158081944642, section_158081952044, section_158082518856, section_161071224088)

- Step one: GET https://<account>.app.netsuite.com/app/login/oauth2/authorize.nl with response_type=code, client_id, redirect_uri, scope=rest_webservices,
  state of 22 to 1024 characters, code_challenge + code_challenge_method=S256 (required for new integrations from 2027.1). When the account is unknown:
  https://system.netsuite.com/app/login/oauth2/authorize.nl. The redirect carries state, code, role, entity, company (= account id), or error.
- Step two: POST https://<account>.suitetalk.api.netsuite.com/services/rest/auth/oauth2/v1/token, form body, Basic client_id:client_secret.
  Access token 60 minutes, refresh token 7 days. The answer to a refresh lists NO refresh_token for confidential clients: after 7 days a person signs in again
  (inferred). invalid_grant (400) when it ran out. Public clients: 2 days, one use, 1 to 720 hours can be set on the integration record.
- Revoke: POST .../oauth2/v1/revoke, body token = refresh token.
- Client credentials (D section_162755359851, section_162790605110, subsect_162755332391): JWT with alg PS256/384/512 or ES256/384/512, kid = certificate id,
  iss = client id, scope, aud = token URL, iat, exp under 60 minutes later. Token 60 minutes, no refresh token. RSA 3072 or 4096, EC 256/384/521,
  certificate valid at most 2 years, at most 5 per integration, entity and role; a sandbox refresh clears the mapping. LONG-LIVED: the best sign-in here.
- Token-based authentication: no new integrations from 2027.1 (D section_4254801119).
- Errors: {"error": "..."}: invalid_client 401, others 400. REST with a bad token: 401, WWW-Authenticate Bearer error="invalid_token".

## Records

- Base https://<account>.suitetalk.api.netsuite.com/services/rest/record/v1/<record>. Sandbox id in a host name (123456_SB1): NOT STATED on the pages read.
- Create: POST, 204, the id is the last part of the Location header (one page shows 201). Update: PATCH, 204; null empties a field. Delete: 204.
- Sublists: PATCH ?replace=<sublist> replaces all lines. References {"id": "1"}; enums {"id": "..."}. Dates 2017-07-21; date-times in UTC with Z; times 17:32:28.
- GET one: ?expandSubResources=true for sublists; ?fields= does not cover sublists.
- List: GET ?q=&limit=&offset= (1000 a page, offset a multiple of limit, 100 000 rows at most). Conditions such as id ANY_OF [1, 2], email IS "x", lastModifiedDate ON_OR_AFTER "..".
- Several with values: GET ?ids=1,2&expandRecords=true (REST API Browser).
- SuiteQL: POST .../services/rest/query/v1/suiteql?limit=&offset= with Prefer: transient (required), body {q, params}. 100 000 rows at most. Tables are listed only inside an account.
- Metadata: GET .../record/v1/metadata-catalog/<record>, Accept: application/schema+json. Custom fields have "x-ns-custom-field": true, title, type, format, nullable.
- Error body: status, title, o:errorDetails[{detail, o:errorCode, o:errorPath, o:errorQueryParam}]. 404 NONEXISTENT_ID, 401 INVALID_LOGIN, 400 INVALID_CONTENT,
  429 CONCURRENCY_LIMIT_EXCEEDED (no Retry-After stated).
- Concurrency for the whole account: Standard 5, Premium 15, Enterprise and Ultimate 20, plus 10 per SuiteCloud Plus license; development accounts always 5.
- Role needs "REST Web Services" (Full) and "Log in using OAuth 2.0 Access Tokens" or access tokens; the administrator role is not recommended (D article_5085602973).
- NOT STATED: a list of deleted records over REST, ETag or If-Match.

## More (read 2026-12-31)

- Host of a sandbox: account 123456_SB1 becomes 123456-sb1 (underscore to hyphen, lower case; D section_1498251763, which also says to copy the
  domain from Setup > Company > Company Information > Company URLs and not build it).
- List answers hold ONLY id and links, no fields; no order stated, no sorting; only body fields in q (D section_1540810951, chapter_1540810947).
- q wants its own date format; the only example is dateCreated ON_OR_AFTER "1/1/2019" (D section_1545222128). Which format an account wants: NOT STATED.
- Batch (D article_0127092747): at most 100 records, always `Prefer: respond-async`, answer 202 with a job in Location, then one result per task
  (/services/rest/async/v1/job/<id>/task/<n>/result). No way to get all results in one answer, so it saves no requests for reads.
- Deleted records: only SuiteQL table deletedRecordInConnect, needs the Data Intelligence feature, and its list of tracked records has no customer,
  contact, opportunity, task, call or event (D section_4031815869). So listDeleted cannot be offered.
- Message: "All fields are read-only", yet the page has a create sample (D article_161038358813). Contradiction, needs an account.
- Phone call: the completed date "cannot be set to custom date in the same message that completes the call" (D article_161038772855).
- Event: the attendee fields are not described on D article_161013672126; the API browser has attendee, response, attendance.
- Opportunity sample: entity, entityStatus, currency, subsidiary, expectedCloseDate, tranDate, probability, projectedTotal, rangeLow, rangeHigh (D article_0718040350).

## Formats and samples (read 2026-12-31)

- Reference: {"links":[{"rel":"self","href":".../record/v1/currency/1"}],"refName":"USD","id":"1"} (D section_1545142037). Enum: {"id":"2","refName":".."}; with
  simpleEnumFormat=true the plain "2" (D section_1545142146). Country in an address is shown as plain "US" (D section_1545141947). Writes take plain text: "priority":"HIGH".
- Oracle's samples mix companyName/companyname, addressBook/addressbook, startTime/starttime. The API browser has camel case: the connector uses that form only.
  UNKNOWN until a real account answers: whether answers ever come in lower case.
- Collection: items[{links,id}], count, offset, hasMore, totalResults, links next/last/self; 1000 by default; offset divisible by limit (D section_156414087576).
- Sublist not expanded: only links. Expanded: items (D section_1545141947). fields= does not give parts of sublists (D section_1545141500).
- Metadata: {"custentity_x":{"title","type","format","nullable","x-ns-custom-field":true}}; x-ns-filterable (D section_1545129726, section_1545222128).
  Not stated: how references, sublists, enum values, read-only fields look.
- q operators: string CONTAIN IS START_WITH ENDWITH; boolean IS; number ANY_OF EQUAL ...; date ON_OR_AFTER ...; select fields NOT STATED; case NOT STATED;
  escaping a quotation mark NOT STATED (D section_1545222128). Needs the permission SuiteAnalytics Workbook (Edit) (D article_5085602973).
- Opportunity sample: "probability": 10.0, "expectedCloseDate": "2023-07-13", "entityStatus": {"id":"17"} (D article_0718040350). Status sample PATCH customerstatus/6 {"probability": 99.0}.
- Closed Lost sets the probability to 0%, Closed Won to 100% (D section_N1066284). Leads "should have a 0% probability" (D section_N1036969).
- An estimate, opportunity or sale made for a lead can change its status by itself; a manual change of Status converts it too (D section_N1086628).
- Task and call answers: "startTime":"09:00","timezone":"America/Los_Angeles". 'GMT' is in the time zone list of N/format; no 'UTC' (D section_4407050795).
- Addresses: PATCH and POST work on subrecords (D section_156337267817) against "do not support the update of subrecords" (D section_1545141395). Contradiction.
  Contact "has no subrecords" (D section_159170320047) against addressBook in the API browser. Contradiction.
- Employee needs Advanced Employee Permissions, Employee Record, Perform Search, SuiteAnalytics Workbook, SuiteScript (D section_161886175135).
- Currency record: only with the Multiple Currencies feature (D section_0818023012).

## Currency, statuses, reasons (REST API Browser 2026.1, read 2026-12-31)

- currency: name; symbol is titled "ISO Code" (three letters); displaySymbol is the sign; isBaseCurrency, isInactive.
- customerStatus: name, probability (number), stage {id: LEAD|PROSPECT|CUSTOMER}, isInactive.
- winLossReason: name, isInactive. GET /winLossReason and /winLossReason/{id} exist; the same for /currency.
- Address country is an object {id, refName} here, but plain "US" in Oracle's guide samples: a contradiction. UNKNOWN until a real account answers.
- GET /customer has expandRecords=true with ids=... "to enable batch operations for GET requests"; Prefer: respond-async is offered on it. Not known: whether it works without async.
