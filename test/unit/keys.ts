import { generateKeyPairSync } from 'node:crypto';

/** Keys made for this run, so that no private key is in the repository. */
export const rsa = generateKeyPairSync('rsa', { modulusLength: 3072 });
export const privatePem = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' });
