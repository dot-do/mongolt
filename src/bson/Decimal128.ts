/**
 * BSON Decimal128 type (128-bit decimal floating-point)
 */

export class Decimal128 {
  private _value: string;

  constructor(value: string | number | bigint) {
    if (typeof value === 'number') {
      this._value = value.toString();
    } else if (typeof value === 'bigint') {
      this._value = value.toString();
    } else {
      this._value = value;
    }
  }

  static fromString(str: string): Decimal128 {
    return new Decimal128(str);
  }

  toString(): string {
    return this._value;
  }

  toJSON(): string {
    return this._value;
  }

  toExtendedJSON(): { $numberDecimal: string } {
    return { $numberDecimal: this._value };
  }

  static fromExtendedJSON(doc: { $numberDecimal: string }): Decimal128 {
    return new Decimal128(doc.$numberDecimal);
  }
}
