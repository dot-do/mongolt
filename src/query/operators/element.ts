/**
 * Element operators for MongoDB query to SQL translation
 *
 * Supports MongoDB element query operators:
 * - $exists: Matches documents that have the specified field
 * - $type: Selects documents where the field is of the specified type
 */

import type { TranslatedQuery } from '../QueryTranslator';
import { getFieldExpression } from './comparison';

// ============================================================================
// Types
// ============================================================================

/** MongoDB element operator types */
export type ElementOperator = '$exists' | '$type';

/** MongoDB BSON type names mapped to SQLite json_type values */
const BSON_TYPE_TO_SQL: Record<string, string[]> = {
  // String types
  string: ['text'],
  // Number types (MongoDB has multiple, SQLite has integer/real)
  double: ['real'],
  int: ['integer'],
  long: ['integer'],
  decimal: ['real'],
  number: ['integer', 'real'],
  // Boolean
  bool: ['true', 'false'], // SQLite json_type returns 'true'/'false' for booleans
  // Object types
  object: ['object'],
  // Array
  array: ['array'],
  // Null
  null: ['null'],
  // ObjectId stored as string
  objectId: ['text'],
  // Date stored as string (ISO format)
  date: ['text'],
};

/** Numeric type codes from MongoDB */
const BSON_TYPE_CODES: Record<number, string> = {
  1: 'double',
  2: 'string',
  3: 'object',
  4: 'array',
  7: 'objectId',
  8: 'bool',
  9: 'date',
  10: 'null',
  16: 'int',
  18: 'long',
  19: 'decimal',
};

/** All element operators set for O(1) lookup */
const ELEMENT_OPERATORS = new Set<string>(['$exists', '$type']);

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is an element operator
 * @param key - The key to check
 * @returns True if the key is a valid element operator
 */
export function isElementOperator(key: string): key is ElementOperator {
  return ELEMENT_OPERATORS.has(key);
}

// ============================================================================
// $exists Operator
// ============================================================================

/**
 * Translate $exists operator to SQL
 *
 * In SQLite with JSON, a field "exists" if json_extract returns non-null
 * or if the field is explicitly set to null (which is different from missing).
 *
 * For true $exists semantics, we check if the key exists in the JSON object.
 *
 * @param field - MongoDB field path
 * @param exists - Boolean indicating whether field should exist
 * @returns Translated SQL query
 *
 * @example
 * translateExists('name', true)
 * // { sql: "json_extract(data, '$.name') IS NOT NULL", params: [] }
 *
 * translateExists('deleted', false)
 * // { sql: "json_extract(data, '$.deleted') IS NULL", params: [] }
 */
export function translateExists(
  field: string,
  exists: boolean
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  // For _id field, it's a direct column
  if (field === '_id') {
    return {
      sql: exists ? `${fieldExpr} IS NOT NULL` : `${fieldExpr} IS NULL`,
      params: [],
    };
  }

  // For JSON fields, we need to check if the key exists in the object
  // json_type returns NULL if the path doesn't exist, otherwise returns the type
  // This properly distinguishes between missing fields and fields set to null
  if (exists) {
    return {
      sql: `json_type(data, '$.${field}') IS NOT NULL`,
      params: [],
    };
  } else {
    return {
      sql: `json_type(data, '$.${field}') IS NULL`,
      params: [],
    };
  }
}

// ============================================================================
// $type Operator
// ============================================================================

/**
 * Translate $type operator to SQL
 *
 * Checks if the field value is of the specified BSON type.
 * Maps MongoDB types to SQLite json_type() values.
 *
 * @param field - MongoDB field path
 * @param type - BSON type name or number code
 * @returns Translated SQL query
 *
 * @example
 * translateType('name', 'string')
 * // { sql: "json_type(data, '$.name') = 'text'", params: [] }
 *
 * translateType('age', 'number')
 * // { sql: "(json_type(data, '$.age') = 'integer' OR json_type(data, '$.age') = 'real')", params: [] }
 */
export function translateType(
  field: string,
  type: string | number
): TranslatedQuery {
  // Convert numeric type code to string name
  let typeName: string;
  if (typeof type === 'number') {
    typeName = BSON_TYPE_CODES[type] || 'unknown';
  } else {
    typeName = type;
  }

  // Get SQL type(s) for this BSON type
  const sqlTypes = BSON_TYPE_TO_SQL[typeName];
  if (!sqlTypes || sqlTypes.length === 0) {
    // Unknown type - match nothing
    return { sql: '1 = 0', params: [] };
  }

  // Handle _id field specially
  if (field === '_id') {
    // _id is always stored as text
    if (typeName === 'string' || typeName === 'objectId') {
      return { sql: '_id IS NOT NULL', params: [] };
    }
    return { sql: '1 = 0', params: [] };
  }

  // Build SQL expression using json_type
  const jsonTypePath = `json_type(data, '$.${field}')`;

  if (sqlTypes.length === 1) {
    return {
      sql: `${jsonTypePath} = '${sqlTypes[0]}'`,
      params: [],
    };
  }

  // Multiple possible types (e.g., 'number' can be integer or real)
  const conditions = sqlTypes.map(t => `${jsonTypePath} = '${t}'`);
  return {
    sql: `(${conditions.join(' OR ')})`,
    params: [],
  };
}

// ============================================================================
// Main Translation Function
// ============================================================================

/**
 * Translate an element operator to SQL
 *
 * @param field - MongoDB field path
 * @param operator - The element operator ($exists or $type)
 * @param value - The operator value
 * @returns Translated SQL query
 */
export function translateElementOperator(
  field: string,
  operator: ElementOperator,
  value: unknown
): TranslatedQuery {
  switch (operator) {
    case '$exists':
      return translateExists(field, Boolean(value));
    case '$type':
      return translateType(field, value as string | number);
    default:
      throw new Error(`Unknown element operator: ${operator}`);
  }
}
