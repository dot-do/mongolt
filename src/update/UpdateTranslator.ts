/**
 * UpdateTranslator - Converts MongoDB update operators to SQLite JSON operations
 */

import type { UpdateFilter } from '../types';
import {
  translateSet,
  translateUnset,
  translateInc,
  translateMul,
  translateMin,
  translateMax,
  translateRename,
  translateCurrentDate,
  type OperatorResult,
} from './operators/field';
import {
  translatePush,
  translatePop,
  translatePull,
  translateAddToSet,
  translatePullAll,
} from './operators/array';

/**
 * Result of translating an update operation
 */
export interface TranslatedUpdate {
  /** SQL expression for the SET clause (the data column update) */
  sql: string;
  /** Bound parameters */
  params: any[];
}

/**
 * Operator handler function type
 */
type OperatorHandler = (fields: Record<string, any>, currentSql: string) => OperatorResult;

/**
 * Map of operators to their handler functions
 * Order matters for predictable output
 */
const OPERATOR_HANDLERS: ReadonlyArray<[keyof UpdateFilter<any>, OperatorHandler]> = [
  // Field operators
  ['$set', translateSet],
  ['$unset', translateUnset],
  ['$inc', translateInc],
  ['$mul', translateMul],
  ['$min', translateMin],
  ['$max', translateMax],
  ['$rename', translateRename],
  ['$currentDate', translateCurrentDate],
  // Array operators
  ['$push', translatePush],
  ['$pop', translatePop],
  ['$pull', translatePull],
  ['$addToSet', translateAddToSet],
  ['$pullAll', translatePullAll],
];

/**
 * Set of supported operators for validation
 */
const SUPPORTED_OPERATORS = new Set(OPERATOR_HANDLERS.map(([op]) => op));

/**
 * Translates MongoDB update documents to SQLite JSON operations
 */
export class UpdateTranslator {
  /**
   * Translate a MongoDB update filter to SQLite JSON operations
   *
   * @param update - MongoDB update filter with operators
   * @returns SQL expression and parameters for SET clause
   *
   * @example
   * ```typescript
   * const translator = new UpdateTranslator();
   * const result = translator.translate({ $set: { name: 'Jane' } });
   * // result.sql = "json_set(data, '$.name', ?)"
   * // result.params = ['Jane']
   * ```
   */
  translate(update: UpdateFilter<any>): TranslatedUpdate {
    this.validateOperators(update);

    let sql = 'data';
    const allParams: any[] = [];

    // Process operators in consistent order
    for (const [operator, handler] of OPERATOR_HANDLERS) {
      const operatorValue = update[operator];
      if (operatorValue) {
        const result = handler(operatorValue as Record<string, any>, sql);
        sql = result.sql;
        allParams.push(...result.params);
      }
    }

    return { sql, params: allParams };
  }

  /**
   * Validates that all operators in the update are supported
   * @throws Error if an unknown operator is found
   */
  private validateOperators(update: UpdateFilter<any>): void {
    for (const key of Object.keys(update)) {
      if (key.startsWith('$') && !SUPPORTED_OPERATORS.has(key as keyof UpdateFilter<any>)) {
        throw new Error(`Unknown update operator: ${key}`);
      }
    }
  }
}
