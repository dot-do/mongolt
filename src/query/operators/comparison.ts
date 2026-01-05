/**
 * Comparison operators for MongoDB query to SQL translation
 *
 * Supports MongoDB comparison query operators:
 * - $eq: Matches values equal to a specified value
 * - $ne: Matches values not equal to a specified value
 * - $gt: Matches values greater than a specified value
 * - $gte: Matches values greater than or equal to a specified value
 * - $lt: Matches values less than a specified value
 * - $lte: Matches values less than or equal to a specified value
 * - $in: Matches any of the values in an array
 * - $nin: Matches none of the values in an array
 */

import type { TranslatedQuery } from '../QueryTranslator';
import { ObjectId } from '../../bson/ObjectId';
import { isElementOperator, translateElementOperator } from './element';
import { isArrayQueryOperator, translateArrayQueryOperator, type ArrayQueryOperator } from './array';
import { isRegexOperator, translateRegexCondition } from './regex';
import { isEvaluationOperator, translateEvaluationOperator, type EvaluationOperator } from './evaluation';
import { isBitwiseOperator, translateBitwiseOperator, type BitwiseOperator } from './bitwise';

// ============================================================================
// Types
// ============================================================================

/** MongoDB comparison operator types */
export type ComparisonOperator =
  | '$eq'
  | '$ne'
  | '$gt'
  | '$gte'
  | '$lt'
  | '$lte'
  | '$in'
  | '$nin';

/** Set operators for array-based comparisons */
type SetOperator = '$in' | '$nin';

/** Standard scalar comparison operators */
type ScalarOperator = Exclude<ComparisonOperator, SetOperator>;

// ============================================================================
// Constants
// ============================================================================

/** SQL operator mapping for scalar comparisons */
const SCALAR_SQL_OPERATORS: Record<ScalarOperator, string> = {
  $eq: '=',
  $ne: '!=',
  $gt: '>',
  $gte: '>=',
  $lt: '<',
  $lte: '<=',
};

/** SQL operator mapping for set comparisons */
const SET_SQL_OPERATORS: Record<SetOperator, string> = {
  $in: 'IN',
  $nin: 'NOT IN',
};

/** All comparison operators set for O(1) lookup */
const COMPARISON_OPERATORS = new Set<string>([
  '$eq', '$ne', '$gt', '$gte', '$lt', '$lte', '$in', '$nin'
]);

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is a comparison operator
 * @param key - The key to check
 * @returns True if the key is a valid comparison operator
 */
export function isComparisonOperator(key: string): key is ComparisonOperator {
  return COMPARISON_OPERATORS.has(key);
}

/**
 * Check if an operator is a set operator ($in/$nin)
 */
function isSetOperator(operator: ComparisonOperator): operator is SetOperator {
  return operator === '$in' || operator === '$nin';
}

// ============================================================================
// Field Expression Handling
// ============================================================================

/**
 * Get the SQL field expression for a given MongoDB field path
 *
 * @param field - The MongoDB field path (e.g., "name" or "address.city")
 * @returns SQL expression to access the field
 *
 * @example
 * getFieldExpression('name')         // "json_extract(data, '$.name')"
 * getFieldExpression('address.city') // "json_extract(data, '$.address.city')"
 * getFieldExpression('_id')          // "_id"
 */
export function getFieldExpression(field: string): string {
  // _id is stored directly in the _id column, not in JSON data
  if (field === '_id') {
    return '_id';
  }
  return `json_extract(data, '$.${field}')`;
}

// ============================================================================
// Null Value Handling
// ============================================================================

/**
 * Translate null comparisons to SQL
 * NULL requires special handling in SQL (IS NULL / IS NOT NULL)
 */
function translateNullComparison(
  fieldExpr: string,
  operator: ComparisonOperator
): TranslatedQuery | null {
  if (operator === '$eq') {
    return { sql: `${fieldExpr} IS NULL`, params: [] };
  }
  if (operator === '$ne') {
    return { sql: `${fieldExpr} IS NOT NULL`, params: [] };
  }
  // Other operators with null are not standard - return null to use default handling
  return null;
}

// ============================================================================
// Set Operator Handling ($in, $nin)
// ============================================================================

/**
 * Translate $in/$nin operators to SQL
 *
 * @param fieldExpr - SQL expression for the field
 * @param operator - The set operator ($in or $nin)
 * @param values - Array of values to check against
 * @returns Translated SQL query
 *
 * @example
 * translateSetOperator("json_extract(data, '$.status')", '$in', ['a', 'b'])
 * // { sql: "json_extract(data, '$.status') IN (?, ?)", params: ['a', 'b'] }
 */
function translateSetOperator(
  fieldExpr: string,
  operator: SetOperator,
  values: unknown[]
): TranslatedQuery {
  // Handle empty arrays
  if (!Array.isArray(values) || values.length === 0) {
    // Empty $in never matches any document
    if (operator === '$in') {
      return { sql: '1 = 0', params: [] };
    }
    // Empty $nin matches all documents
    return { sql: '1 = 1', params: [] };
  }

  const placeholders = values.map(() => '?').join(', ');
  const sqlOp = SET_SQL_OPERATORS[operator];

  return {
    sql: `${fieldExpr} ${sqlOp} (${placeholders})`,
    params: values.map(serializeValue),
  };
}

// ============================================================================
// Scalar Operator Handling
// ============================================================================

/**
 * Serialize a value for SQL parameter binding
 * Handles ObjectId, Date, and other special types
 */
function serializeValue(value: unknown): unknown {
  if (value instanceof ObjectId) {
    return value.toHexString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return JSON.stringify(value);
  }
  return value;
}

