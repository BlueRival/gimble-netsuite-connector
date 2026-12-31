// The handlers every record type shares. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1545141395.html and the pages next to it (POST gives 204, and the id of the new record in Location; PATCH
// and DELETE give 204)
// D section_1545222128.html (isInactive IS false)
import type { FieldKey, JsonObject, ListQuery, ObjectType, Page, RemoteId } from '@gimble/core';
import { type CallContext, decodeCursor, encodeCursor, fail, type Outcome } from '@gimble/core/connector';
import { z } from 'zod';
import { classify, messages } from './classify.js';
import { afterMaking } from './making.js';
import { type AnyChanges, entry, type View } from './map/record.js';
import { type Asked, maxIds, readEach, readIds, request } from './requests.js';
import { Id, internalId, Row } from './vendor/record.js';

/** One kind of record: where it is kept, and how it becomes a unified record and back. */
export interface RecordKind<Unified, Changes extends AnyChanges> {
  readonly objectType: ObjectType;
  /** The type of the vendor's record. */
  readonly record: string;
  /** The unified record, or nothing for one that does not say enough. */
  readonly read: (row: Row, view: View) => Unified | undefined;
  readonly sent: (changes: Changes, view: View, clear: readonly string[]) => Outcome<JsonObject>;
  /** Whether to read the lines of a record, such as its addresses. */
  readonly lines?: true;
  /** Whether the record has a check box that archives it. */
  readonly archives?: true;
  /** Adds to the rows what the record does not hold. */
  readonly complete?: (ctx: CallContext, operation: string, rows: readonly Row[]) => Promise<Outcome<readonly Row[]>>;
  /** Whether a completed row is of this object. Two objects can share one type of record. */
  readonly belongs?: (row: Row) => boolean;
}

type AnyKind<Changes extends AnyChanges> = RecordKind<object, Changes>;

export const notFound = () => fail('not_found', messages.missing);

async function viewOf(ctx: CallContext, objectType: ObjectType): Promise<Outcome<View>> {
  const definitions = await ctx.fields.definitions(objectType);
  if (!definitions.ok) return definitions;
  const settings = await ctx.fields.settings();
  if (!settings.ok) return settings;
  return { ok: true, value: { definitions: definitions.value, settings: settings.value } };
}

/** The view with only the custom fields asked for. A field that backs a unified field always stays. */
function narrowed(view: View, wanted: readonly FieldKey[] | undefined): View {
  if (wanted === undefined) return view;
  const definitions = view.definitions.filter(
    ({ key, unifiedField }) => unifiedField !== undefined || wanted.includes(key),
  );
  return { ...view, definitions };
}

/** The records with these ids that are of this object. */
async function rowsOf<Changes extends AnyChanges>(
  kind: AnyKind<Changes>,
  ctx: CallContext,
  { operation, ids }: { readonly operation: string; readonly ids: readonly RemoteId[] },
): Promise<Outcome<readonly Row[]>> {
  const query: Asked['query'] = kind.lines === true ? { expandSubResources: 'true' } : {};
  const got = await readEach(ctx, { operation, record: kind.record, query, ids }, Row);
  if (!got.ok || kind.complete === undefined) return got;
  const rows = await kind.complete(ctx, operation, got.value);
  if (!rows.ok) return rows;
  return { ok: true, value: rows.value.filter((row) => kind.belongs?.(row) ?? true) };
}

/** Each record takes a request of its own, so a page is small unless the caller asks for more. */
const usualPage = 50;
const Position = z.strictObject({ offset: z.number().int().nonnegative(), limit: z.number().int().min(1).max(maxIds) });
type Position = z.infer<typeof Position>;

/** What a list or a search reads. */
export type Wanted = ListQuery & { readonly condition?: string };

const positionOf = ({ cursor, pageSize = usualPage }: Wanted): Outcome<Position> =>
  cursor === undefined ? { ok: true, value: { offset: 0, limit: pageSize } } : decodeCursor(cursor, Position);

function conditionOf(archives: boolean, { condition, includeArchived }: Wanted): string | undefined {
  const parts = [condition, archives && includeArchived !== true ? 'isInactive IS false' : undefined];
  const given = parts.filter((each) => each !== undefined);
  return given.length === 0 ? undefined : given.join(' AND ');
}

/** The unified records of rows. One that does not say enough is left out, and the operator is told. */
const readable = <Unified>(ctx: CallContext, operation: string, given: readonly (Unified | undefined)[]) => {
  const items = given.filter((each) => each !== undefined);
  if (items.length < given.length) {
    ctx.logger.warn('records_left_out', { operation, count: given.length - items.length });
  }
  return items;
};

async function selected<Unified extends object, Changes extends AnyChanges>(
  kind: RecordKind<Unified, Changes>,
  ctx: CallContext,
  wanted: Wanted & { readonly operation: string },
): Promise<Outcome<Page<Unified>>> {
  const position = positionOf(wanted);
  if (!position.ok) return position;
  const view = await viewOf(ctx, kind.objectType);
  if (!view.ok) return view;
  const operation = `${kind.objectType}.${wanted.operation}`;
  const q = conditionOf(kind.archives === true, wanted);
  const page = await readIds(ctx, { operation, record: kind.record }, { ...position.value, q });
  if (!page.ok) return page;
  const { ids, next } = page.value;
  const rows = await rowsOf(kind, ctx, { operation, ids });
  if (!rows.ok) return rows;
  const shown = narrowed(view.value, wanted.fields);
  const read = rows.value.map((row) => kind.read(row, shown));
  const items = readable(ctx, operation, read);
  return {
    ok: true,
    value: {
      items,
      ...entry(
        'nextCursor',
        next === undefined ? undefined : encodeCursor({ offset: next, limit: position.value.limit }),
      ),
    },
  };
}

