/**
 * MongoDB-compatible Timestamp type
 *
 * A special 64-bit value used internally by MongoDB for replication
 * and sharding. Consists of:
 * - 32-bit increment (ordinal for operations within a second) - low bits
 * - 32-bit timestamp (seconds since Unix epoch) - high bits
 *
 * Note: This is NOT the same as a regular date/time value.
 *
 * @see https://www.mongodb.com/docs/manual/reference/bson-types/#timestamps
 */

import { Long } from './Long';

/**
 * MongoDB Timestamp type for internal replication tracking
 *
 * @example
 * ```typescript
 * // Create with increment and timestamp
 * const ts = new Timestamp({ t: 1609459200, i: 1 });
 *
 * // From low/high bits
 * const ts = Timestamp.fromBits(1, 1609459200);
 * ```
 */
export class Timestamp {
  /** The increment value (low 32 bits) */
  readonly low: number;

  /** The timestamp value (high 32 bits) */
  readonly high: number;

  /** Maximum timestamp value */
  static readonly MAX_VALUE = new Timestamp({ t: 0xffffffff, i: 0xffffffff });

  /**
   * Create a new Timestamp
   *
   * @param value - Object with t (timestamp) and i (increment), Long, or bigint
   */
  constructor(value: { t: number; i: number } | Long | bigint = { t: 0, i: 0 }) {
    if (value instanceof Long) {
      this.low = value.low >>> 0;
      this.high = value.high >>> 0;
    } else if (typeof value === 'bigint') {
      this.low = Number(value & 0xffffffffn) >>> 0;
      this.high = Number((value >> 32n) & 0xffffffffn) >>> 0;
    } else if (typeof value === 'object' && value !== null && 't' in value && 'i' in value) {
      this.low = value.i >>> 0;
      this.high = value.t >>> 0;
    } else {
      throw new Error('Invalid Timestamp value');
    }
  }

  /**
   * Create from low (increment) and high (timestamp) 32-bit values
   */
  static fromBits(lowBits: number, highBits: number): Timestamp {
    return new Timestamp({ i: lowBits >>> 0, t: highBits >>> 0 });
  }

  /**
   * Create from a single integer value
   */
  static fromInt(value: number): Timestamp {
    return new Timestamp({ t: 0, i: value >>> 0 });
  }

  /**
   * Create from a number (treated as 64-bit value)
   */
  static fromNumber(value: number): Timestamp {
    const long = Long.fromNumber(value, true);
    return new Timestamp(long);
  }

  /**
   * Get the increment value
   */
  getInc(): number {
    return this.low;
  }

  /**
   * Alias for increment (using i property)
   */
  get i(): number {
    return this.low;
  }

  /**
   * Get the timestamp value (seconds since epoch)
   */
  getTime(): number {
    return this.high;
  }

  /**
   * Alias for timestamp (using t property)
   */
  get t(): number {
    return this.high;
  }

  /**
   * Get unsigned property (always true for Timestamp)
   */
  get unsigned(): boolean {
    return true;
  }

  /**
   * Convert to Long
   */
  toLong(): Long {
    return Long.fromBits(this.low, this.high, true);
  }

  /**
   * Convert to BigInt
   */
  toBigInt(): bigint {
    return (BigInt(this.high) << 32n) | BigInt(this.low);
  }

  /**
   * Convert to number (may lose precision)
   */
  toNumber(): number {
    return this.high * 0x100000000 + this.low;
  }

  /**
   * Convert to string
   */
  toString(): string {
    return `Timestamp(${this.high}, ${this.low})`;
  }

  /**
   * Convert to JSON
   */
  toJSON(): { $timestamp: { t: number; i: number } } {
    return { $timestamp: { t: this.high, i: this.low } };
  }

  /**
   * Check equality
   */
  equals(other: Timestamp): boolean {
    return this.low === other.low && this.high === other.high;
  }

  /**
   * Compare to another Timestamp
   * @returns -1 if less, 0 if equal, 1 if greater
   */
  compare(other: Timestamp): number {
    if (this.high < other.high) return -1;
    if (this.high > other.high) return 1;
    if (this.low < other.low) return -1;
    if (this.low > other.low) return 1;
    return 0;
  }

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $timestamp: { t: number; i: number } } {
    return { $timestamp: { t: this.high, i: this.low } };
  }

  /**
   * Create from Extended JSON
   */
  static fromExtendedJSON(doc: { $timestamp: { t: number; i: number } }): Timestamp {
    return new Timestamp({ t: doc.$timestamp.t, i: doc.$timestamp.i });
  }

  /**
   * Custom inspect output
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `new Timestamp({ t: ${this.high}, i: ${this.low} })`;
  }
}
