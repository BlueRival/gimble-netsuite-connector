// The answer of the token address, from:
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_158081952044.html
import { z } from 'zod';

export const Token = z.looseObject({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  /** Seconds. The page shows a number in quotation marks. */
  expires_in: z.coerce.number().positive(),
});
export type Token = z.infer<typeof Token>;
