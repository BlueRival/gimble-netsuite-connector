// How the metadata of a record becomes field definitions. D stands for
// https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_1545129726.html and section_1545222128.html (type string with the format date or date-time, integer,
// number, boolean). How the metadata shows a reference, a choice or a field that cannot be written is not stated, so
// a custom field of another type is `unsupported`.
import { FieldDefinition, type FieldType, type ObjectType } from '@gimble/core';
import type { Property } from '../vendor/field.js';
import { entry } from './record.js';

const types = new Map<string, FieldType>([
  ['string', 'text'],
  ['string date', 'date'],
  ['string date-time', 'datetime'],
  ['integer', 'number'],
  ['number', 'number'],
  ['boolean', 'boolean'],
]);

function typeOf({ type = '', format }: Property): FieldType {
  const exact = types.get(`${type} ${format ?? ''}`.trim());
  return exact ?? (type === 'string' ? 'unsupported' : (types.get(type) ?? 'unsupported'));
}

/** The definition of a field that the account added. */
export function customDefinition(objectType: ObjectType, key: string, property: Property): FieldDefinition {
  const type = typeOf(property);
  return FieldDefinition.parse({
    objectType,
    key,
    label: property.title ?? key,
    type,
    custom: true,
    required: false,
    readOnly: type === 'unsupported',
  });
}

export interface Option {
  readonly key: string;
  readonly label: string;
  readonly active: boolean;
}

/** The definition of a field of the vendor's own with options. */
export const choiceDefinition = (
  objectType: ObjectType,
  key: string,
  { label, options, unifiedField, readOnly = false }: Choice,
): FieldDefinition =>
  FieldDefinition.parse({
    objectType,
    key,
    label,
    type: 'enum',
    custom: false,
    required: false,
    readOnly,
    options: options.map((option, order) => ({ ...option, order })),
    ...entry('unifiedField', unifiedField),
  });
interface Choice {
  readonly label: string;
  readonly options: readonly Option[];
  readonly unifiedField?: string;
  readonly readOnly?: boolean;
}

/** The subsidiary of a customer or a contact, which an account with several needs on a new record. */
export const subsidiaryDefinition = (objectType: ObjectType): FieldDefinition =>
  FieldDefinition.parse({
    objectType,
    key: 'subsidiary',
    label: 'Subsidiary',
    type: 'reference',
    custom: false,
    required: false,
    readOnly: false,
  });
