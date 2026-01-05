/**
 * MongoDB-compatible Binary type
 *
 * A wrapper for binary data with a subtype indicator.
 * Subtypes identify the type of binary data stored.
 *
 * @see https://www.mongodb.com/docs/manual/reference/bson-types/#binary-data
 */

/**
 * BSON Binary type for storing binary data
 *
 * @example
 * ```typescript
 * // From Uint8Array
 * const bin = new Binary(new Uint8Array([1, 2, 3]));
 *
 * // With subtype
 * const uuid = new Binary(uuidBytes, Binary.SUBTYPE_UUID);
 * ```
 */
export class Binary {
  /** Generic binary subtype */
  static readonly SUBTYPE_DEFAULT = 0;
  /** Function subtype */
  static readonly SUBTYPE_FUNCTION = 1;
  /** Binary (old) - deprecated */
  static readonly SUBTYPE_BYTE_ARRAY = 2;
  /** UUID (old) - deprecated */
  static readonly SUBTYPE_UUID_OLD = 3;
  /** UUID (standard) */
  static readonly SUBTYPE_UUID = 4;
  /** MD5 */
  static readonly SUBTYPE_MD5 = 5;
  /** Encrypted BSON value */
  static readonly SUBTYPE_ENCRYPTED = 6;
  /** Compressed BSON column */
  static readonly SUBTYPE_COLUMN = 7;
  /** User defined subtypes start at 128 */
  static readonly SUBTYPE_USER_DEFINED = 128;

  /** The binary data buffer */
  readonly buffer: Uint8Array;

  /** The binary subtype */
  readonly subType: number;

  /**
   * Create a new Binary instance
   *
   * @param buffer - The binary data (Uint8Array or string to encode as UTF-8)
   * @param subType - The binary subtype (default: SUBTYPE_DEFAULT)
   */
  constructor(buffer: Uint8Array | string = new Uint8Array(0), subType: number = Binary.SUBTYPE_DEFAULT) {
    if (typeof buffer === 'string') {
      const encoder = new TextEncoder();
      this.buffer = encoder.encode(buffer);
    } else {
      this.buffer = new Uint8Array(buffer);
    }
    this.subType = subType;
  }

  /**
   * Get the length of the binary data
   */
  get length(): number {
    return this.buffer.length;
  }

  /**
   * Alias for subType (MongoDB driver compatibility)
   */
  get sub_type(): number {
    return this.subType;
  }

  /**
   * Get the value (alias for buffer)
   */
  value(): Uint8Array {
    return this.buffer;
  }

  /**
   * Convert to string representation
   */
  toString(encoding: 'base64' | 'hex' | 'utf8' = 'utf8'): string {
    if (encoding === 'base64') {
      return btoa(String.fromCharCode(...this.buffer));
    }
    if (encoding === 'hex') {
      return Array.from(this.buffer)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return new TextDecoder().decode(this.buffer);
  }

  /**
   * Convert to JSON representation
   */
  toJSON(): string {
    return this.toString('base64');
  }

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $binary: { base64: string; subType: string } } {
    return {
      $binary: {
        base64: this.toString('base64'),
        subType: this.subType.toString(16).padStart(2, '0'),
      },
    };
  }

  /**
   * Create from Extended JSON
   */
  static fromExtendedJSON(doc: { $binary: { base64: string; subType: string } }): Binary {
    const bytes = Uint8Array.from(atob(doc.$binary.base64), (c) => c.charCodeAt(0));
    return new Binary(bytes, parseInt(doc.$binary.subType, 16));
  }

  /**
   * Custom inspect output
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `Binary.createFromBase64("${this.toString('base64')}", ${this.subType})`;
  }

  /**
   * Create Binary from base64 string
   */
  static createFromBase64(base64: string, subType: number = Binary.SUBTYPE_DEFAULT): Binary {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return new Binary(bytes, subType);
  }
}