/**
 * Translate a scalar comparison operator to SQL
 *
 * @param fieldExpr - SQL expression for the field
 * @param operator - The comparison operator
 * @param value - The value to compare against
 * @returns Translated SQL query
 */
function translateScalarOperator(
  fieldExpr: string,
  operator: ScalarOperator,
  value: unknown
): TranslatedQuery {
  const sqlOp = SCALAR_SQL_OPERATORS[operator];
  return {
    sql: `${fieldExpr} ${sqlOp} ?`,
    params: [serializeValue(value)],
  };
}

// ============================================================================
// Main Translation Functions
// ============================================================================

/**
 * Translate a single comparison operator to SQL
 *
 * @param field - MongoDB field path
 * @param operator - The comparison operator
 * @param value - The value to compare against
 * @returns Translated SQL query
 *
 * @example
 * translateComparisonOperator('age', '$gt', 18)
 * // { sql: "json_extract(data, '$.age') > ?", params: [18] }
 */
export function translateComparisonOperator(
  field: string,
  operator: ComparisonOperator,
  value: unknown
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  // Handle null values with special SQL syntax
  if (value === null) {
    const nullResult = translateNullComparison(fieldExpr, operator);
    if (nullResult) return nullResult;
  }

  // Handle set operators ($in, $nin)
  if (isSetOperator(operator)) {
    return translateSetOperator(fieldExpr, operator, value as unknown[]);
  }

  // Handle scalar operators ($eq, $ne, $gt, $gte, $lt, $lte)
  return translateScalarOperator(fieldExpr, operator, value);
}

/**
 * Translate a field condition (value or operator expression) to SQL
 *
 * Handles both implicit equality and explicit operators:
 * - { name: "John" }           -> implicit $eq
 * - { age: { $gt: 18 } }       -> explicit $gt
 * - { age: { $gt: 18, $lt: 65 } } -> multiple operators combined with AND
 *
 * @param field - MongoDB field path
 * @param condition - Value or operator object
 * @returns Translated SQL query
 *
 * @example
 * translateFieldCondition('name', 'John')
 * // { sql: "json_extract(data, '$.name') = ?", params: ['John'] }
 *
 * translateFieldCondition('age', { $gt: 18, $lt: 65 })
 * // { sql: "json_extract(data, '$.age') > ? AND json_extract(data, '$.age') < ?", params: [18, 65] }
 */
export function translateFieldCondition(
  field: string,
  condition: unknown
): TranslatedQuery {
  // Handle direct values (implicit $eq)
  // null, primitives, and Date objects are treated as direct values
  if (
    condition === null ||
    typeof condition !== 'object' ||
    condition instanceof Date
  ) {
    return translateComparisonOperator(field, '$eq', condition);
  }

  // Handle operator objects
  const conditionObj = condition as Record<string, unknown>;

  // Collect comparison operators
  const comparisonEntries = Object.entries(conditionObj).filter(
    ([key]) => isComparisonOperator(key)
  );

  // Collect element operators ($exists, $type)
  const elementEntries = Object.entries(conditionObj).filter(
    ([key]) => isElementOperator(key)
  );

  // Collect array query operators ($all, $elemMatch, $size)
  const arrayEntries = Object.entries(conditionObj).filter(
    ([key]) => isArrayQueryOperator(key)
  );

  // Collect evaluation operators ($mod)
  const evaluationEntries = Object.entries(conditionObj).filter(
    ([key]) => isEvaluationOperator(key)
  );

  // Collect bitwise operators ($bitsAllSet, $bitsAllClear, $bitsAnySet, $bitsAnyClear)
  const bitwiseEntries = Object.entries(conditionObj).filter(
    ([key]) => isBitwiseOperator(key)
  );

  // Check for regex operator ($regex, possibly with $options)
  const hasRegex = Object.keys(conditionObj).some(key => isRegexOperator(key));

  const operatorEntries = [...comparisonEntries, ...elementEntries, ...arrayEntries, ...evaluationEntries, ...bitwiseEntries];

  // No operators found - treat entire object as value for $eq
  // But if it has $regex, we handle it specially
  if (operatorEntries.length === 0 && !hasRegex) {
    return translateComparisonOperator(field, '$eq', condition);
  }

  // Translate each operator
  const conditions: TranslatedQuery[] = [];

  // Translate comparison operators
  for (const [op, value] of comparisonEntries) {
    conditions.push(translateComparisonOperator(field, op as ComparisonOperator, value));
  }

  // Translate element operators
  for (const [op, value] of elementEntries) {
    conditions.push(translateElementOperator(field, op as '$exists' | '$type', value));
  }

  // Translate array query operators
  for (const [op, value] of arrayEntries) {
    conditions.push(translateArrayQueryOperator(field, op as ArrayQueryOperator, value));
  }

  // Translate evaluation operators
  for (const [op, value] of evaluationEntries) {
    conditions.push(translateEvaluationOperator(field, op as EvaluationOperator, value));
  }

  // Translate bitwise operators
  for (const [op, value] of bitwiseEntries) {
    conditions.push(translateBitwiseOperator(field, op as BitwiseOperator, value));
  }

  // Translate regex operator (handles both $regex and $options together)
  if (hasRegex) {
    conditions.push(translateRegexCondition(field, conditionObj));
  }

  // Single operator - return directly
  if (conditions.length === 1) {
    return conditions[0]!;
  }

  // Multiple operators - combine with AND
  return {
    sql: conditions.map(c => c.sql).join(' AND '),
    params: conditions.flatMap(c => c.params),
  };
}
