/**
 * Logical operators for MongoDB query to SQL translation
 *
 * Supports MongoDB logical query operators:
 * - $and: Joins query clauses with a logical AND
 * - $or: Joins query clauses with a logical OR
 * - $nor: Joins query clauses with a logical NOR (none match)
 * - $not: Inverts the effect of a query expression
 */

import type { TranslatedQuery } from '../QueryTranslator';

// ============================================================================
// Types
// ============================================================================

/** MongoDB logical operator types */
export type LogicalOperator = '$and' | '$or' | '$nor' | '$not';

/** Root-level logical operators (operate on arrays of conditions) */
export type RootLogicalOperator = '$and' | '$or' | '$nor';

// ============================================================================
// Constants
// ============================================================================

/** Set of logical operators for O(1) lookup */
const LOGICAL_OPERATORS = new Set<string>(['$and', '$or', '$nor', '$not']);

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is a logical operator
 * @param key - The key to check
 * @returns True if the key is a valid logical operator
 */
export function isLogicalOperator(key: string): key is LogicalOperator {
  return LOGICAL_OPERATORS.has(key);
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Combine multiple SQL conditions with a logical operator
 *
 * @param conditions - Array of translated conditions
 * @param operator - SQL operator ('AND' or 'OR')
 * @returns Combined SQL expression wrapped in parentheses
 */
function combineConditions(
  conditions: TranslatedQuery[],
  operator: 'AND' | 'OR'
): TranslatedQuery {
  return {
    sql: `(${conditions.map(c => c.sql).join(` ${operator} `)})`,
    params: conditions.flatMap(c => c.params),
  };
}

// ============================================================================
// Translation Functions
// ============================================================================

/**
 * Translate an $and operator to SQL
 *
 * Joins multiple conditions with AND. All conditions must be true.
 *
 * @param conditions - Array of already-translated conditions
 * @returns SQL expression with conditions joined by AND
 *
 * @example
 * translateAnd([
 *   { sql: "age > ?", params: [18] },
 *   { sql: "status = ?", params: ['active'] }
 * ])
 * // { sql: "(age > ? AND status = ?)", params: [18, 'active'] }
 */
export function translateAnd(conditions: TranslatedQuery[]): TranslatedQuery {
  // Empty $and matches all documents (vacuous truth)
  if (conditions.length === 0) {
    return { sql: '1 = 1', params: [] };
  }

  return combineConditions(conditions, 'AND');
}

/**
 * Translate an $or operator to SQL
 *
 * Joins multiple conditions with OR. At least one condition must be true.
 *
 * @param conditions - Array of already-translated conditions
 * @returns SQL expression with conditions joined by OR
 *
 * @example
 * translateOr([
 *   { sql: "role = ?", params: ['admin'] },
 *   { sql: "role = ?", params: ['moderator'] }
 * ])
 * // { sql: "(role = ? OR role = ?)", params: ['admin', 'moderator'] }
 */
export function translateOr(conditions: TranslatedQuery[]): TranslatedQuery {
  // Empty $or matches no documents (no conditions can be true)
  if (conditions.length === 0) {
    return { sql: '1 = 0', params: [] };
  }

  return combineConditions(conditions, 'OR');
}

/**
 * Translate a $nor operator to SQL
 *
 * Matches documents where none of the conditions are true.
 * Equivalent to NOT (a OR b OR c).
 *
 * @param conditions - Array of already-translated conditions
 * @returns SQL expression that is true when no condition matches
 *
 * @example
 * translateNor([
 *   { sql: "status = ?", params: ['deleted'] },
 *   { sql: "status = ?", params: ['archived'] }
 * ])
 * // { sql: "NOT (status = ? OR status = ?)", params: ['deleted', 'archived'] }
 */
export function translateNor(conditions: TranslatedQuery[]): TranslatedQuery {
  // Empty $nor matches all documents (nothing to exclude)
  if (conditions.length === 0) {
    return { sql: '1 = 1', params: [] };
  }

  const orResult = translateOr(conditions);
  return {
    sql: `NOT ${orResult.sql}`,
    params: orResult.params,
  };
}

/**
 * Translate a $not operator to SQL
 *
 * Negates a single condition.
 *
 * @param condition - The already-translated condition to negate
 * @returns SQL expression wrapped with NOT
 *
 * @example
 * translateNot({ sql: "age > ?", params: [18] })
 * // { sql: "NOT (age > ?)", params: [18] }
 */
export function translateNot(condition: TranslatedQuery): TranslatedQuery {
  return {
    sql: `NOT (${condition.sql})`,
    params: condition.params,
  };
}