async function get<Unified extends object, Changes extends AnyChanges>(
  kind: RecordKind<Unified, Changes>,
  ctx: CallContext,
  { id, fields }: { readonly id: RemoteId; readonly fields?: readonly FieldKey[] | undefined },
): Promise<Outcome<Unified>> {
  if (!internalId.test(id)) return notFound();
  const view = await viewOf(ctx, kind.objectType);
  if (!view.ok) return view;
  const rows = await rowsOf(kind, ctx, { operation: `${kind.objectType}.get`, ids: [id] });
  if (!rows.ok) return rows;
  const [row] = rows.value;
  if (row === undefined) return notFound();
  const value = kind.read(row, narrowed(view.value, fields));
  if (value === undefined) return fail('response_invalid', 'The record in the CRM does not hold what it needs.');
  return { ok: true, value };
}

/** The fields that hold a value: a new record has nothing to empty. */
const filled = (body: JsonObject): JsonObject =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== null));

const NewId = z
  .string()
  .transform((location) => location.split('/').at(-1))
  .pipe(Id);

async function insert<Changes extends AnyChanges>(
  { objectType, record, sent }: AnyKind<Changes>,
  ctx: CallContext,
  changes: Changes,
): Promise<Outcome<RemoteId>> {
  const view = await viewOf(ctx, objectType);
  if (!view.ok) return view;
  const body = sent(changes, view.value, []);
  if (!body.ok) return body;
  const target = request(ctx, { operation: `${objectType}.create`, record });
  const done = await ctx.http.text(
    { ...target, method: 'POST', retrySafe: false, body: { kind: 'json', value: filled(body.value) } },
    classify,
  );
  if (!done.ok) return done;
  const id = NewId.safeParse(done.value.headers['location']);
  return id.success ? { ok: true, value: id.data } : fail('response_invalid', 'The CRM did not name the new record.');
}

export interface Edit<Changes> {
  readonly changes: Changes;
  readonly clear: readonly string[];
}

/** Whether the record is there and of this object. Asked only where two objects share one type of record. */
async function owned<Changes extends AnyChanges>(
  kind: AnyKind<Changes>,
  ctx: CallContext,
  { operation, id }: { readonly operation: string; readonly id: RemoteId },
): Promise<Outcome<void>> {
  if (!internalId.test(id)) return notFound();
  if (kind.belongs === undefined) return { ok: true, value: undefined };
  const rows = await rowsOf(kind, ctx, { operation, ids: [id] });
  if (!rows.ok) return rows;
  return rows.value.length === 0 ? notFound() : { ok: true, value: undefined };
}

async function change<Changes extends AnyChanges>(
  kind: AnyKind<Changes>,
  ctx: CallContext,
  { id, changes, clear }: Edit<Changes> & { readonly id: RemoteId },
): Promise<Outcome<void>> {
  const operation = `${kind.objectType}.update`;
  const view = await viewOf(ctx, kind.objectType);
  if (!view.ok) return view;
  const body = kind.sent(changes, view.value, clear);
  if (!body.ok) return body;
  const mine = await owned(kind, ctx, { operation, id });
  if (!mine.ok || Object.keys(body.value).length === 0) return mine;
  const target = request(ctx, { operation, record: kind.record }, id);
  const done = await ctx.http.text(
    { ...target, method: 'PATCH', retrySafe: false, body: { kind: 'json', value: body.value } },
    classify,
  );
  return done.ok ? { ok: true, value: undefined } : done;
}

async function remove<Changes extends AnyChanges>(
  kind: AnyKind<Changes>,
  ctx: CallContext,
  id: RemoteId,
): Promise<Outcome<void>> {
  const operation = `${kind.objectType}.delete`;
  const mine = await owned(kind, ctx, { operation, id });
  if (!mine.ok) return mine;
  const target = request(ctx, { operation, record: kind.record }, id);
  const done = await ctx.http.text({ ...target, method: 'DELETE' }, classify);
  return done.ok ? { ok: true, value: undefined } : done;
}

/** The part of an update that every record type takes. */
interface Given<Changes> {
  readonly changes: Changes;
  readonly options: { readonly clear?: readonly string[] };
}

/** The handlers of one kind of record, with the operations named `<objectType>.<operation>`. */
export function recordHandlers<Unified extends object, Changes extends AnyChanges>(kind: RecordKind<Unified, Changes>) {
  const read = (ctx: CallContext, id: RemoteId, fields?: readonly FieldKey[]) => get(kind, ctx, { id, fields });
  return {
    list: (ctx: CallContext, query: ListQuery) => selected(kind, ctx, { ...query, operation: 'list' }),
    /** The records that meet a condition. */
    search: (ctx: CallContext, query: Wanted) => selected(kind, ctx, { ...query, operation: 'search' }),
    get: (ctx: CallContext, id: RemoteId, { fields }: { readonly fields?: readonly FieldKey[] }) =>
      read(ctx, id, fields),
    create: async (ctx: CallContext, changes: Changes): Promise<Outcome<Unified>> => {
      const made = await insert(kind, ctx, changes);
      return made.ok ? afterMaking(await read(ctx, made.value), kind.objectType, made.value) : made;
    },
    update: async (ctx: CallContext, id: RemoteId, { changes, options }: Given<Changes>): Promise<Outcome<Unified>> => {
      const done = await change(kind, ctx, { id, changes, clear: options.clear ?? [] });
      return done.ok ? read(ctx, id) : done;
    },
    delete: (ctx: CallContext, id: RemoteId) => remove(kind, ctx, id),
  };
}
