/**
 * MongoDB MinKey and MaxKey types
 *
 * Special BSON types that compare lower/higher than all other BSON types.
 * Used for query boundaries and index operations.
 *
 * @see https://www.mongodb.com/docs/manual/reference/bson-types/#minkey-and-maxkey
 */

/**
 * MinKey compares lower than all other BSON element values
 *
 * @example
 * ```typescript
 * // Find all documents with _id less than any value
 * collection.find({ _id: { $gt: new MinKey() } });
 * ```
 */
export class MinKey {
  /** Type marker for MinKey */
  readonly _bsontype = 'MinKey' as const;

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $minKey: 1 } {
    return { $minKey: 1 };
  }

  /**
   * Create from Extended JSON
   */
  static fromExtendedJSON(_doc: { $minKey: 1 }): MinKey {
    return new MinKey();
  }

  /**
   * Custom inspect output
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return 'new MinKey()';
  }

  /**
   * Convert to string
   */
  toString(): string {
    return 'MinKey()';
  }

  /**
   * Convert to JSON
   */
  toJSON(): { $minKey: 1 } {
    return { $minKey: 1 };
  }
}

/**
 * MaxKey compares higher than all other BSON element values
 *
 * @example
 * ```typescript
 * // Find all documents with _id less than any value
 * collection.find({ _id: { $lt: new MaxKey() } });
 * ```
 */
export class MaxKey {
  /** Type marker for MaxKey */
  readonly _bsontype = 'MaxKey' as const;

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $maxKey: 1 } {
    return { $maxKey: 1 };
  }

  /**
   * Create from Extended JSON
   */
  static fromExtendedJSON(_doc: { $maxKey: 1 }): MaxKey {
    return new MaxKey();
  }

  /**
   * Custom inspect output
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return 'new MaxKey()';
  }

  /**
   * Convert to string
   */
  toString(): string {
    return 'MaxKey()';
  }

  /**
   * Convert to JSON
   */
  toJSON(): { $maxKey: 1 } {
    return { $maxKey: 1 };
  }
}
