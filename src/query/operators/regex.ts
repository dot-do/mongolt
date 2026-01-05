/**
 * Regex operators for MongoDB query to SQL translation
 *
 * Supports MongoDB regex query operators:
 * - $regex: Matches documents where the field matches a regular expression pattern
 * - $options: Provides options for the regex (e.g., 'i' for case insensitive)
 *
 * SQLite doesn't have built-in regex support by default, so we translate
 * regex patterns to equivalent LIKE expressions where possible, or use
 * the GLOB function for more complex patterns.
 */

import type { TranslatedQuery } from '../QueryTranslator';
import { getFieldExpression } from './comparison';

// ============================================================================
// Types
// ============================================================================

/** Regex operator type */
export type RegexOperator = '$regex';

/** All regex operators set for O(1) lookup */
const REGEX_OPERATORS = new Set<string>(['$regex']);

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a key is a regex operator
 * @param key - The key to check
 * @returns True if the key is a valid regex operator
 */
export function isRegexOperator(key: string): key is RegexOperator {
  return REGEX_OPERATORS.has(key);
}

// ============================================================================
// Pattern Conversion Helpers
// ============================================================================

/**
 * Check if a regex pattern can be translated to a simple LIKE expression
 * Simple patterns are those that only use ^ (start), $ (end), and literal characters
 *
 * Note: We treat standalone '.' as a literal character since it's commonly used
 * in patterns like email addresses. Only '.*', '.+', '.?' are treated as wildcards.
 */
function isSimplePattern(pattern: string): boolean {
  // Remove anchors for analysis
  const withoutAnchors = pattern.replace(/^\^/, '').replace(/\$$/, '');
  // Check if remaining pattern has any regex special characters
  // Common regex metacharacters that indicate complex patterns: * + ? { } [ ] \ | ( )
  // Note: standalone '.' is treated as literal, but '.*', '.+', '.?' are wildcards
  // First check for wildcard patterns
  if (/\.\*|\.\+|\.\?/.test(withoutAnchors)) {
    return false;
  }
  // Check for other metacharacters (excluding '.')
  return !/[*+?{}[\]\\|()]/.test(withoutAnchors);
}

/**
 * Convert a simple regex pattern to a SQL LIKE pattern
 *
 * @param pattern - Regex pattern (may include ^ and $)
 * @returns LIKE pattern or null if conversion not possible
 */
function regexToLikePattern(pattern: string): string | null {
  // Handle anchors
  const hasStart = pattern.startsWith('^');
  const hasEnd = pattern.endsWith('$');

  // Remove anchors
  let likePattern = pattern;
  if (hasStart) likePattern = likePattern.slice(1);
  if (hasEnd) likePattern = likePattern.slice(0, -1);

  // Escape LIKE special characters (% and _)
  likePattern = likePattern.replace(/%/g, '\\%').replace(/_/g, '\\_');

  // Add wildcards based on anchors
  if (!hasStart) likePattern = '%' + likePattern;
  if (!hasEnd) likePattern = likePattern + '%';

  return likePattern;
}

/**
 * Convert a regex pattern with .* to SQL LIKE pattern
 * Handles common patterns like: .*foo.*, foo.*, .*foo
 */
function convertDotStarPattern(pattern: string): string | null {
  // Check if pattern only contains literal chars, .*, ^ and $
  const simplified = pattern
    .replace(/^\^/, '')
    .replace(/\$$/, '')
    .replace(/\.\*/g, '');

  // If after removing ^, $, and .*, we still have special chars, can't convert
  if (/[.*+?{}[\]\\|()]/.test(simplified)) {
    return null;
  }

  // Build LIKE pattern
  let likePattern = pattern;

  // Handle anchors
  const hasStart = likePattern.startsWith('^');
  const hasEnd = likePattern.endsWith('$');
  if (hasStart) likePattern = likePattern.slice(1);
  if (hasEnd) likePattern = likePattern.slice(0, -1);

  // Convert .* to %
  likePattern = likePattern.replace(/\.\*/g, '%');

  // Escape LIKE special characters in literal parts
  // First, temporarily replace our % markers
  const parts = likePattern.split('%');
  const escapedParts = parts.map(part =>
    part.replace(/%/g, '\\%').replace(/_/g, '\\_')
  );
  likePattern = escapedParts.join('%');

  // Add wildcards based on anchors
  if (!hasStart && !likePattern.startsWith('%')) likePattern = '%' + likePattern;
  if (!hasEnd && !likePattern.endsWith('%')) likePattern = likePattern + '%';

  return likePattern;
}

