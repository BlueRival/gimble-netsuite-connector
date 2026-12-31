# Decisions about NetSuite

What this connector does where NetSuite leaves a choice, and what is not settled yet. "The contract" and "the spec" mean the
documents in https://github.com/BlueRival/gimble/tree/main/.agents. The facts behind each choice, with their pages, are in
`vendor.md`. No account has confirmed any of them.

- What the documentation does not state is not guessed, and the connector does not accept several forms of an answer to be safe.
  It uses the form of the REST API Browser (camel case names). A feature that rests on something not stated is not offered.
- API: REST web services, the record service `v1`, at `https://<account>.suitetalk.api.netsuite.com`. SuiteQL is not used: its
  tables are listed only inside an account.
- Sign-in: `certificate` (the client credentials grant with a signed token) and `oauth` (with `pkce`). The certificate is the
  one to recommend: it needs no person after the setup. The browser link ends after 7 days, since a refresh gives no new
  refresh token. `oauth` is offered only with a client id and secret. Token-based authentication is not offered: Oracle stops
  new integrations of that kind in 2027.
- `tenant.tenantId` is the account id. A sandbox, such as `123456_SB1`, is a tenant of its own.
- Limits: 5 requests at once for the account, the lowest service tier.
- Lists: `GET /<record>` gives ids only, so each record is read by itself. Batch reads are asynchronous and give one result per
  request, so they save nothing. A page holds 50 records unless the caller says otherwise. The next page starts where the
  answer says this one started, plus the limit, so a server that repeats a page ends the walk. The order of a list is not
  stated.
- `modifiedSince: none`: the form of a date in a condition is not stated, and a wrong one would lose changes without a sign.
  `listDeleted` is absent: the deleted records are in no REST list.
- lead and organization: both are `customer`. The `stage` of the status (`entityStatus`) tells them apart: `LEAD` is a lead,
  `PROSPECT` and `CUSTOMER` are an organization. They are sorted out after reading, since no page states how a condition names a
  status. Each page reads the statuses its records name. A record of the other object is `not_found`, also for a change or a
  delete, which costs two requests first.
- A customer that is a person (`isPerson`) and no lead is an organization for now, under the name of the person.
- organization: a new one gets the first active status of the stage `CUSTOMER`, unless `customFields.entityStatus` names one.
- lead: a new one is a person, since the unified lead needs a last name. `convert` is absent: what NetSuite makes of the
  contact and the opportunity needs an account to settle.
- Addresses: `create_only`. Pages contradict each other on changing the address book of a record. `mailing` is refused, since
  NetSuite has none. An address that is the default for billing and for shipping is read as two.
- contact: no owner and no birthday in the record. Addresses are not offered: pages contradict each other.
- deal: `opportunity`. `amount` is `projectedTotal`. `closeDate` is `closeDate` once closed, else `expectedCloseDate`. The
  `status` of an opportunity is not used: the meaning of its values A to D is not stated. `source` and `contactIds` are not
  offered.
- pipeline: one, with the id `opportunity`. The stages are the statuses that are not of the stage `LEAD`. The outcome is `won` for
  the stage `CUSTOMER`, `lost` for `PROSPECT` with the probability 0 (Oracle's Closed Lost has 0), else `open`. The outcome of a
  deal comes from the status it names, read with it, never from its own probability, which a person can change.
- task: `due` is a date. The date of completion has no time, so `completedAt` is not offered.
- call: `at` is midnight UTC of the date. A time of day needs `timedEvent` with a reserved place in a calendar. A new call is
  completed, since a logged call has taken place.
- meeting: times are written in the time zone GMT, and read in the zone the event names. An event has one date, so a meeting
  that passes midnight UTC is refused. Attendees are read only: the body that writes them is not stated.
- Activity links: `company`, `contact` and `transaction`, one each. The link in a reference names the type of the record, so a
  transaction that is no opportunity, or a company that is no customer, is left out. A company that is a lead is read as an
  organization, since the link does not tell.
- Notes: not in the REST record service. Emails: `message` is said to be read only on the page that also shows how to make one.
- Custom fields: those marked `x-ns-custom-field` with a plain type. All others are `unsupported`, since how the metadata shows
  them is not stated. `subsidiary` is added where the account has it.
- Currency: the list of currencies needs the feature Multiple Currencies. Without it there is no `defaultCurrency`, and an
  amount carries none.
