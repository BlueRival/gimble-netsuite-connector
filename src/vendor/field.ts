// The shapes of the metadata and of the lists that give a field its options. D stands for
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1545129726.html (properties by name: title, type, format, x-ns-custom-field)
// D section_0818023012.html (symbol is the ISO code of a currency)
import { z } from 'zod';
import { Id } from './record.js';

export const Property = z.looseObject({
  title: z.string().optional(),
  type: z.string().optional(),
  format: z.string().optional(),
  'x-ns-custom-field': z.boolean().optional(),
});
export type Property = z.infer<typeof Property>;

export const Metadata = z.looseObject({ properties: z.record(z.string(), Property) });

export const Currency = z.looseObject({
  id: Id,
  symbol: z.string().min(1),
  isBaseCurrency: z.boolean().optional(),
  isInactive: z.boolean().optional(),
});

export const Reason = z.looseObject({
  id: Id,
  name: z.string().min(1),
  isInactive: z.boolean().optional(),
});
