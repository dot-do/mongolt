/**
 * MongoDB-compatible ObjectId implementation
 *
 * A 12-byte identifier consisting of:
 * - 4-byte timestamp (seconds since Unix epoch, big-endian)
 * - 5-byte random value (unique per process)
 * - 3-byte incrementing counter (big-endian)
 *
 * @see https://www.mongodb.com/docs/manual/reference/method/ObjectId/
 */

// Module-level state for ObjectId generation
const OBJECT_ID_BYTE_LENGTH = 12;
const HEX_STRING_LENGTH = 24;

/** Counter for the 3-byte incrementing portion, initialized randomly */
let globalCounter = Math.floor(Math.random() * 0xffffff);

/** 5-byte random value, unique to this process */
const processRandomBytes = generateRandomBytes(5);

/**
 * Generate cryptographically random bytes
 */
function generateRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Convert a Uint8Array to a lowercase hex string
 */
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Convert a hex string to Uint8Array
 */
function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Extract unsigned 32-bit timestamp from buffer bytes
 */
function extractTimestamp(buffer: Uint8Array): number {
  // Using addition instead of bitwise OR to avoid sign issues with large values
  return (
    ((buffer[0]! << 24) >>> 0) +
    (buffer[1]! << 16) +
    (buffer[2]! << 8) +
    buffer[3]!
  );
}

/**
 * Write unsigned 32-bit integer to buffer (big-endian)
 */
function writeUInt32BE(buffer: Uint8Array, value: number, offset: number): void {
  buffer[offset] = (value >>> 24) & 0xff;
  buffer[offset + 1] = (value >>> 16) & 0xff;
  buffer[offset + 2] = (value >>> 8) & 0xff;
  buffer[offset + 3] = value & 0xff;
}

/**
 * Write 24-bit integer to buffer (big-endian)
 */
function writeUInt24BE(buffer: Uint8Array, value: number, offset: number): void {
  buffer[offset] = (value >> 16) & 0xff;
  buffer[offset + 1] = (value >> 8) & 0xff;
  buffer[offset + 2] = value & 0xff;
}

/**
 * MongoDB-compatible ObjectId class
 *
 * @example
 * ```typescript
 * // Generate new ObjectId
 * const id = new ObjectId();
 *
 * // From hex string
 * const id = new ObjectId('507f1f77bcf86cd799439011');
 *
 * // From buffer
 * const id = new ObjectId(buffer);
 * ```
 */
export class ObjectId {
  /** Internal buffer storing the 12 bytes */
  private readonly _buffer: Uint8Array;

  /**
   * Create a new ObjectId
   *
   * @param id - Optional input: hex string (24 chars), Uint8Array/Buffer (12 bytes), or another ObjectId
   * @throws Error if input is invalid
   */
  constructor(id?: string | Uint8Array | ObjectId) {
    if (id === undefined || id === null) {
      this._buffer = ObjectId.generate();
    } else if (typeof id === 'string') {
      if (!ObjectId.isValid(id)) {
        throw new Error(`Invalid ObjectId string: ${id}`);
      }
      this._buffer = hexToBytes(id.toLowerCase());
    } else if (id instanceof ObjectId) {
      // Copy buffer for immutability
      this._buffer = new Uint8Array(id._buffer);
    } else if (id instanceof Uint8Array) {
      if (id.length !== OBJECT_ID_BYTE_LENGTH) {
        throw new Error(`ObjectId must be ${OBJECT_ID_BYTE_LENGTH} bytes`);
      }
      // Copy buffer for immutability
      this._buffer = new Uint8Array(id);
    } else {
      throw new Error('Invalid ObjectId input');
    }
  }

