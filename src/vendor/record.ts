// The shapes of record answers. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_156414087576.html (a list holds ids and links only; hasMore, offset)
// D section_1545142037.html (a reference: id, refName and a link to the record)
// D section_1545142146.html (a choice: id and refName)
// D section_1545141947.html (the lines of a sublist are in items, when expandSubResources is asked for)
import { RemoteId } from '@gimble/core';
import { z } from 'zod';

/** A record id. */
export const internalId = /^-?\d+$/;
export const Id = z.string().regex(internalId).pipe(RemoteId);

/** One record: its id, and every field by name. */
export const Row = z.object({ id: Id }).catchall(z.json());
export type Row = z.infer<typeof Row>;

/** One page of the ids of a kind of record. */
export const IdPage = z.looseObject({
  items: z.array(z.looseObject({ id: Id })),
  hasMore: z.boolean(),
  /** Where the page starts. */
  offset: z.number().int().nonnegative(),
});

export const Ref = z.looseObject({
  id: z.string().min(1),
  refName: z.string().optional(),
  links: z.array(z.looseObject({ rel: z.string(), href: z.string() })).optional(),
});
export type Ref = z.infer<typeof Ref>;

export const linesOf = <T>(line: z.ZodType<T>) => z.looseObject({ items: z.array(line) });

/** A status of leads, prospects and customers, which is also the stage of an opportunity. */
export const Status = z.looseObject({
  id: Id,
  name: z.string().min(1),
  stage: z.looseObject({ id: z.enum(['LEAD', 'PROSPECT', 'CUSTOMER']) }),
  probability: z.number().min(0).max(100).optional(),
  isInactive: z.boolean().optional(),
});
export type Status = z.infer<typeof Status>;
