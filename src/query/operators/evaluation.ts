/**
 * Evaluation operators for MongoDB query to SQL translation
 *
 * Supports MongoDB evaluation query operators:
 * - $mod: Performs a modulo operation on the value of a field and selects
 *         documents with a specified result
 */

import type { TranslatedQuery } from '../QueryTranslator';
import { getFieldExpression } from './comparison';

// ============================================================================
// Types
// ============================================================================

/** MongoDB evaluation operator types */
export type EvaluationOperator = '$mod' | '$expr';

/** All evaluation operators set for O(1) lookup */
const EVALUATION_OPERATORS = new Set<string>(['$mod', '$expr']);

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is an evaluation operator
 * @param key - The key to check
 * @returns True if the key is a valid evaluation operator
 */
export function isEvaluationOperator(key: string): key is EvaluationOperator {
  return EVALUATION_OPERATORS.has(key);
}

// ============================================================================
// $mod Operator
// ============================================================================

/**
 * Translate $mod operator to SQL
 *
 * The $mod operator selects documents where the value of a field divided
 * by a divisor has the specified remainder.
 *
 * @param field - MongoDB field path
 * @param divisor - The divisor value
 * @param remainder - The expected remainder
 * @returns Translated SQL query
 *
 * @example
 * translateMod('qty', 4, 0)
 * // { sql: "(json_extract(data, '$.qty') % ? = ?)", params: [4, 0] }
 * // Matches documents where qty is divisible by 4
 *
 * translateMod('_id', 2, 1)
 * // { sql: "(_id % ? = ?)", params: [2, 1] }
 */
export function translateMod(
  field: string,
  divisor: number,
  remainder: number
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  return {
    sql: `(${fieldExpr} % ? = ?)`,
    params: [divisor, remainder],
  };
}

// ============================================================================
// Main Translation Function
// ============================================================================

// ============================================================================
// $expr Operator
// ============================================================================

/** Comparison operators supported in $expr */
type ExprComparisonOperator = '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte';

/** SQL operators for $expr comparisons */
const EXPR_COMPARISON_OPERATORS: Record<ExprComparisonOperator, string> = {
  $eq: '=',
  $ne: '!=',
  $gt: '>',
  $gte: '>=',
  $lt: '<',
  $lte: '<=',
};

/** Arithmetic operators supported in $expr */
type ExprArithmeticOperator = '$add' | '$subtract' | '$multiply' | '$divide';

/** SQL operators for $expr arithmetic */
const EXPR_ARITHMETIC_OPERATORS: Record<ExprArithmeticOperator, string> = {
  $add: '+',
  $subtract: '-',
  $multiply: '*',
  $divide: '/',
};

/**
 * Check if an operator is a valid $expr comparison operator
 */
function isExprComparisonOperator(op: string): op is ExprComparisonOperator {
  return op in EXPR_COMPARISON_OPERATORS;
}

/**
 * Check if an operator is a valid $expr arithmetic operator
 */
function isExprArithmeticOperator(op: string): op is ExprArithmeticOperator {
  return op in EXPR_ARITHMETIC_OPERATORS;
}

/**
 * Translate an $expr expression operand to SQL
 *
 * Handles:
 * - Field references: "$fieldName" -> json_extract(data, '$.fieldName')
 * - Literal values: 5 -> ?
 * - Arithmetic expressions: { $multiply: ["$cost", 2] } -> (json_extract(data, '$.cost') * ?)
 *
 * @param operand - The operand to translate
 * @returns Translated SQL query
 */
function translateExprOperand(operand: unknown): TranslatedQuery {
  // Field reference
  if (typeof operand === 'string' && operand.startsWith('$')) {
    const fieldPath = operand.slice(1);
    return {
      sql: getFieldExpression(fieldPath),
      params: [],
    };
  }

  // Arithmetic expression
  if (typeof operand === 'object' && operand !== null && !Array.isArray(operand)) {
    const exprObj = operand as Record<string, unknown>;
    const keys = Object.keys(exprObj);
    if (keys.length === 1) {
      const operator = keys[0]!;
      if (isExprArithmeticOperator(operator)) {
        return translateExprArithmetic(operator, exprObj[operator]);
      }
    }
  }

  // Literal value
  return {
    sql: '?',
    params: [operand],
  };
}

/**
 * Translate an $expr arithmetic expression to SQL
 *
 * @param operator - The arithmetic operator ($add, $subtract, $multiply, $divide)
 * @param args - Array of operands
 * @returns Translated SQL query
 */
