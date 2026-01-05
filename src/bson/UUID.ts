/**
 * MongoDB-compatible UUID type
 *
 * Represents a UUID (Universally Unique Identifier) value.
 * Wraps a Binary with UUID subtype for BSON serialization.
 *
 * @see https://www.mongodb.com/docs/manual/reference/bson-types/#binary-data
 */

import { Binary } from './Binary';

/** UUID v4 regex pattern */
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** UUID without dashes regex */
const UUID_HEX_REGEX = /^[0-9a-f]{32}$/i;

/**
 * UUID class for MongoDB-compatible UUID values
 *
 * @example
 * ```typescript
 * // Generate new UUID
 * const uuid = new UUID();
 *
 * // From string
 * const uuid = new UUID('550e8400-e29b-41d4-a716-446655440000');
 * ```
 */
export class UUID {
  /** The underlying 16 bytes */
  private readonly _bytes: Uint8Array;

  /**
   * Create a new UUID
   *
   * @param input - Optional UUID string, hex string, Uint8Array, or UUID
   */
  constructor(input?: string | Uint8Array | UUID) {
    if (input === undefined) {
      this._bytes = UUID.generate();
    } else if (input instanceof UUID) {
      this._bytes = new Uint8Array(input._bytes);
    } else if (typeof input === 'string') {
      this._bytes = UUID.parse(input);
    } else if (input instanceof Uint8Array) {
      if (input.length !== 16) {
        throw new Error('UUID must be 16 bytes');
      }
      this._bytes = new Uint8Array(input);
    } else {
      throw new Error('Invalid UUID input');
    }
  }

  /**
   * Generate a new random UUID v4
   */
  static generate(): Uint8Array {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    // Set version 4
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    // Set variant (10xx)
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    return bytes;
  }

  /**
   * Parse a UUID string to bytes
   */
  static parse(uuid: string): Uint8Array {
    const hex = uuid.replace(/-/g, '');
    if (hex.length !== 32 || !UUID_HEX_REGEX.test(hex)) {
      throw new Error(`Invalid UUID string: ${uuid}`);
    }
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  /**
   * Check if a value is a valid UUID
   */
  static isValid(input: unknown): boolean {
    if (input instanceof UUID) {
      return true;
    }
    if (typeof input === 'string') {
      return UUID_REGEX.test(input) || UUID_HEX_REGEX.test(input);
    }
    if (input instanceof Uint8Array) {
      return input.length === 16;
    }
    return false;
  }

  /**
   * Get the UUID bytes (copy for immutability)
   */
  get id(): Uint8Array {
    return new Uint8Array(this._bytes);
  }

  /**
   * Convert to standard UUID string format (with dashes)
   */
  toString(): string {
    const hex = Array.from(this._bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  /**
   * Alias for toString
   */
  toHexString(): string {
    return this.toString();
  }

  /**
   * Convert to JSON
   */
  toJSON(): string {
    return this.toString();
  }

  /**
   * Check equality
   */
  equals(other: UUID | string): boolean {
    if (typeof other === 'string') {
      try {
        return this.toString().toLowerCase() === new UUID(other).toString().toLowerCase();
      } catch {
        return false;
      }
    }
    if (other instanceof UUID) {
      return this.toString() === other.toString();
    }
    return false;
  }

  /**
   * Convert to Binary with UUID subtype
   */
  toBinary(): Binary {
    return new Binary(this._bytes, Binary.SUBTYPE_UUID);
  }

  /**
   * Create from Binary
   */
  static fromBinary(binary: Binary): UUID {
    return new UUID(binary.buffer);
  }

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $uuid: string } {
    return { $uuid: this.toString() };
  }

  /**
   * Create from Extended JSON
   */
  static fromExtendedJSON(doc: { $uuid: string }): UUID {
    return new UUID(doc.$uuid);
  }

  /**
   * Custom inspect output
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `new UUID("${this.toString()}")`;
  }
}
