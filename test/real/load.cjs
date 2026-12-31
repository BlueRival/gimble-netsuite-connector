const { createCore } = require('@gimble/core');
const { NetSuite } = require('@gimble/netsuite');

if (new NetSuite({ clientId: 'client-1', clientSecret: 'secret-1' }).name !== 'netsuite')
  throw new Error('The connector has no name.');
if (typeof createCore !== 'function') throw new Error('The core has no createCore function.');
console.log('Loaded with require.');