// ============================================================================
// Main Translation Function
// ============================================================================

/**
 * Translate $regex operator to SQL
 *
 * Converts MongoDB regex patterns to SQLite LIKE expressions.
 * For patterns that can't be converted to LIKE, uses a basic approach
 * with LIKE and wildcards.
 *
 * @param field - MongoDB field path
 * @param pattern - Regex pattern (string or RegExp)
 * @param options - Regex options (e.g., 'i' for case insensitive)
 * @returns Translated SQL query
 *
 * @example
 * translateRegex('name', '^A', '')
 * // { sql: "json_extract(data, '$.name') LIKE ?", params: ['A%'] }
 *
 * @example
 * translateRegex('name', 'alice', 'i')
 * // { sql: "LOWER(json_extract(data, '$.name')) LIKE LOWER(?)", params: ['%alice%'] }
 *
 * @example
 * translateRegex('email', '@gmail.com$', '')
 * // { sql: "json_extract(data, '$.email') LIKE ?", params: ['%@gmail.com'] }
 */
export function translateRegex(
  field: string,
  pattern: string | RegExp,
  options: string = ''
): TranslatedQuery {
  const fieldExpr = getFieldExpression(field);

  // Extract pattern string from RegExp if needed
  let patternStr: string;
  let regexFlags = options;

  if (pattern instanceof RegExp) {
    patternStr = pattern.source;
    // Combine flags from RegExp with $options
    regexFlags = (pattern.flags + options).split('').filter((v, i, a) => a.indexOf(v) === i).join('');
  } else {
    patternStr = pattern;
  }

  // Check for case insensitive flag
  const caseInsensitive = regexFlags.includes('i');

  // Try to convert to LIKE pattern
  let likePattern: string | null = null;

  if (isSimplePattern(patternStr)) {
    likePattern = regexToLikePattern(patternStr);
  } else if (/\.\*/.test(patternStr)) {
    likePattern = convertDotStarPattern(patternStr);
  }

  // If we couldn't convert, fall back to contains pattern
  if (likePattern === null) {
    // For complex patterns, extract literal portions and use contains
    // This is a simplified approach - may not match all regex semantics
    const literals = patternStr
      .replace(/^\^/, '')
      .replace(/\$$/, '')
      .replace(/[.*+?{}[\]\\|()]/g, '');

    if (literals.length > 0) {
      likePattern = '%' + literals.replace(/%/g, '\\%').replace(/_/g, '\\_') + '%';
    } else {
      // No literals found, match everything
      likePattern = '%';
    }
  }

  // Build SQL with case sensitivity handling
  if (caseInsensitive) {
    return {
      sql: `LOWER(${fieldExpr}) LIKE LOWER(?) ESCAPE '\\'`,
      params: [likePattern],
    };
  }

  return {
    sql: `${fieldExpr} LIKE ? ESCAPE '\\'`,
    params: [likePattern],
  };
}

/**
 * Translate a regex field condition to SQL
 *
 * Handles the full condition object which may contain both $regex and $options
 *
 * @param field - MongoDB field path
 * @param condition - Object containing $regex and optionally $options
 * @returns Translated SQL query
 */
export function translateRegexCondition(
  field: string,
  condition: Record<string, unknown>
): TranslatedQuery {
  const pattern = condition.$regex as string | RegExp;
  const options = (condition.$options as string) || '';

  return translateRegex(field, pattern, options);
}