  /**
   * Generate a new 12-byte ObjectId buffer
   *
   * @param time - Optional timestamp in seconds since Unix epoch (defaults to now)
   * @returns New Uint8Array containing ObjectId bytes
   */
  static generate(time?: number): Uint8Array {
    const buffer = new Uint8Array(OBJECT_ID_BYTE_LENGTH);
    const timestamp = time !== undefined ? Math.floor(time) : Math.floor(Date.now() / 1000);

    // Bytes 0-3: timestamp (big-endian)
    writeUInt32BE(buffer, timestamp, 0);

    // Bytes 4-8: random value (process-unique)
    buffer.set(processRandomBytes, 4);

    // Bytes 9-11: counter (big-endian, with wraparound)
    globalCounter = (globalCounter + 1) % 0xffffff;
    writeUInt24BE(buffer, globalCounter, 9);

    return buffer;
  }

  /**
   * Check if a value is a valid ObjectId or can be converted to one
   *
   * @param id - Value to check (string, Uint8Array, ObjectId, etc.)
   * @returns true if valid
   */
  static isValid(id: unknown): boolean {
    if (id === null || id === undefined) {
      return false;
    }
    if (id instanceof ObjectId) {
      return true;
    }
    if (typeof id === 'string') {
      return id.length === HEX_STRING_LENGTH && /^[0-9a-fA-F]+$/.test(id);
    }
    if (id instanceof Uint8Array) {
      return id.length === OBJECT_ID_BYTE_LENGTH;
    }
    return false;
  }

  /**
   * Create an ObjectId from a hex string
   *
   * @param hex - 24-character hex string
   * @throws Error if hex string is invalid
   */
  static createFromHexString(hex: string): ObjectId {
    return new ObjectId(hex);
  }

  /**
   * Create an ObjectId with a specific timestamp
   * The random and counter portions will be zeros
   *
   * @param time - Timestamp in seconds since Unix epoch
   */
  static createFromTime(time: number): ObjectId {
    const buffer = new Uint8Array(OBJECT_ID_BYTE_LENGTH);
    writeUInt32BE(buffer, Math.floor(time), 0);
    // Remaining bytes are already zeros
    return new ObjectId(buffer);
  }

  /**
   * Create an ObjectId from Extended JSON representation
   *
   * @param doc - Object with $oid property
   */
  static fromExtendedJSON(doc: { $oid: string }): ObjectId {
    return new ObjectId(doc.$oid);
  }

  /**
   * Get the timestamp portion as a Date
   */
  getTimestamp(): Date {
    return new Date(extractTimestamp(this._buffer) * 1000);
  }

  /**
   * Get the timestamp as seconds since Unix epoch
   * @deprecated Use getTimestamp() instead
   */
  get generationTime(): number {
    return extractTimestamp(this._buffer);
  }

  /**
   * Get a copy of the raw 12 bytes
   * Returns a copy to maintain immutability
   */
  get id(): Uint8Array {
    return new Uint8Array(this._buffer);
  }

  /**
   * Convert to lowercase 24-character hex string
   */
  toHexString(): string {
    return bytesToHex(this._buffer);
  }

  /**
   * Convert to string (same as toHexString)
   */
  toString(): string {
    return this.toHexString();
  }

  /**
   * Convert to JSON representation (hex string)
   */
  toJSON(): string {
    return this.toHexString();
  }

  /**
   * Convert to Extended JSON format
   */
  toExtendedJSON(): { $oid: string } {
    return { $oid: this.toHexString() };
  }

  /**
   * Check equality with another ObjectId or hex string
   *
   * @param other - ObjectId, hex string, or other value to compare
   * @returns true if equal
   */
  equals(other: ObjectId | string | null | undefined): boolean {
    if (other === null || other === undefined) {
      return false;
    }
    if (typeof other === 'string') {
      if (!ObjectId.isValid(other)) {
        return false;
      }
      return this.toHexString() === other.toLowerCase();
    }
    if (other instanceof ObjectId) {
      return this.toHexString() === other.toHexString();
    }
    return false;
  }

  /**
   * Custom inspect output for Node.js console.log
   */
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `new ObjectId("${this.toHexString()}")`;
  }
}
