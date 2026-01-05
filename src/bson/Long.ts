/**
 * BSON Long type (64-bit integer)
 */

export class Long {
  low: number;
  high: number;
  unsigned: boolean;

  constructor(low: number = 0, high: number = 0, unsigned: boolean = false) {
    this.low = low | 0;
    this.high = high | 0;
    this.unsigned = unsigned;
  }

  static fromNumber(value: number, unsigned: boolean = false): Long {
    if (isNaN(value)) {
      return Long.ZERO;
    }
    if (unsigned) {
      if (value < 0) return Long.UZERO;
      if (value >= 0x10000000000000000) return Long.MAX_UNSIGNED_VALUE;
    } else {
      if (value <= -0x8000000000000000) return Long.MIN_VALUE;
      if (value >= 0x8000000000000000) return Long.MAX_VALUE;
    }
    if (value < 0) {
      return Long.fromNumber(-value, false).negate();
    }
    return new Long(value % 0x100000000, (value / 0x100000000) | 0, unsigned);
  }

  static fromBigInt(value: bigint, unsigned: boolean = false): Long {
    const low = Number(value & BigInt(0xffffffff));
    const high = Number((value >> BigInt(32)) & BigInt(0xffffffff));
    return new Long(low, high, unsigned);
  }

  static fromString(str: string, radix: number = 10): Long {
    return Long.fromBigInt(BigInt(str));
  }

  /**
   * Create Long from low and high 32-bit parts
   */
  static fromBits(lowBits: number, highBits: number, unsigned: boolean = false): Long {
    return new Long(lowBits, highBits, unsigned);
  }

  toNumber(): number {
    if (this.unsigned) {
      return (this.high >>> 0) * 0x100000000 + (this.low >>> 0);
    }
    return this.high * 0x100000000 + (this.low >>> 0);
  }

  toBigInt(): bigint {
    if (this.unsigned) {
      return (BigInt(this.high >>> 0) << BigInt(32)) | BigInt(this.low >>> 0);
    }
    return (BigInt(this.high) << BigInt(32)) | BigInt(this.low >>> 0);
  }

  toString(radix: number = 10): string {
    return this.toBigInt().toString(radix);
  }

  toJSON(): string {
    return this.toString();
  }

  equals(other: Long): boolean {
    return this.low === other.low && this.high === other.high && this.unsigned === other.unsigned;
  }

  negate(): Long {
    if (!this.unsigned && this.equals(Long.MIN_VALUE)) {
      return Long.MIN_VALUE;
    }
    return this.not().add(Long.ONE);
  }

  not(): Long {
    return new Long(~this.low, ~this.high, this.unsigned);
  }

  add(other: Long): Long {
    const result = this.toBigInt() + other.toBigInt();
    return Long.fromBigInt(result, this.unsigned);
  }

  subtract(other: Long): Long {
    return this.add(other.negate());
  }

  multiply(other: Long): Long {
    const result = this.toBigInt() * other.toBigInt();
    return Long.fromBigInt(result, this.unsigned);
  }

  divide(other: Long): Long {
    if (other.toBigInt() === BigInt(0)) {
      throw new Error('Division by zero');
    }
    const result = this.toBigInt() / other.toBigInt();
    return Long.fromBigInt(result, this.unsigned);
  }

  isZero(): boolean {
    return this.low === 0 && this.high === 0;
  }

  isNegative(): boolean {
    return !this.unsigned && this.high < 0;
  }

  compare(other: Long): number {
    const a = this.toBigInt();
    const b = other.toBigInt();
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  static ZERO = new Long(0, 0, false);
  static UZERO = new Long(0, 0, true);
  static ONE = new Long(1, 0, false);
  static UONE = new Long(1, 0, true);
  static NEG_ONE = new Long(-1, -1, false);
  static MAX_VALUE = new Long(0xffffffff, 0x7fffffff, false);
  static MIN_VALUE = new Long(0, 0x80000000, false);
  static MAX_UNSIGNED_VALUE = new Long(0xffffffff, 0xffffffff, true);

  toExtendedJSON(): { $numberLong: string } {
    return { $numberLong: this.toString() };
  }

  static fromExtendedJSON(doc: { $numberLong: string }): Long {
    return Long.fromString(doc.$numberLong);
  }
}