function translateExprArithmetic(
  operator: ExprArithmeticOperator,
  args: unknown
): TranslatedQuery {
  if (!Array.isArray(args) || args.length < 2) {
    throw new Error(`${operator} requires an array of at least 2 elements`);
  }

  const sqlOp = EXPR_ARITHMETIC_OPERATORS[operator];
  const translatedArgs = args.map(arg => translateExprOperand(arg));

  const sql = translatedArgs.map(t => t.sql).join(` ${sqlOp} `);
  const params = translatedArgs.flatMap(t => t.params);

  return {
    sql: `(${sql})`,
    params,
  };
}

/**
 * Translate an $expr comparison expression to SQL
 *
 * @param operator - The comparison operator ($eq, $ne, $gt, $gte, $lt, $lte)
 * @param args - Array of two operands
 * @returns Translated SQL query
 */
function translateExprComparison(
  operator: ExprComparisonOperator,
  args: unknown
): TranslatedQuery {
  if (!Array.isArray(args) || args.length !== 2) {
    throw new Error(`${operator} in $expr requires an array of exactly 2 elements`);
  }

  const [left, right] = args;
  const leftTranslated = translateExprOperand(left);
  const rightTranslated = translateExprOperand(right);

  const sqlOp = EXPR_COMPARISON_OPERATORS[operator];

  return {
    sql: `(${leftTranslated.sql} ${sqlOp} ${rightTranslated.sql})`,
    params: [...leftTranslated.params, ...rightTranslated.params],
  };
}

/**
 * Translate $expr operator to SQL
 *
 * The $expr operator allows using aggregation expressions within a query filter.
 * It enables comparing two fields, using arithmetic, and other expressions.
 *
 * @param expression - The $expr expression object
 * @returns Translated SQL query
 *
 * @example
 * translateExpr({ $gt: ["$qty", "$minQty"] })
 * // { sql: "(json_extract(data, '$.qty') > json_extract(data, '$.minQty'))", params: [] }
 *
 * translateExpr({ $lt: ["$price", { $multiply: ["$cost", 2] }] })
 * // { sql: "(json_extract(data, '$.price') < (json_extract(data, '$.cost') * ?))", params: [2] }
 */
export function translateExpr(expression: unknown): TranslatedQuery {
  if (typeof expression !== 'object' || expression === null || Array.isArray(expression)) {
    throw new Error('$expr requires an object expression');
  }

  const exprObj = expression as Record<string, unknown>;
  const keys = Object.keys(exprObj);

  if (keys.length !== 1) {
    throw new Error('$expr requires exactly one operator');
  }

  const operator = keys[0]!;

  // Handle comparison operators
  if (isExprComparisonOperator(operator)) {
    return translateExprComparison(operator, exprObj[operator]);
  }

  // Handle arithmetic operators (when used directly in $expr, evaluate as comparison)
  if (isExprArithmeticOperator(operator)) {
    // Arithmetic at the top level of $expr would need to be used with a comparison
    // For now, throw an error as this is an invalid usage
    throw new Error(`${operator} cannot be used directly in $expr; wrap it in a comparison operator`);
  }

  throw new Error(`Unsupported $expr operator: ${operator}`);
}

// ============================================================================
// Main Translation Function
// ============================================================================

/**
 * Translate an evaluation operator to SQL
 *
 * @param field - MongoDB field path (unused for $expr, which operates at document level)
 * @param operator - The evaluation operator ($mod, $expr)
 * @param value - The operator value
 * @returns Translated SQL query
 */
export function translateEvaluationOperator(
  field: string,
  operator: EvaluationOperator,
  value: unknown
): TranslatedQuery {
  switch (operator) {
    case '$mod': {
      // $mod expects an array [divisor, remainder]
      if (!Array.isArray(value) || value.length !== 2) {
        throw new Error('$mod requires an array of two elements: [divisor, remainder]');
      }
      const [divisor, remainder] = value;
      if (typeof divisor !== 'number' || typeof remainder !== 'number') {
        throw new Error('$mod requires numeric divisor and remainder');
      }
      if (divisor === 0) {
        throw new Error('$mod divisor cannot be zero');
      }
      return translateMod(field, divisor, remainder);
    }
    case '$expr': {
      // $expr is a document-level operator, field parameter is not used
      return translateExpr(value);
    }
    default:
      throw new Error(`Unknown evaluation operator: ${operator}`);
  }
}
