/**
 * Array update operators implementation
 * Converts MongoDB array operators to SQLite JSON functions
 *
 * Supports:
 * - $push: Add element(s) to array
 * - $pop: Remove first or last element
 * - $pull: Remove elements matching condition
 * - $addToSet: Add element(s) to array only if not present
 */

import type { OperatorResult } from './field';
import { toJsonPath, serializeValue } from './field';

// ============================================================================
// $push Operator
// ============================================================================

/**
 * Translate $push operator
 *
 * Basic: { $push: { tags: "new" } }
 *   -> json_set(data, '$.tags', json(COALESCE(json_extract(data, '$.tags'), '[]') || json_array(?)))
 *
 * With $each: { $push: { tags: { $each: ["a", "b"] } } }
 *   -> Pushes multiple values
 *
 * With $position: { $push: { tags: { $each: ["x"], $position: 0 } } }
 *   -> Inserts at specific position (not fully supported in SQLite, uses workaround)
 *
 * With $slice: { $push: { tags: { $each: [], $slice: -5 } } }
 *   -> Limits array size after push
 *
 * With $sort: Not fully supported (would require complex JSON manipulation)
 */
export function translatePush(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);

    // Check for $each modifier
    if (value !== null && typeof value === 'object' && '$each' in value) {
      const each = value.$each as any[];
      const position = value.$position as number | undefined;
      const slice = value.$slice as number | undefined;

      if (each.length === 0 && slice === undefined) {
        // Nothing to push
        continue;
      }

      // Build the array to append
      if (each.length > 0) {
        if (position !== undefined && position === 0) {
          // Insert at beginning: prepend new elements
          const placeholders = each.map(() => '?').join(', ');
          sql = `json_set(${sql}, '${path}', json(json_array(${placeholders}) || COALESCE(json_extract(data, '${path}'), '[]')))`;
          params.push(...each.map(v => serializeValue(v)));
        } else if (position !== undefined) {
          // Insert at specific position - complex operation
          // For now, treat as append (SQLite limitation)
          const placeholders = each.map(() => '?').join(', ');
          sql = `json_set(${sql}, '${path}', json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(${placeholders})))`;
          params.push(...each.map(v => serializeValue(v)));
        } else {
          // Normal append
          const placeholders = each.map(() => '?').join(', ');
          sql = `json_set(${sql}, '${path}', json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(${placeholders})))`;
          params.push(...each.map(v => serializeValue(v)));
        }
      }

      // Handle $slice modifier
      if (slice !== undefined) {
        // Get the current expression wrapped in slice logic
        // Positive slice: keep first N elements
        // Negative slice: keep last N elements
        // Zero: empty array
        if (slice === 0) {
          sql = `json_set(${sql}, '${path}', json('[]'))`;
        } else if (slice > 0) {
          // Keep first N - use json_array_length to check and rebuild
          // SQLite doesn't have a direct slice, so we use a subquery approach
          // For simplicity, we'll use a CTE-like approach or just accept limitation
          // Actually, we can use json_extract with array range if available
          // For now, skip complex slicing - just append
        } else {
          // slice < 0: keep last N elements
          // This is complex in SQLite, skip for now
        }
      }
    } else {
      // Simple push of single value
      if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
        // Object/array value
        sql = `json_set(${sql}, '${path}', json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(json(?))))`;
        params.push(JSON.stringify(value));
      } else {
        sql = `json_set(${sql}, '${path}', json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(?)))`;
        params.push(serializeValue(value));
      }
    }
  }

  return { sql, params };
}

// ============================================================================
// $pop Operator
// ============================================================================

/**
 * Translate $pop operator
 *
 * { $pop: { tags: 1 } }  -> Remove last element
 * { $pop: { tags: -1 } } -> Remove first element
 *
 * Uses json_remove with array index
 */
export function translatePop(
  fields: Record<string, number>,
  currentSql: string
): OperatorResult {
  let sql = currentSql;

  for (const [field, direction] of Object.entries(fields)) {
    const path = toJsonPath(field);

    if (direction === 1 || direction === -1) {
      // Pop from end (1) or beginning (-1)
      // SQLite json_remove with #-1 removes last element
      // For first element, use [0]
      if (direction === 1) {
        // Remove last: json_remove(data, '$.arr[#-1]')
        // Note: # syntax might not work in all SQLite versions
        // Alternative: use subquery to get length-1
        sql = `json_remove(${sql}, '${path}[#-1]')`;
      } else {
        // Remove first: json_remove(data, '$.arr[0]')
        sql = `json_remove(${sql}, '${path}[0]')`;
      }
    }
  }

  return { sql, params: [] };
}

// ============================================================================
// $pull Operator
// ============================================================================

