// The signed token of the client credentials flow, written from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_162755359851.html
// (PS256 for RSA; ES256, ES384 or ES512 for EC; kid is the certificate id; the claims iss, scope, aud, iat and exp)
import { constants, createPrivateKey, type KeyObject, sign } from 'node:crypto';

/** How long the signed token can be used. The vendor allows up to an hour. */
const lifeSeconds = 300;

const pem = /-----BEGIN ((?:RSA |EC )?PRIVATE KEY)-----([A-Za-z0-9+/=\s]+)-----END \1-----/;
const curves = new Map([
  ['prime256v1', { alg: 'ES256', hash: 'sha256' }],
  ['secp384r1', { alg: 'ES384', hash: 'sha384' }],
  ['secp521r1', { alg: 'ES512', hash: 'sha512' }],
]);

/** A private key with the algorithm it signs with. */
export interface Signer {
  readonly alg: string;
  readonly signed: (text: Buffer) => Buffer;
}

function signerOf(key: KeyObject): Signer | undefined {
  if (key.asymmetricKeyType === 'rsa') {
    const pss = { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 };
    return { alg: 'PS256', signed: (text) => sign('sha256', text, pss) };
  }
  const curve = curves.get(key.asymmetricKeyDetails?.namedCurve ?? '');
  if (curve === undefined) return undefined;
  return { alg: curve.alg, signed: (text) => sign(curve.hash, text, { key, dsaEncoding: 'ieee-p1363' }) };
}

/**
 * Reads an RSA or EC private key in PEM form. A form field of one line loses the line breaks of a key, so they are
 * made again. Undefined when it is not such a key.
 */
export function signerFrom(text: string): Signer | undefined {
  const [, label, body] = pem.exec(text) ?? [];
  if (label === undefined || body === undefined) return undefined;
  const lines = body.replaceAll(/\s/g, '').replaceAll(/.{64}/g, '$&\n');
  try {
    return signerOf(createPrivateKey([`-----BEGIN ${label}-----`, lines, `-----END ${label}-----`].join('\n')));
  } catch {
    return undefined;
  }
}

export interface Claims {
  readonly clientId: string;
  readonly certificateId: string;
  readonly scope: string;
  /** The token address the signed token is for. */
  readonly audience: string;
  /** The time in milliseconds. */
  readonly now: number;
}

const part = (value: Readonly<Record<string, string | number>>) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

export function signedToken({ alg, signed }: Signer, claims: Claims): string {
  const iat = Math.floor(claims.now / 1000);
  const head = part({ typ: 'JWT', alg, kid: claims.certificateId });
  const body = part({ iss: claims.clientId, scope: claims.scope, aud: claims.audience, iat, exp: iat + lifeSeconds });
  return `${head}.${body}.${signed(Buffer.from(`${head}.${body}`)).toString('base64url')}`;
}
