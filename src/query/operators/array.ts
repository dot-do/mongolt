/**
 * Array Query Operators
 *
 * Implements MongoDB array query operators for SQLite using JSON functions.
 * - $all: Match arrays containing all specified elements
 * - $elemMatch: Match arrays containing elements that match a condition
 * - $size: Match arrays with a specific length
 */

import type { TranslatedQuery } from '../QueryTranslator';
import { getFieldExpression } from './comparison';
import type { Filter, Document } from '../../types';

// ============================================================================
// Type Definitions
// ============================================================================

/** Array query operators */
export type ArrayQueryOperator = '$all' | '$elemMatch' | '$size';

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is an array query operator
 */
export function isArrayQueryOperator(key: string): key is ArrayQueryOperator {
  return key === '$all' || key === '$elemMatch' || key === '$size';
}

// ============================================================================
// Operator Implementations
// ============================================================================

/**
 * Translate $all operator
 * Matches arrays containing all specified elements
 *
 * @param field - Field path
 * @param values - Array of values that must all be present
 * @returns Translated SQL query
 *
 * @example
 * // { tags: { $all: ['a', 'b'] } }
 * // Matches documents where tags array contains both 'a' and 'b'
 */
export function translateAll(field: string, values: any[]): TranslatedQuery {
  if (!Array.isArray(values)) {
    return { sql: '0 = 1', params: [] }; // Invalid usage
  }

  if (values.length === 0) {
    return { sql: '1 = 1', params: [] }; // Empty $all matches all arrays
  }

  const fieldExpr = getFieldExpression(field);

  // For each value, check that it exists in the array
  // json_each() creates a virtual table of array elements
  const conditions: string[] = [];
  const params: any[] = [];

  for (const value of values) {
    // Check if the value exists in the array
    // Using a subquery with json_each to check for membership
    if (value === null) {
      conditions.push(`EXISTS (SELECT 1 FROM json_each(${fieldExpr}) WHERE value IS NULL)`);
    } else if (typeof value === 'object') {
      // For objects, compare JSON representations
      conditions.push(`EXISTS (SELECT 1 FROM json_each(${fieldExpr}) WHERE json(value) = json(?))`);
      params.push(JSON.stringify(value));
    } else {
      conditions.push(`EXISTS (SELECT 1 FROM json_each(${fieldExpr}) WHERE value = ?)`);
      params.push(value);
    }
  }

  return {
    sql: `(${conditions.join(' AND ')})`,
    params
  };
}

/**
 * Translate $elemMatch operator
 * Matches arrays containing at least one element matching all conditions
 *
 * @param field - Field path
 * @param condition - Conditions that the element must match
 * @returns Translated SQL query
 *
 * @example
 * // { scores: { $elemMatch: { $gt: 80, $lt: 100 } } }
 * // Matches if any score is between 80 and 100
 */
export function translateElemMatch(
  field: string,
  condition: Filter<Document>
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);
  const conditions: string[] = [];
  const params: any[] = [];

  // Build conditions for each property in the elemMatch filter
  for (const [key, value] of Object.entries(condition)) {
    if (key.startsWith('$')) {
      // Operator on the element itself (e.g., { $gt: 10 })
      const { sql, params: opParams } = translateElementOperator(key, value);
      conditions.push(sql);
      params.push(...opParams);
    } else {
      // Property on array element objects (e.g., { name: 'Alice', age: { $gt: 20 } })
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        // Handle operators on the nested field
        for (const [op, opValue] of Object.entries(value)) {
          if (op.startsWith('$')) {
            const { sql, params: opParams } = translateNestedFieldOperator(key, op, opValue);
            conditions.push(sql);
            params.push(...opParams);
          }
        }
      } else {
        // Direct equality match on nested field
        conditions.push(`json_extract(value, '$.${key}') = ?`);
        params.push(value === null ? null : (typeof value === 'object' ? JSON.stringify(value) : value));
      }
    }
  }

  if (conditions.length === 0) {
    return { sql: '1 = 1', params: [] };
  }

  return {
    sql: `EXISTS (SELECT 1 FROM json_each(${fieldExpr}) WHERE ${conditions.join(' AND ')})`,
    params
  };
}

/**
 * Translate operator on the element value itself
 */
function translateElementOperator(operator: string, value: any): TranslatedQuery {
  switch (operator) {
    case '$eq':
      return { sql: 'value = ?', params: [value] };
    case '$ne':
      return { sql: 'value != ?', params: [value] };
    case '$gt':
      return { sql: 'value > ?', params: [value] };
    case '$gte':
      return { sql: 'value >= ?', params: [value] };
    case '$lt':
      return { sql: 'value < ?', params: [value] };
    case '$lte':
      return { sql: 'value <= ?', params: [value] };
    default:
      return { sql: '1 = 1', params: [] };
  }
}

/**
 * Translate operator on a nested field within array elements
 */
function translateNestedFieldOperator(field: string, operator: string, value: any): TranslatedQuery {
  const fieldExpr = `json_extract(value, '$.${field}')`;

  switch (operator) {
    case '$eq':
      return { sql: `${fieldExpr} = ?`, params: [value] };
    case '$ne':
      return { sql: `${fieldExpr} != ?`, params: [value] };
    case '$gt':
      return { sql: `${fieldExpr} > ?`, params: [value] };
    case '$gte':
      return { sql: `${fieldExpr} >= ?`, params: [value] };
    case '$lt':
      return { sql: `${fieldExpr} < ?`, params: [value] };
    case '$lte':
      return { sql: `${fieldExpr} <= ?`, params: [value] };
    case '$in':
      if (!Array.isArray(value) || value.length === 0) {
        return { sql: '0 = 1', params: [] };
      }
      return {
        sql: `${fieldExpr} IN (${value.map(() => '?').join(', ')})`,
        params: value
      };
    case '$nin':
      if (!Array.isArray(value) || value.length === 0) {
        return { sql: '1 = 1', params: [] };
      }
      return {
        sql: `${fieldExpr} NOT IN (${value.map(() => '?').join(', ')})`,
        params: value
      };
    default:
      return { sql: '1 = 1', params: [] };
  }
}

/**
 * Translate $size operator
 * Matches arrays with a specific length
 *
 * @param field - Field path
 * @param size - Expected array length
 * @returns Translated SQL query
 *
 * @example
 * // { tags: { $size: 3 } }
 * // Matches documents where tags array has exactly 3 elements
 */
export function translateSize(field: string, size: number): TranslatedQuery {
  if (typeof size !== 'number' || size < 0) {
    return { sql: '0 = 1', params: [] }; // Invalid usage
  }

  const fieldExpr = getFieldExpression(field);

  return {
    sql: `json_array_length(${fieldExpr}) = ?`,
    params: [size]
  };
}

/**
 * Translate an array query operator
 *
 * @param field - Field path
 * @param operator - The operator ($all, $elemMatch, $size)
 * @param value - The operator value
 * @returns Translated SQL query
 */
export function translateArrayQueryOperator(
  field: string,
  operator: ArrayQueryOperator,
  value: any
): TranslatedQuery {
  switch (operator) {
    case '$all':
      return translateAll(field, value);
    case '$elemMatch':
      return translateElemMatch(field, value);
    case '$size':
      return translateSize(field, value);
    default:
      throw new Error(`Unknown array query operator: ${operator}`);
  }
}