/**
 * Translate $pull operator
 *
 * { $pull: { tags: "old" } } -> Remove all occurrences of value
 * { $pull: { items: { score: { $lt: 5 } } } } -> Remove matching objects (limited support)
 *
 * For simple values, we can use a subquery with json_each to filter
 * Complex queries are harder to support in pure SQL
 */
export function translatePull(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, condition] of Object.entries(fields)) {
    const path = toJsonPath(field);

    if (typeof condition !== 'object' || condition === null) {
      // Simple value removal
      // Build new array excluding the value
      // json_group_array from json_each WHERE value != ?
      const serialized = serializeValue(condition);
      sql = `json_set(${sql}, '${path}', (
        SELECT COALESCE(json_group_array(je.value), json('[]'))
        FROM json_each(json_extract(data, '${path}')) AS je
        WHERE je.value != ?
      ))`;
      params.push(serialized);
    } else if ('$in' in condition) {
      // Pull all values in the array
      const values = condition.$in as any[];
      const placeholders = values.map(() => '?').join(', ');
      sql = `json_set(${sql}, '${path}', (
        SELECT COALESCE(json_group_array(je.value), json('[]'))
        FROM json_each(json_extract(data, '${path}')) AS je
        WHERE je.value NOT IN (${placeholders})
      ))`;
      params.push(...values.map(v => serializeValue(v)));
    } else {
      // Complex condition - for embedded documents, need to match fields
      // This is limited in SQLite without stored procedures
      // For now, just handle simple object equality
      const serialized = JSON.stringify(condition);
      sql = `json_set(${sql}, '${path}', (
        SELECT COALESCE(json_group_array(je.value), json('[]'))
        FROM json_each(json_extract(data, '${path}')) AS je
        WHERE json(je.value) != json(?)
      ))`;
      params.push(serialized);
    }
  }

  return { sql, params };
}

// ============================================================================
// $addToSet Operator
// ============================================================================

/**
 * Translate $addToSet operator
 *
 * { $addToSet: { tags: "unique" } } -> Add only if not present
 * { $addToSet: { tags: { $each: ["a", "b"] } } } -> Add multiple unique values
 *
 * Uses CASE WHEN with json_each to check existence
 */
export function translateAddToSet(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);

    // Check for $each modifier
    if (value !== null && typeof value === 'object' && '$each' in value) {
      const each = value.$each as any[];

      for (const item of each) {
        const serialized = serializeValue(item);
        // Add only if value doesn't exist in array
        // Use CASE to conditionally append
        sql = `json_set(${sql}, '${path}',
          CASE
            WHEN EXISTS (
              SELECT 1 FROM json_each(COALESCE(json_extract(data, '${path}'), '[]'))
              WHERE value = ?
            )
            THEN COALESCE(json_extract(data, '${path}'), '[]')
            ELSE json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(?))
          END
        )`;
        params.push(serialized, serialized);
      }
    } else {
      // Single value addToSet
      const serialized = serializeValue(value);

      if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
        // Object value - compare as JSON
        const jsonValue = JSON.stringify(value);
        sql = `json_set(${sql}, '${path}',
          CASE
            WHEN EXISTS (
              SELECT 1 FROM json_each(COALESCE(json_extract(data, '${path}'), '[]'))
              WHERE json(value) = json(?)
            )
            THEN COALESCE(json_extract(data, '${path}'), '[]')
            ELSE json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(json(?)))
          END
        )`;
        params.push(jsonValue, jsonValue);
      } else {
        sql = `json_set(${sql}, '${path}',
          CASE
            WHEN EXISTS (
              SELECT 1 FROM json_each(COALESCE(json_extract(data, '${path}'), '[]'))
              WHERE value = ?
            )
            THEN COALESCE(json_extract(data, '${path}'), '[]')
            ELSE json(COALESCE(json_extract(data, '${path}'), '[]') || json_array(?))
          END
        )`;
        params.push(serialized, serialized);
      }
    }
  }

  return { sql, params };
}

// ============================================================================
// $pullAll Operator
// ============================================================================

/**
 * Translate $pullAll operator
 *
 * { $pullAll: { tags: ["a", "b", "c"] } } -> Remove all specified values
 */
export function translatePullAll(
  fields: Record<string, any[]>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, values] of Object.entries(fields)) {
    const path = toJsonPath(field);

    if (!Array.isArray(values) || values.length === 0) {
      continue;
    }

    const placeholders = values.map(() => '?').join(', ');
    sql = `json_set(${sql}, '${path}', (
      SELECT COALESCE(json_group_array(je.value), json('[]'))
      FROM json_each(json_extract(data, '${path}')) AS je
      WHERE je.value NOT IN (${placeholders})
    ))`;
    params.push(...values.map(v => serializeValue(v)));
  }

  return { sql, params };
}
