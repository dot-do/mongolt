/**
 * Query operator exports
 *
 * Provides comparison, logical, and element operator implementations
 * for MongoDB query to SQL translation.
 */

// Comparison operators
export {
  isComparisonOperator,
  translateComparisonOperator,
  translateFieldCondition,
  getFieldExpression,
  type ComparisonOperator,
} from './comparison';

// Logical operators
export {
  isLogicalOperator,
  translateAnd,
  translateOr,
  translateNor,
  translateNot,
  type LogicalOperator,
  type RootLogicalOperator,
} from './logical';

// Element operators
export {
  isElementOperator,
  translateElementOperator,
  translateExists,
  translateType,
  type ElementOperator,
} from './element';

// Array query operators
export {
  isArrayQueryOperator,
  translateArrayQueryOperator,
  translateAll,
  translateElemMatch,
  translateSize,
  type ArrayQueryOperator,
} from './array';

// Regex operators
export {
  isRegexOperator,
  translateRegex,
  translateRegexCondition,
  type RegexOperator,
} from './regex';

// Evaluation operators
export {
  isEvaluationOperator,
  translateEvaluationOperator,
  translateMod,
  type EvaluationOperator,
} from './evaluation';

// Bitwise operators
export {
  isBitwiseOperator,
  translateBitwiseOperator,
  translateBitsAllSet,
  translateBitsAllClear,
  translateBitsAnySet,
  translateBitsAnyClear,
  type BitwiseOperator,
} from './bitwise';
