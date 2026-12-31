// What the objects of this connector have in common. D stands for
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// Not stated in the documentation, and so not offered until an account shows it: in which form an account takes a date
// in a condition (D section_1545222128.html shows only "1/1/2019"), and a version of a record that a write can require.

/** The most links of each kind an activity has. */
export const maxLinks = {
  organization: 1,
  contact: 1,
  deal: 1,
  lead: 0,
  user: 0,
  pipeline: 0,
  task: 0,
  call: 0,
  meeting: 0,
  note: 0,
  email: 0,
} as const;

export const common = { modifiedSince: 'none', optimisticConcurrency: false, deletion: 'permanent' } as const;

export const readWrite = { readable: true, writable: 'always', requiredOnCreate: false, clearable: true } as const;
export const kept = { ...readWrite, clearable: false } as const;
export const required = { ...kept, requiredOnCreate: true } as const;
export const createOnly = { ...kept, writable: 'create_only' } as const;
export const readOnly = { ...kept, writable: 'never' } as const;
export const unreadable = { ...readOnly, readable: false } as const;
