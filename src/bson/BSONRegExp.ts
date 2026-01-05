/**
 * MongoDB-compatible BSONRegExp type
 *
 * A wrapper for regular expressions that preserves the pattern
 * and options as strings for BSON serialization.
 *
 * @see https://www.mongodb.com/docs/manual/reference/bson-types/#regular-expression
 */

/** Valid regex options for BSON (i, m, x, s, l, u) */
const VALID_OPTIONS = 'imxslu';

/**
 * Sort and deduplicate options string
 */
function normalizeOptions(options: string): string {
  return [...new Set(options.split(''))]
    .filter((c) => VALID_OPTIONS.includes(c))
    .sort()
    .join('');
}

/**
 * BSONRegExp class for MongoDB-compatible regular expressions
 *
 * @example
 * ```typescript
 * // Create regex
 * const regex = new BSONRegExp('^test', 'i');
 *
 * // From native RegExp
 * const regex = BSONRegExp.fromRegExp(/^test/i);
 * ```
 */
export class BSONRegExp {
  /** The regex pattern string */
  readonly pattern: string;

  /** The regex options string (sorted alphabetically) */
  readonly options: string;

  /**
   * Create a new BSONRegExp
   *
   * @param pattern - The regex pattern string
   * @param options - The regex options (i, m, x, s, l, u)
   */
  constructor(pattern: string, options: string = '') {
    if (typeof pattern !== 'string') {
      throw new Error('BSONRegExp pattern must be a string');
    }
    this.pattern = pattern;
    // Sort options alphabetically and remove duplicates as per BSON spec
    this.options = normalizeOptions(options);
  }

  /**
   * Create BSONRegExp from native RegExp
   */
  static fromRegExp(regexp: RegExp): BSONRegExp {
    return new BSONRegExp(regexp.source, regexp.flags);
  }

  /**
   * Convert to native RegExp
   * Note: Not all BSON regex options map to JavaScript (x, l are ignored)
   */
  toRegExp(): RegExp {
    // Map BSON options to JS options
    let jsOptions = '';
    if (this.options.includes('i')) jsOptions += 'i';
    if (this.options.includes('m')) jsOptions += 'm';
    if (this.options.includes('s')) jsOptions += 's';
    if (this.options.includes('u')) jsOptions += 'u';
    // 'x' (extended) and 'l' (locale) don't have JS equivalents

    return new RegExp(this.pattern, jsOptions);
  }

  /**
   * Test if the regex matches a string
   */
  test(str: string): boolean {
    return this.toRegExp().test(str);
  }

  /**
   * Execute regex on a string
   */
  exec(str: string): RegExpExecArray | null {
    return this.toRegExp().exec(str);
  }

  /**
   * Convert to string
   */
  toString(): string {
    return `/${this.pattern}/${this.options}`;
  }

  /**
   * Convert to JSON
   */
  toJSON(): { $regex: string; $options: string } {
    return { $regex: this.pattern, $options: this.options };
  }

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $regularExpression: { pattern: string; options: string } } {
    return {
      $regularExpression: {
        pattern: this.pattern,
        options: this.options,
      },
    };
  }

  /**
   * Create from Extended JSON (canonical format)
   */
  static fromExtendedJSON(doc: { $regularExpression: { pattern: string; options: string } }): BSONRegExp {
    return new BSONRegExp(doc.$regularExpression.pattern, doc.$regularExpression.options);
  }

  /**
   * Create from legacy Extended JSON format
   */
  static fromLegacyExtendedJSON(doc: { $regex: string; $options?: string }): BSONRegExp {
    return new BSONRegExp(doc.$regex, doc.$options ?? '');
  }

  /**
   * Custom inspect output
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `new BSONRegExp("${this.pattern}", "${this.options}")`;
  }
}
