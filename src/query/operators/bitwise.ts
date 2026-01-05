/**
 * Bitwise operators for MongoDB query to SQL translation
 *
 * Supports MongoDB bitwise query operators:
 * - $bitsAllSet: Matches documents where all specified bit positions are set (1)
 * - $bitsAllClear: Matches documents where all specified bit positions are clear (0)
 * - $bitsAnySet: Matches documents where any of the specified bit positions are set (1)
 * - $bitsAnyClear: Matches documents where any of the specified bit positions are clear (0)
 *
 * Bit positions can be specified as:
 * - Array of positions: [1, 5] means bits at positions 1 and 5
 * - Bitmask number: 34 means bits at positions 1 and 5 (2^1 + 2^5 = 34)
 */

import type { TranslatedQuery } from '../QueryTranslator';
import { getFieldExpression } from './comparison';

// ============================================================================
// Types
// ============================================================================

/** MongoDB bitwise operator types */
export type BitwiseOperator =
  | '$bitsAllSet'
  | '$bitsAllClear'
  | '$bitsAnySet'
  | '$bitsAnyClear';

/** All bitwise operators set for O(1) lookup */
const BITWISE_OPERATORS = new Set<string>([
  '$bitsAllSet',
  '$bitsAllClear',
  '$bitsAnySet',
  '$bitsAnyClear',
]);

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is a bitwise operator
 * @param key - The key to check
 * @returns True if the key is a valid bitwise operator
 */
export function isBitwiseOperator(key: string): key is BitwiseOperator {
  return BITWISE_OPERATORS.has(key);
}

// ============================================================================
// Bitmask Conversion
// ============================================================================

/**
 * Convert bit positions array to a bitmask
 *
 * @param positions - Array of bit positions (0-indexed)
 * @returns Bitmask with bits set at the specified positions
 *
 * @example
 * positionsToMask([1, 5]) // 34 (2^1 + 2^5 = 2 + 32 = 34)
 * positionsToMask([0, 2]) // 5 (2^0 + 2^2 = 1 + 4 = 5)
 */
function positionsToMask(positions: number[]): number {
  return positions.reduce((mask, pos) => mask | (1 << pos), 0);
}

/**
 * Convert value to bitmask - handles both array of positions and direct bitmask
 *
 * @param value - Array of bit positions or a bitmask number
 * @returns Bitmask value
 */
function toBitmask(value: unknown): number {
  if (typeof value === 'number') {
    // Direct bitmask
    if (!Number.isInteger(value) || value < 0) {
      throw new Error('Bitwise operator bitmask must be a non-negative integer');
    }
    return value;
  }

  if (Array.isArray(value)) {
    // Array of positions
    for (const pos of value) {
      if (typeof pos !== 'number' || !Number.isInteger(pos) || pos < 0) {
        throw new Error('Bitwise operator positions must be non-negative integers');
      }
    }
    return positionsToMask(value);
  }

  throw new Error('Bitwise operator value must be a number or array of positions');
}

// ============================================================================
// Individual Operator Translations
// ============================================================================

/**
 * Translate $bitsAllSet operator to SQL
 *
 * Matches documents where all specified bit positions are set (1).
 * SQL: (field & mask) = mask
 *
 * @param field - MongoDB field path
 * @param mask - Bitmask value
 * @returns Translated SQL query
 *
 * @example
 * translateBitsAllSet('flags', 34)
 * // { sql: "(json_extract(data, '$.flags') & ?) = ?", params: [34, 34] }
 */
export function translateBitsAllSet(
  field: string,
  mask: number
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  return {
    sql: `(${fieldExpr} & ?) = ?`,
    params: [mask, mask],
  };
}

/**
 * Translate $bitsAllClear operator to SQL
 *
 * Matches documents where all specified bit positions are clear (0).
 * SQL: (field & mask) = 0
 *
 * @param field - MongoDB field path
 * @param mask - Bitmask value
 * @returns Translated SQL query
 *
 * @example
 * translateBitsAllClear('flags', 34)
 * // { sql: "(json_extract(data, '$.flags') & ?) = 0", params: [34] }
 */
export function translateBitsAllClear(
  field: string,
  mask: number
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  return {
    sql: `(${fieldExpr} & ?) = 0`,
    params: [mask],
  };
}

/**
 * Translate $bitsAnySet operator to SQL
 *
 * Matches documents where any of the specified bit positions are set (1).
 * SQL: (field & mask) != 0
 *
 * @param field - MongoDB field path
 * @param mask - Bitmask value
 * @returns Translated SQL query
 *
 * @example
 * translateBitsAnySet('flags', 34)
 * // { sql: "(json_extract(data, '$.flags') & ?) != 0", params: [34] }
 */
export function translateBitsAnySet(
  field: string,
  mask: number
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  return {
    sql: `(${fieldExpr} & ?) != 0`,
    params: [mask],
  };
}

/**
 * Translate $bitsAnyClear operator to SQL
 *
 * Matches documents where any of the specified bit positions are clear (0).
 * SQL: (field & mask) != mask
 *
 * @param field - MongoDB field path
 * @param mask - Bitmask value
 * @returns Translated SQL query
 *
 * @example
 * translateBitsAnyClear('flags', 34)
 * // { sql: "(json_extract(data, '$.flags') & ?) != ?", params: [34, 34] }
 */
export function translateBitsAnyClear(
  field: string,
  mask: number
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  return {
    sql: `(${fieldExpr} & ?) != ?`,
    params: [mask, mask],
  };
}

// ============================================================================
// Main Translation Function
// ============================================================================

/**
 * Translate a bitwise operator to SQL
 *
 * @param field - MongoDB field path
 * @param operator - The bitwise operator
 * @param value - Array of bit positions or bitmask number
 * @returns Translated SQL query
 *
 * @example
 * translateBitwiseOperator('flags', '$bitsAllSet', [1, 5])
 * // { sql: "(json_extract(data, '$.flags') & ?) = ?", params: [34, 34] }
 *
 * translateBitwiseOperator('flags', '$bitsAllSet', 34)
 * // { sql: "(json_extract(data, '$.flags') & ?) = ?", params: [34, 34] }
 */
export function translateBitwiseOperator(
  field: string,
  operator: BitwiseOperator,
  value: unknown
): TranslatedQuery {
  const mask = toBitmask(value);

  switch (operator) {
    case '$bitsAllSet':
      return translateBitsAllSet(field, mask);
    case '$bitsAllClear':
      return translateBitsAllClear(field, mask);
    case '$bitsAnySet':
      return translateBitsAnySet(field, mask);
    case '$bitsAnyClear':
      return translateBitsAnyClear(field, mask);
    default:
      throw new Error(`Unknown bitwise operator: ${operator}`);
  }
}
