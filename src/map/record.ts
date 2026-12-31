// What the mappings of every record share. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1545142037.html (a write names a record by its id: {"id": "17"})
// D section_157305090645.html (dates, times, numbers and booleans; null empties a field)
import type {
  CustomFieldChange,
  CustomFields,
  CustomFieldWrite,
  FieldDefinition,
  JsonObject,
  JsonValue,
  ObjectType,
} from '@gimble/core';
import { CustomFieldValue } from '@gimble/core';
import { fail, type Outcome, type TenantSettings } from '@gimble/core/connector';
import { internalId, Ref, type Row } from '../vendor/record.js';
import { instantOf } from './time.js';

/** What the mapping needs to know about the account. */
export interface View {
  readonly definitions: readonly FieldDefinition[];
  readonly settings: TenantSettings;
}

/** The fields of one record type that back unified fields, by name. */
export type UnifiedFields = Readonly<Record<string, string>>;

/** One part of the body of a write, or the reason it cannot be sent. */
export type Part = Outcome<JsonObject>;

export const entry = <T>(key: string, value: T | undefined) => (value === undefined ? {} : { [key]: value });

export const invalid = (path: string, message: string) =>
  fail('validation_failed', message, { issues: [{ path, message }] });

export const valueAt = (row: Row, key: string): JsonValue | undefined =>
  Object.entries(row).find(([name]) => name === key)?.[1];

/** The text of a field, or nothing for an empty one. */
export function text(row: Row, key: string): string | undefined {
  const value = valueAt(row, key);
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

export function numberAt(row: Row, key: string): number | undefined {
  const value = valueAt(row, key);
  return typeof value === 'number' ? value : undefined;
}

/** A reference to a record, or a choice. */
export const refAt = (row: Row, key: string): Ref | undefined => Ref.safeParse(valueAt(row, key)).data;

export const idAt = (row: Row, key: string) => refAt(row, key)?.id;

const objectTypes = new Map<string, ObjectType>([
  ['customer', 'organization'],
  ['contact', 'contact'],
  ['opportunity', 'deal'],
  ['employee', 'user'],
]);

/** The unified object a reference points to. Its link names the type of the record. */
export function objectTypeOf(ref: Ref | undefined): ObjectType | undefined {
  const href = ref?.links?.find(({ rel }) => rel === 'self')?.href ?? '';
  return objectTypes.get(/\/record\/v1\/([^/?]+)\//.exec(href)?.[1] ?? '');
}

/** The id in a field that can point to several types of record, when it points to this one. */
export function idOf(row: Row, key: string, objectType: ObjectType): string | undefined {
  const ref = refAt(row, key);
  return objectTypeOf(ref) === objectType ? ref?.id : undefined;
}

/** How the value of each type of field is read. Every other type holds its value as it comes. */
const readers = new Map<string, (value: JsonValue) => JsonValue | undefined>([
  ['number', (value) => (typeof value === 'number' ? String(value) : undefined)],
  ['datetime', (value) => (typeof value === 'string' ? instantOf(value) : undefined)],
  ['enum', (value) => Ref.safeParse(value).data?.id],
  ['reference', (value) => ({ id: Ref.safeParse(value).data?.id ?? null })],
]);

/** The value in the shape of a custom field value, which the parse below checks. */
function candidate({ type }: FieldDefinition, value: JsonValue) {
  const read = readers.get(type);
  return { type, value: read === undefined ? value : read(value) };
}

/** The values of the fields that back no unified field. */
export function readCustom(row: Row, { definitions }: View): CustomFields {
  const values = definitions.flatMap((definition) => {
    const value = valueAt(row, definition.key);
    if (definition.unifiedField !== undefined || value === undefined || value === null || value === '') return [];
    const parsed = CustomFieldValue.safeParse(candidate(definition, value));
    return parsed.success ? [[definition.key, parsed.data] as const] : [];
  });
  return Object.fromEntries(values);
}

/** What every record holds. */
export const baseOf = (row: Row, view: View) => ({
  id: row.id,
  ...entry('createdAt', instantOf(text(row, 'dateCreated') ?? text(row, 'createdDate'))),
  ...entry('updatedAt', instantOf(text(row, 'lastModifiedDate'))),
  customFields: readCustom(row, view),
});

export const statusAt = (row: Row) => (valueAt(row, 'isInactive') === true ? 'archived' : 'active');

/** The parts of a write joined, or the first that failed. */
export function joinParts(parts: readonly Part[]): Part {
  let body: JsonObject = {};
  for (const part of parts) {
    if (!part.ok) return part;
    body = { ...body, ...part.value };
  }
  return { ok: true, value: body };
}

/** Points a field to a record. */
export function refSent(path: string, key: string, id: string | undefined): Part {
  if (id === undefined) return { ok: true, value: {} };
  if (!internalId.test(id)) return invalid(path, 'This is not the id of a record of this CRM.');
  return { ok: true, value: { [key]: { id } } };
}

const plainTypes: ReadonlySet<string> = new Set(['text', 'boolean', 'date', 'datetime']);

function valueSent(path: string, key: string, change: CustomFieldChange): Part {
  if (change.type === 'clear') return { ok: true, value: { [key]: null } };
  if (change.type === 'number') return { ok: true, value: { [key]: Number(change.value) } };
  if (change.type === 'enum') return refSent(path, key, change.value);
  if (change.type === 'reference') return refSent(path, key, change.value.id);
  if (!plainTypes.has(change.type)) return invalid(path, 'This CRM has no fields of this type.');
  return { ok: true, value: { [key]: change.value } };
}

export interface AnyChanges {
  readonly customFields?: CustomFieldWrite;
}

export const customSent = ({ customFields }: AnyChanges, { definitions }: View): Part =>
  joinParts(
    Object.entries(customFields ?? {}).map(([key, change]) => {
      const path = `customFields.${key}`;
      if (definitions.some((definition) => definition.key === key)) return valueSent(path, key, change);
      return invalid(path, 'This CRM account has no field with this key. Read the field definitions for the keys.');
    }),
  );

/** The fields behind the unified fields named in `clear`, each emptied. */
export const clearedSent = (unified: UnifiedFields, clear: readonly string[]): Part => ({
  ok: true,
  value: Object.fromEntries(
    Object.entries(unified).flatMap(([key, field]) => (clear.includes(field) ? [[key, null]] : [])),
  ),
});
