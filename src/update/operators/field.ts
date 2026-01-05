/**
 * Field update operators implementation
 * Converts MongoDB field operators to SQLite JSON functions
 */

// Field update operators for MongoDB to SQLite translation

/**
 * Converts MongoDB dot notation path to SQLite JSON path
 * Handles array indices: 'items.0.name' -> '$.items[0].name'
 *
 * Note: Top-level numeric field names are treated as properties, not array indices.
 * Only nested numeric parts (after the first segment) become array indices.
 */
export function toJsonPath(mongoPath: string): string {
  const parts = mongoPath.split('.');
  let jsonPath = '$';

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    // Only treat as array index if:
    // 1. It's a numeric string
    // 2. It's NOT the first part (top-level numeric fields are properties)
    if (/^\d+$/.test(part) && i > 0) {
      jsonPath += `[${part}]`;
    } else {
      jsonPath += `.${part}`;
    }
  }

  return jsonPath;
}

/**
 * Serializes a value for SQLite JSON storage
 */
export function serializeValue(value: any): any {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return value;
}

/**
 * Result of translating a single operator
 */
export interface OperatorResult {
  /** SQL expression (wraps data) */
  sql: string;
  /** Bound parameters */
  params: any[];
}

/**
 * Translate $set operator
 * { $set: { name: "Jane" } } -> json_set(data, '$.name', ?)
 * { $set: { obj: {...} } } -> json_set(data, '$.obj', json(?))
 */
export function translateSet(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);

    // Check if value is an object/array that needs JSON wrapping
    if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      // Use json() to parse the stringified value as JSON
      sql = `json_set(${sql}, '${path}', json(?))`;
      params.push(JSON.stringify(value));
    } else {
      sql = `json_set(${sql}, '${path}', ?)`;
      params.push(serializeValue(value));
    }
  }

  return { sql, params };
}

/**
 * Translate $unset operator
 * { $unset: { temp: "" } } -> json_remove(data, '$.temp')
 */
export function translateUnset(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  let sql = currentSql;

  for (const field of Object.keys(fields)) {
    const path = toJsonPath(field);
    sql = `json_remove(${sql}, '${path}')`;
  }

  return { sql, params: [] };
}

/**
 * Translate $inc operator
 * { $inc: { count: 1 } } -> json_set(data, '$.count', COALESCE(json_extract(data, '$.count'), 0) + ?)
 *
 * Note: We use 'data' directly in json_extract to get the original value before
 * any updates in this batch. This matches MongoDB's behavior where all operators
 * read from the original document state.
 */
export function translateInc(
  fields: Record<string, number>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);
    // Use 'data' for reading original value, wrap currentSql for setting
    sql = `json_set(${sql}, '${path}', COALESCE(json_extract(data, '${path}'), 0) + ?)`;
    params.push(value);
  }

  return { sql, params };
}

/**
 * Translate $mul operator
 * { $mul: { price: 1.1 } } -> json_set(data, '$.price', COALESCE(json_extract(data, '$.price'), 0) * ?)
 *
 * Note: We use 'data' directly in json_extract to get the original value.
 */
export function translateMul(
  fields: Record<string, number>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);
    // Use 'data' for reading original value
    sql = `json_set(${sql}, '${path}', COALESCE(json_extract(data, '${path}'), 0) * ?)`;
    params.push(value);
  }

  return { sql, params };
}

/**
 * Translate $min operator
 * { $min: { low: 50 } } -> json_set(data, '$.low', MIN(COALESCE(json_extract(data, '$.low'), ?), ?))
 *
 * Note: We use 'data' directly in json_extract to get the original value.
 */
export function translateMin(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);
    const serialized = serializeValue(value);
    // Use 'data' for reading original value
    sql = `json_set(${sql}, '${path}', MIN(COALESCE(json_extract(data, '${path}'), ?), ?))`;
    params.push(serialized, serialized);
  }

  return { sql, params };
}

/**
 * Translate $max operator
 * { $max: { high: 100 } } -> json_set(data, '$.high', MAX(COALESCE(json_extract(data, '$.high'), ?), ?))
 *
 * Note: We use 'data' directly in json_extract to get the original value.
 */
export function translateMax(
  fields: Record<string, any>,
  currentSql: string
): OperatorResult {
  const params: any[] = [];
  let sql = currentSql;

  for (const [field, value] of Object.entries(fields)) {
    const path = toJsonPath(field);
    const serialized = serializeValue(value);
    // Use 'data' for reading original value
    sql = `json_set(${sql}, '${path}', MAX(COALESCE(json_extract(data, '${path}'), ?), ?))`;
    params.push(serialized, serialized);
  }

  return { sql, params };
}

/**
 * Translate $rename operator
 * { $rename: { old: "new" } } -> json_remove(json_set(data, '$.new', json_extract(data, '$.old')), '$.old')
 *
 * Note: We use 'data' directly in json_extract to get the original value.
 */
export function translateRename(
  fields: Record<string, string>,
  currentSql: string
): OperatorResult {
  let sql = currentSql;

  for (const [oldField, newField] of Object.entries(fields)) {
    const oldPath = toJsonPath(oldField);
    const newPath = toJsonPath(newField);
    // First set new field with value from old field, then remove old field
    // Use 'data' for reading original value
    sql = `json_remove(json_set(${sql}, '${newPath}', json_extract(data, '${oldPath}')), '${oldPath}')`;
  }

  return { sql, params: [] };
}

/**
 * Translate $currentDate operator
 * { $currentDate: { updated: true } } -> json_set(data, '$.updated', datetime('now'))
 * { $currentDate: { updated: { $type: 'timestamp' } } } -> json_set(data, '$.updated', unixepoch('now'))
 */
export function translateCurrentDate(
  fields: Record<string, boolean | { $type: 'date' | 'timestamp' }>,
  currentSql: string
): OperatorResult {
  let sql = currentSql;

  for (const [field, spec] of Object.entries(fields)) {
    const path = toJsonPath(field);

    // Determine if timestamp or date
    const isTimestamp = typeof spec === 'object' && spec.$type === 'timestamp';
    const dateExpr = isTimestamp ? "unixepoch('now')" : "datetime('now')";

    sql = `json_set(${sql}, '${path}', ${dateExpr})`;
  }

  return { sql, params: [] };
}
