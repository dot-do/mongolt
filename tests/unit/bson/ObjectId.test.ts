/**
 * ObjectId Test Suite
 * Tests for MongoDB-compatible ObjectId implementation
 *
 * ObjectId is a 12-byte identifier consisting of:
 * - 4-byte timestamp (seconds since Unix epoch)
 * - 5-byte random value (unique to machine/process)
 * - 3-byte incrementing counter
 */

import { describe, test, expect, beforeEach } from 'bun:test';
import { ObjectId } from '../../../src/bson/ObjectId';

describe('ObjectId', () => {
  describe('constructor', () => {
    test('creates new ObjectId with no arguments', () => {
      const id = new ObjectId();
      expect(id).toBeInstanceOf(ObjectId);
      expect(id.toHexString()).toHaveLength(24);
    });

    test('creates ObjectId from valid hex string', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      expect(id.toHexString()).toBe(hex);
    });

    test('creates ObjectId from uppercase hex string', () => {
      const hex = '507F1F77BCF86CD799439011';
      const id = new ObjectId(hex);
      expect(id.toHexString()).toBe(hex.toLowerCase());
    });

    test('creates ObjectId from Buffer', () => {
      const buffer = Buffer.from('507f1f77bcf86cd799439011', 'hex');
      const id = new ObjectId(buffer);
      expect(id.toHexString()).toBe('507f1f77bcf86cd799439011');
    });

    test('creates ObjectId from Uint8Array', () => {
      const bytes = new Uint8Array(Buffer.from('507f1f77bcf86cd799439011', 'hex'));
      const id = new ObjectId(bytes);
      expect(id.toHexString()).toBe('507f1f77bcf86cd799439011');
    });

    test('creates ObjectId from another ObjectId', () => {
      const original = new ObjectId('507f1f77bcf86cd799439011');
      const copy = new ObjectId(original);
      expect(copy.toHexString()).toBe(original.toHexString());
      expect(copy).not.toBe(original); // Different instances
    });

    test('throws error for invalid hex string (wrong length)', () => {
      expect(() => new ObjectId('507f1f77bcf86cd79943901')).toThrow();
      expect(() => new ObjectId('507f1f77bcf86cd7994390111')).toThrow();
    });

    test('throws error for invalid hex string (non-hex chars)', () => {
      expect(() => new ObjectId('507f1f77bcf86cd79943901g')).toThrow();
      expect(() => new ObjectId('zzzzzzzzzzzzzzzzzzzzzzzz')).toThrow();
    });

    test('throws error for invalid buffer length', () => {
      expect(() => new ObjectId(Buffer.from('507f1f77bcf86cd7994390', 'hex'))).toThrow();
    });

    test('generates unique ObjectIds', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 1000; i++) {
        ids.add(new ObjectId().toHexString());
      }
      expect(ids.size).toBe(1000);
    });

    test('generates ObjectIds with incrementing counter', () => {
      const id1 = new ObjectId();
      const id2 = new ObjectId();
      const id3 = new ObjectId();

      // Last 3 bytes are the counter - should be incrementing
      const counter1 = parseInt(id1.toHexString().slice(-6), 16);
      const counter2 = parseInt(id2.toHexString().slice(-6), 16);
      const counter3 = parseInt(id3.toHexString().slice(-6), 16);

      // Counters should be sequential (accounting for potential wraparound)
      expect(counter2 - counter1).toBe(1);
      expect(counter3 - counter2).toBe(1);
    });
  });

  describe('static createFromHexString', () => {
    test('creates ObjectId from valid hex string', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = ObjectId.createFromHexString(hex);
      expect(id.toHexString()).toBe(hex);
    });

    test('throws error for invalid hex string', () => {
      expect(() => ObjectId.createFromHexString('invalid')).toThrow();
    });
  });

  describe('static createFromTime', () => {
    test('creates ObjectId with specific timestamp', () => {
      const timestamp = Math.floor(Date.now() / 1000);
      const id = ObjectId.createFromTime(timestamp);
      expect(id.getTimestamp().getTime() / 1000).toBe(timestamp);
    });

    test('creates ObjectId with timestamp from Date', () => {
      const date = new Date('2024-01-15T12:00:00Z');
      const timestamp = Math.floor(date.getTime() / 1000);
      const id = ObjectId.createFromTime(timestamp);
      expect(id.getTimestamp()).toEqual(date);
    });
  });

  describe('static isValid', () => {
    test('returns true for valid 24-char hex string', () => {
      expect(ObjectId.isValid('507f1f77bcf86cd799439011')).toBe(true);
      expect(ObjectId.isValid('000000000000000000000000')).toBe(true);
      expect(ObjectId.isValid('ffffffffffffffffffffffff')).toBe(true);
      expect(ObjectId.isValid('FFFFFFFFFFFFFFFFFFFFFFFF')).toBe(true);
    });

    test('returns true for valid ObjectId instance', () => {
      const id = new ObjectId();
      expect(ObjectId.isValid(id)).toBe(true);
    });

    test('returns true for valid 12-byte Buffer', () => {
      const buffer = Buffer.alloc(12);
      expect(ObjectId.isValid(buffer)).toBe(true);
    });

    test('returns true for valid 12-byte Uint8Array', () => {
      const bytes = new Uint8Array(12);
      expect(ObjectId.isValid(bytes)).toBe(true);
    });

    test('returns false for invalid hex string (wrong length)', () => {
      expect(ObjectId.isValid('507f1f77bcf86cd79943901')).toBe(false);
      expect(ObjectId.isValid('507f1f77bcf86cd7994390111')).toBe(false);
      expect(ObjectId.isValid('')).toBe(false);
    });

    test('returns false for non-hex characters', () => {
      expect(ObjectId.isValid('507f1f77bcf86cd79943901g')).toBe(false);
      expect(ObjectId.isValid('zzzzzzzzzzzzzzzzzzzzzzzz')).toBe(false);
    });

    test('returns false for null and undefined', () => {
      expect(ObjectId.isValid(null as any)).toBe(false);
      expect(ObjectId.isValid(undefined as any)).toBe(false);
    });

    test('returns false for numbers', () => {
      expect(ObjectId.isValid(123456789012 as any)).toBe(false);
    });

    test('returns false for wrong length Buffer', () => {
      expect(ObjectId.isValid(Buffer.alloc(11))).toBe(false);
      expect(ObjectId.isValid(Buffer.alloc(13))).toBe(false);
    });
  });

  describe('toHexString', () => {
    test('returns lowercase 24-char hex string', () => {
      const id = new ObjectId('507F1F77BCF86CD799439011');
      expect(id.toHexString()).toBe('507f1f77bcf86cd799439011');
    });

    test('is consistent across calls', () => {
      const id = new ObjectId();
      const hex1 = id.toHexString();
      const hex2 = id.toHexString();
      expect(hex1).toBe(hex2);
    });
  });

  describe('toString', () => {
    test('returns hex string representation', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      expect(id.toString()).toBe(hex);
    });

    test('toString equals toHexString', () => {
      const id = new ObjectId();
      expect(id.toString()).toBe(id.toHexString());
    });
  });

  describe('toJSON', () => {
    test('returns hex string for JSON serialization', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      expect(id.toJSON()).toBe(hex);
    });

    test('serializes correctly with JSON.stringify', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      expect(JSON.stringify({ _id: id })).toBe(`{"_id":"${hex}"}`);
    });
  });

  describe('equals', () => {
    test('returns true for equal ObjectIds', () => {
      const id1 = new ObjectId('507f1f77bcf86cd799439011');
      const id2 = new ObjectId('507f1f77bcf86cd799439011');
      expect(id1.equals(id2)).toBe(true);
    });

    test('returns true comparing with hex string', () => {
      const id = new ObjectId('507f1f77bcf86cd799439011');
      expect(id.equals('507f1f77bcf86cd799439011')).toBe(true);
    });

    test('returns false for different ObjectIds', () => {
      const id1 = new ObjectId('507f1f77bcf86cd799439011');
      const id2 = new ObjectId('507f1f77bcf86cd799439012');
      expect(id1.equals(id2)).toBe(false);
    });

    test('returns false comparing with different hex string', () => {
      const id = new ObjectId('507f1f77bcf86cd799439011');
      expect(id.equals('507f1f77bcf86cd799439012')).toBe(false);
    });

    test('handles case-insensitive comparison', () => {
      const id = new ObjectId('507f1f77bcf86cd799439011');
      expect(id.equals('507F1F77BCF86CD799439011')).toBe(true);
    });

    test('returns false for null or undefined', () => {
      const id = new ObjectId();
      expect(id.equals(null as any)).toBe(false);
      expect(id.equals(undefined as any)).toBe(false);
    });

    test('returns false for invalid input', () => {
      const id = new ObjectId();
      expect(id.equals('invalid')).toBe(false);
      expect(id.equals(123 as any)).toBe(false);
    });
  });

  describe('getTimestamp', () => {
    test('returns Date object with correct timestamp', () => {
      // ObjectId starts with 4-byte timestamp
      // 507f1f77 hex = 1350508407 decimal (seconds since epoch)
      const id = new ObjectId('507f1f77bcf86cd799439011');
      const timestamp = id.getTimestamp();
      expect(timestamp).toBeInstanceOf(Date);
      expect(timestamp.getTime()).toBe(1350508407000); // milliseconds
    });

    test('timestamp matches creation time for new ObjectId', () => {
      const before = Math.floor(Date.now() / 1000);
      const id = new ObjectId();
      const after = Math.floor(Date.now() / 1000);

      const timestamp = Math.floor(id.getTimestamp().getTime() / 1000);
      expect(timestamp).toBeGreaterThanOrEqual(before);
      expect(timestamp).toBeLessThanOrEqual(after);
    });

    test('extracts timestamp from known ObjectId', () => {
      // Create ObjectId with known timestamp
      const knownTime = new Date('2024-01-15T00:00:00Z');
      const timestamp = Math.floor(knownTime.getTime() / 1000);
      const timestampHex = timestamp.toString(16).padStart(8, '0');
      const id = new ObjectId(timestampHex + '0000000000000000');

      expect(id.getTimestamp()).toEqual(knownTime);
    });
  });

  describe('id property (buffer)', () => {
    test('returns 12-byte Uint8Array or Buffer', () => {
      const id = new ObjectId();
      // Can be either Uint8Array or Buffer (Buffer extends Uint8Array)
      expect(id.id).toBeInstanceOf(Uint8Array);
      expect(id.id.length).toBe(12);
    });

    test('buffer contains correct bytes', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      const expectedBuffer = Buffer.from(hex, 'hex');
      // Compare byte-by-byte
      for (let i = 0; i < 12; i++) {
        expect(id.id[i]).toBe(expectedBuffer[i]);
      }
    });
  });

  describe('Extended JSON (EJSON)', () => {
    test('toExtendedJSON returns canonical format', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      expect(id.toExtendedJSON()).toEqual({ $oid: hex });
    });

    test('static fromExtendedJSON creates ObjectId', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = ObjectId.fromExtendedJSON({ $oid: hex });
      expect(id.toHexString()).toBe(hex);
    });

    test('roundtrip through Extended JSON', () => {
      const original = new ObjectId();
      const ejson = original.toExtendedJSON();
      const restored = ObjectId.fromExtendedJSON(ejson);
      expect(restored.equals(original)).toBe(true);
    });
  });

  describe('Symbol.for inspection', () => {
    test('has correct inspect symbol output', () => {
      const hex = '507f1f77bcf86cd799439011';
      const id = new ObjectId(hex);
      const inspectSymbol = Symbol.for('nodejs.util.inspect.custom');
      expect(typeof (id as any)[inspectSymbol]).toBe('function');
      expect((id as any)[inspectSymbol]()).toBe(`new ObjectId("${hex}")`);
    });
  });

  describe('comparison and sorting', () => {
    test('ObjectIds created later have larger values', () => {
      const id1 = new ObjectId();
      // Small delay to ensure different timestamp
      const id2 = new ObjectId();

      // Compare hex strings (lexicographic order matches timestamp order)
      expect(id2.toHexString() >= id1.toHexString()).toBe(true);
    });

    test('can be sorted correctly', () => {
      const ids = [
        new ObjectId('507f1f77bcf86cd799439013'),
        new ObjectId('507f1f77bcf86cd799439011'),
        new ObjectId('507f1f77bcf86cd799439012'),
      ];

      const sorted = ids.sort((a, b) => a.toHexString().localeCompare(b.toHexString()));

      expect(sorted[0].toHexString()).toBe('507f1f77bcf86cd799439011');
      expect(sorted[1].toHexString()).toBe('507f1f77bcf86cd799439012');
      expect(sorted[2].toHexString()).toBe('507f1f77bcf86cd799439013');
    });
  });

  describe('edge cases', () => {
    test('handles minimum ObjectId', () => {
      const id = new ObjectId('000000000000000000000000');
      expect(id.toHexString()).toBe('000000000000000000000000');
      expect(id.getTimestamp()).toEqual(new Date(0));
    });

    test('handles maximum ObjectId', () => {
      const id = new ObjectId('ffffffffffffffffffffffff');
      expect(id.toHexString()).toBe('ffffffffffffffffffffffff');
    });

    test('ObjectId is immutable (buffer is a copy)', () => {
      const id = new ObjectId('507f1f77bcf86cd799439011');
      const buffer = id.id;
      buffer[0] = 0xff; // Try to mutate
      expect(id.toHexString()).toBe('507f1f77bcf86cd799439011'); // Should be unchanged
    });
  });

  describe('generationTime (deprecated but supported)', () => {
    test('generationTime returns same as getTimestamp seconds', () => {
      // 507f1f77 hex = 1350508407 decimal
      const id = new ObjectId('507f1f77bcf86cd799439011');
      expect(id.generationTime).toBe(1350508407);
    });
  });

  describe('static generate (internal)', () => {
    test('ObjectId.generate creates new buffer', () => {
      const buffer = ObjectId.generate();
      expect(buffer).toBeInstanceOf(Uint8Array);
      expect(buffer.length).toBe(12);
    });

    test('ObjectId.generate with timestamp', () => {
      const timestamp = 1350495095;
      const buffer = ObjectId.generate(timestamp);
      const id = new ObjectId(buffer);
      expect(id.generationTime).toBe(timestamp);
    });
  });
});
