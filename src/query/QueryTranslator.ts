/**
 * QueryTranslator - Converts MongoDB query filters to SQL WHERE clauses
 *
 * This module is the core of the MongoDB-to-SQL translation layer.
 * It transforms MongoDB query documents into equivalent SQL WHERE clauses
 * using SQLite's json_extract function for JSON document querying.
 *
 * @example
 * const translator = new QueryTranslator();
 *
 * // Simple equality
 * translator.translate({ name: 'John' })
 * // { sql: "json_extract(data, '$.name') = ?", params: ['John'] }
 *
 * // Complex query with operators
 * translator.translate({
 *   status: 'active',
 *   $or: [{ role: 'admin' }, { role: 'moderator' }]
 * })
 * // { sql: "json_extract(data, '$.status') = ? AND (json_extract(data, '$.role') = ? OR json_extract(data, '$.role') = ?)",
 * //   params: ['active', 'admin', 'moderator'] }
 */

import type { Filter, Document } from '../types';
import {
  isComparisonOperator,
  translateFieldCondition,
} from './operators/comparison';
import {
  isLogicalOperator,
  translateAnd,
  translateOr,
  translateNor,
  translateNot,
} from './operators/logical';
import { translateExpr } from './operators/evaluation';

// ============================================================================
// Types
// ============================================================================

/**
 * Result of translating a MongoDB filter to SQL
 */
export interface TranslatedQuery {
  /** SQL WHERE clause (without the WHERE keyword) */
  sql: string;
  /** Bound parameters for prepared statement execution */
  params: unknown[];
}

// ============================================================================
// QueryTranslator Class
// ============================================================================

/**
 * Translates MongoDB query filters to SQL WHERE clauses
 *
 * Supports:
 * - Comparison operators: $eq, $ne, $gt, $gte, $lt, $lte, $in, $nin
 * - Logical operators: $and, $or, $nor, $not
 * - Nested field access via dot notation
 * - Multiple conditions on same field
 * - Implicit $and for multiple fields
 * - Implicit $eq for direct values
 */
export class QueryTranslator {
  /**
   * Translate a MongoDB filter to SQL WHERE clause
   *
   * @param filter - MongoDB query filter document
   * @returns Object containing SQL string and parameter array
   *
   * @example
   * // Simple query
   * translate({ name: 'John' })
   * // { sql: "json_extract(data, '$.name') = ?", params: ['John'] }
   *
   * // Query with operators
   * translate({ age: { $gte: 18, $lte: 65 } })
   * // { sql: "json_extract(data, '$.age') >= ? AND json_extract(data, '$.age') <= ?", params: [18, 65] }
   */
  translate<T extends Document>(filter: Filter<T>): TranslatedQuery {
    return this.translateFilter(filter as Record<string, unknown>);
  }

  // ==========================================================================
  // Private Methods
  // ==========================================================================

  /**
   * Internal filter translation - processes a filter object
   *
   * Separates field conditions from logical operators and combines them.
   */
  private translateFilter(filter: Record<string, unknown>): TranslatedQuery {
    const entries = Object.entries(filter);

    // Empty filter matches all documents
    if (entries.length === 0) {
      return { sql: '1 = 1', params: [] };
    }

    // Separate field conditions from logical operators
    const fieldConditions: TranslatedQuery[] = [];
    const logicalConditions: TranslatedQuery[] = [];

    for (const [key, value] of entries) {
      if (isLogicalOperator(key)) {
        // Handle root-level logical operators ($and, $or, $nor)
        const translated = this.translateLogicalOperator(key, value);
        logicalConditions.push(translated);
      } else if (key === '$expr') {
        // Handle root-level $expr operator
        const translated = translateExpr(value);
        fieldConditions.push(translated);
      } else {
        // Handle field conditions (may include $not)
        const translated = this.translateFieldOrCondition(key, value);
        fieldConditions.push(translated);
      }
    }

    // Combine all conditions with implicit AND
    const allConditions = [...fieldConditions, ...logicalConditions];

    // Single condition - return directly without extra wrapping
    if (allConditions.length === 1) {
      return allConditions[0]!;
    }

    // Multiple conditions - join with AND
    return {
      sql: allConditions.map(c => c.sql).join(' AND '),
      params: allConditions.flatMap(c => c.params),
    };
  }

  /**
   * Translate a field condition, handling $not operator specially
   *
   * The $not operator is unique because it appears at the field level
   * (e.g., { age: { $not: { $gt: 18 } } }) rather than at the root level.
   */
  private translateFieldOrCondition(
    field: string,
    condition: unknown
  ): TranslatedQuery {
    // Check for $not operator on the field
    if (
      condition !== null &&
      typeof condition === 'object' &&
      '$not' in (condition as Record<string, unknown>)
    ) {
      const conditionObj = condition as Record<string, unknown>;
      const innerCondition = translateFieldCondition(field, conditionObj.$not);
      return translateNot(innerCondition);
    }

    // Standard field condition translation
    return translateFieldCondition(field, condition);
  }

  /**
   * Translate root-level logical operators ($and, $or, $nor)
   *
   * These operators take an array of filter conditions.
   */
  private translateLogicalOperator(
    operator: string,
    value: unknown
  ): TranslatedQuery {
    // Validate array value
    const conditions = value as unknown[];

    switch (operator) {
      case '$and': {
        if (!Array.isArray(conditions) || conditions.length === 0) {
          // Empty $and matches all (vacuous truth)
          return { sql: '1 = 1', params: [] };
        }
        const translated = conditions.map(c =>
          this.translateFilter(c as Record<string, unknown>)
        );
        return translateAnd(translated);
      }

      case '$or': {
        if (!Array.isArray(conditions) || conditions.length === 0) {
          // Empty $or matches none
          return { sql: '1 = 0', params: [] };
        }
        const translated = conditions.map(c =>
          this.translateFilter(c as Record<string, unknown>)
        );
        return translateOr(translated);
      }

      case '$nor': {
        if (!Array.isArray(conditions) || conditions.length === 0) {
          // Empty $nor matches all (nothing to exclude)
          return { sql: '1 = 1', params: [] };
        }
        const translated = conditions.map(c =>
          this.translateFilter(c as Record<string, unknown>)
        );
        return translateNor(translated);
      }

      default:
        throw new Error(`Unknown logical operator: ${operator}`);
    }
  }
}

// Default export for convenience
export default QueryTranslator;
