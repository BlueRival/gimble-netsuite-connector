// The facts about NetSuite that do not depend on the options, and the questions of its sign-in.
// D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_162755359851.html (the certificate, its id, and the client id of the integration)
// The limit is that of a whole account on the Standard service tier: 5 requests at once.
import type { InputField, LimitRule } from '@gimble/core/connector';

export const displayName = 'NetSuite';

export const accountId: InputField = {
  key: 'accountId',
  label: 'Account ID',
  help: 'The account ID from Setup, Company, Company Information, such as 123456 or 123456_SB1.',
  type: 'text',
  required: true,
};

export const clientId: InputField = {
  key: 'clientId',
  label: 'Client ID',
  help: 'The client ID that NetSuite shows once, when the integration record is saved.',
  type: 'text',
  required: true,
};

export const certificateId: InputField = {
  key: 'certificateId',
  label: 'Certificate ID',
  help: 'The certificate ID from Setup, Integration, OAuth 2.0 Client Credentials (M2M) Setup.',
  type: 'text',
  required: true,
};

export const privateKey: InputField = {
  key: 'privateKey',
  label: 'Private key',
  help: 'The private key of the certificate, RSA or EC, in PEM form, without a passphrase.',
  type: 'secret',
  required: true,
};

export const limits: readonly LimitRule[] = [{ kind: 'concurrency', scope: 'tenant', limit: 5 }];
