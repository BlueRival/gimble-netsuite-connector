# @gimble/netsuite

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble-netsuite-connector/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble-netsuite-connector/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble-netsuite-connector/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble-netsuite-connector)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble-netsuite-connector&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble-netsuite-connector)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/gimble-netsuite-connector/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble-netsuite-connector)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/netsuite)](https://badge.socket.dev/npm/package/@gimble/netsuite)

**The NetSuite connector of [gimble](https://github.com/BlueRival/gimble), which puts one interface in front of many CRM systems.**

[Documentation](https://bluerival.com/oss/gimble/crms#netsuite) &middot; [Change log](https://github.com/BlueRival/gimble-netsuite-connector/blob/main/CHANGELOG.md)

<br clear="right">

## Status

This connector is written from Oracle's documentation. It has not yet run against a NetSuite account. Every request and
answer in its tests is one that the documentation shows or describes. What the documentation leaves open is under
[Not yet checked](#not-yet-checked-against-a-netsuite-account).

## Setup

There are two ways to link an account:

- **Certificate**: an administrator of the NetSuite account uploads a certificate once. The link works until the certificate
  ends, which is at most two years. Use this one unless you have a reason not to.
- **Browser**: a user of the account signs in and approves. NetSuite ends the link after 7 days, and the user signs in again.

### 1. Install

```sh
npm install @gimble/core @gimble/netsuite @gimble/express @gimble/storage-postgres
```

### 2. Prepare the NetSuite account

From Oracle: [enable REST web services](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_5085602973.html),
[enable OAuth 2.0](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_157771482304.html), [set up a role](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_157771510070.html),
[create an integration record](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_157771733782.html) and
[set up a certificate](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_162686838198.html).

An administrator does this in the account:

1. Open **Setup**, **Company**, **Enable Features**, the subtab **SuiteCloud**, and check **REST Web Services** and
   **OAuth 2.0**. On the subtab **Analytics**, check **SuiteAnalytics Workbook**.
2. Open **Setup**, **Users/Roles**, **Manage Roles**, and make a role with the permissions **REST Web Services**, **Log in using
   OAuth 2.0 Access Tokens** and **SuiteAnalytics Workbook**, and with the permissions for the records your application uses.
   Give the role to a user. A role with the permission **OAuth 2.0 Authorized Applications Management** cannot be used.
3. Open **Setup**, **Integration**, **Manage Integrations**, **New**, and enter a name. On the subtab **Authentication**, check
   the scope **REST Web Services**, and:
   - for a certificate, **Client Credentials (Machine to Machine) Grant**;
   - for the browser, **Authorization Code Grant**, with the `publicUrl` of your transport and then `/netsuite/return` as
     the **Redirect URI**, such as `https://app.example.com/api/crm/netsuite/return`.
4. Save, and copy the client id and the client secret.
5. For a certificate, open **Setup**, **Integration**, **Manage Authentication**, **OAuth 2.0 Client Credentials (M2M) Setup**,
   and select **Create New**. Choose the user, the role and the integration, and upload the public part of the certificate.
   Copy the certificate id. The key is RSA with 3072 or 4096 bits, or EC with 256, 384 or 521 bits.

### 3. Options

`new NetSuite(options)` takes these.

| Option           | Required | What it is                                                                                           |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `clientId`       | no       | The client id of your integration. With `clientSecret`, it turns on the sign-in through the browser. |
| `clientSecret`   | no       | The client secret of your integration. Give both or neither.                                         |
| `defaultVersion` | no       | The version of NetSuite's API for new connections. There is one so far, which is the default.        |
| `limits`         | no       | The request limits, in place of the ones under [Request limits](#request-limits).                    |
| `timeoutMs`      | no       | How long one try of a request may take, in milliseconds. The default is 30,000.                      |

### 4. Add it to the core

```js
import { createCore } from '@gimble/core';
import { ExpressTransport } from '@gimble/express';
import { NetSuite } from '@gimble/netsuite';
import { PostgresStorage } from '@gimble/storage-postgres';

const core = createCore({
  encryptionKey: process.env.GIMBLE_KEY,
  storage: new PostgresStorage({ url: process.env.DATABASE_URL }),
  transport: new ExpressTransport({
    app,
    publicUrl: 'https://app.example.com/api/crm',
    userId: (request) => request.session.userId,
  }),
  connectors: [new NetSuite()],
});
await core.start();
const netsuite = core.connector('netsuite');
```

### 5. Link an account

With a certificate, there is no page to visit. Keep `id` with your customer:

```js
import { readFile } from 'node:fs/promises';

const made = await netsuite.auth.certificate.create({
  accountId: '123456',
  clientId: '...',
  certificateId: '...',
  privateKey: await readFile('netsuite.key', 'utf8'),
});
if (made.ok) console.log(made.id);
```

Through the browser, send the person to `url`, and keep `id`. They pick the account and the role on NetSuite's page:

```js
const { id, url } = await netsuite.auth.oauth.create({
  userId: request.session.userId,
  successUrl: 'https://app.example.com/crm/linked',
  failureUrl: 'https://app.example.com/crm/not-linked',
});
```

Then read and write:

```js
const crm = await netsuite.connect(id);
const page = await crm.contacts.list({ pageSize: 50 });
```

What each of these does is in the [README of `@gimble/core`](https://github.com/BlueRival/gimble#readme).

## Request limits

NetSuite limits how many requests an account handles at the same time, for all its integrations together. The connector sends
at most 5 at once, the limit of the smallest service tier. For a larger one, raise it with the option `limits`:

```js
new NetSuite({ limits: [{ kind: 'concurrency', scope: 'tenant', limit: 15 }] });
```

A list in NetSuite gives ids only. The connector then reads each record, so a page of 50 records takes 51 requests, and
more where a record names a status. A page holds 50 records unless `pageSize` says otherwise.

## Objects

- Users (employees): list, get and search by exact email address, read only.
- Organizations (customers in the stage prospect or customer): list, get, create, update, delete, and search by exact name or
  by domain. The `type` of every organization is `company`. A new one gets the first status of the stage customer, unless
  `customFields.entityStatus` names another. The domain is that of the website, and a domain that is written becomes the
  website: NetSuite has one field for both.
- Leads (customers in the stage lead): the same operations, with search by exact email address. A new lead gets the first
  status of its stage, unless `leadStatus` names another. Converting a lead is not supported yet.
- NetSuite keeps leads and organizations in one kind of record. A page of either leaves out the records of the other, so it
  can hold fewer records than `pageSize`, or none, and still have a next page.
- Addresses of organizations and leads are written when the record is created, and read. The addresses of a contact are not
  available.
- Contacts: list, get, create, update, delete, and search by exact email address.
- An organization, lead or contact holds two email addresses, and one phone number of each kind.
- Deals (opportunities): list, get, create, update, delete, and search by exact name. A deal belongs to one organization. Its
  contacts are not available.
- Pipelines: one, read only. Its stages are the statuses of prospects and customers. A status of the stage customer is won, one of
  the stage prospect with a probability of 0 is lost, and every other is open.
- Tasks, calls and meetings (events): list, get, create, update and delete. Each is linked to at most one organization, one
  contact and one deal.
  - A task is due on a day, and a call takes place on a day. Neither has a time of day.
  - A meeting starts and ends on the same day in UTC, and an all-day meeting lasts one day. Its attendees can be read.
- Custom fields that hold text, a number, a date, a time or a check box are in `customFields`. Lists and links to other records
  are listed as `unsupported`. The subsidiary of an organization, lead or contact is there too, since an account with
  several needs one on a new record.
- Lists cannot be limited to the records that changed since a time, and deleted records are not listed.
- Notes and emails are not available.
- Settings: the base currency, in an account with the feature Multiple Currencies.

## Not yet checked against a NetSuite account

No call to NetSuite has confirmed any part of this connector. These points are not stated in the documentation, or its pages
contradict each other:

- The form of a date in the condition of a list, so lists cannot be limited to changed records.
- How a condition names a status, so the connector reads leads and organizations together and sorts them out itself.
- Whether a text in a condition minds upper and lower case, and how a quotation mark is written in it. A search for a text
  with a quotation mark is refused.
- How the addresses of an existing record are changed, and whether a contact has addresses.
- The form of the country of an address in an answer. The connector reads an object with an id and a name.
- How the attendees of a meeting are written.
- How the description of the fields shows lists, links to records and fields that cannot be changed.
- Which fields each account requires on a new record.

Home page: https://bluerival.com/oss/gimble/crms#netsuite

## License

Apache License 2.0. If you need a different license, write to oss@bluerival.com and we will discuss the details.

See [LICENSE](https://github.com/BlueRival/gimble-netsuite-connector/blob/main/LICENSE) and [NOTICE](https://github.com/BlueRival/gimble-netsuite-connector/blob/main/NOTICE).
