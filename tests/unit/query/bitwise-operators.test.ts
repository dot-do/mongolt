/**
 * Bitwise Query Operators Tests ($bitsAllSet, $bitsAllClear, $bitsAnySet, $bitsAnyClear)
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Bitwise Query Operators', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  describe('$bitsAllSet operator', () => {
    test('matches documents where all specified bit positions are set (position array)', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      // Insert documents with various flag values
      // Binary: 34 = 100010 (bits 1 and 5 set)
      // Binary: 38 = 100110 (bits 1, 2, and 5 set)
      // Binary: 2 = 000010 (bit 1 set)
      // Binary: 32 = 100000 (bit 5 set)
      await collection.insertMany([
        { name: 'a', flags: 34 },  // 100010 - bits 1,5 set
        { name: 'b', flags: 38 },  // 100110 - bits 1,2,5 set
        { name: 'c', flags: 2 },   // 000010 - bit 1 set only
        { name: 'd', flags: 32 },  // 100000 - bit 5 set only
        { name: 'e', flags: 0 },   // 000000 - no bits set
      ]);

      // Find documents where bits 1 and 5 are both set
      const docs = await collection.find({ flags: { $bitsAllSet: [1, 5] } }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 34 has bits 1,5
      expect(docs.some(d => d.name === 'b')).toBe(true); // 38 has bits 1,2,5
    });

    test('matches documents where all specified bit positions are set (bitmask)', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 34 },  // 100010 - bits 1,5 set
        { name: 'b', flags: 38 },  // 100110 - bits 1,2,5 set
        { name: 'c', flags: 2 },   // 000010 - bit 1 set only
        { name: 'd', flags: 32 },  // 100000 - bit 5 set only
      ]);

      // Find documents where bits 1 and 5 are both set (bitmask 34 = 2^1 + 2^5)
      const docs = await collection.find({ flags: { $bitsAllSet: 34 } }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'b')).toBe(true);
    });

    test('single bit position', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 1 },   // 001 - bit 0 set
        { name: 'b', flags: 2 },   // 010 - bit 1 set
        { name: 'c', flags: 3 },   // 011 - bits 0,1 set
        { name: 'd', flags: 4 },   // 100 - bit 2 set
      ]);

      // Find documents where bit 1 is set
      const docs = await collection.find({ flags: { $bitsAllSet: [1] } }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'b')).toBe(true); // 2 has bit 1
      expect(docs.some(d => d.name === 'c')).toBe(true); // 3 has bits 0,1
    });
  });

  describe('$bitsAllClear operator', () => {
    test('matches documents where all specified bit positions are clear', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 34 },  // 100010 - bits 1,5 set (2,3 clear)
        { name: 'b', flags: 0 },   // 000000 - all clear
        { name: 'c', flags: 1 },   // 000001 - bit 0 set (1,5 clear)
        { name: 'd', flags: 4 },   // 000100 - bit 2 set (1,5 clear)
        { name: 'e', flags: 2 },   // 000010 - bit 1 set (5 clear, 1 NOT clear)
      ]);

      // Find documents where bits 1 and 5 are both clear
      const docs = await collection.find({ flags: { $bitsAllClear: [1, 5] } }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'b')).toBe(true); // 0 - all clear
      expect(docs.some(d => d.name === 'c')).toBe(true); // 1 - bits 1,5 clear
      expect(docs.some(d => d.name === 'd')).toBe(true); // 4 - bits 1,5 clear
    });

    test('with bitmask number', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 1 },   // bit 0 set
        { name: 'c', flags: 4 },   // bit 2 set
        { name: 'd', flags: 5 },   // bits 0,2 set
      ]);

      // Find documents where bits 0 and 2 are both clear (bitmask 5)
      const docs = await collection.find({ flags: { $bitsAllClear: 5 } }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a'); // Only 0 has both bits clear
    });
  });

  describe('$bitsAnySet operator', () => {
    test('matches documents where any specified bit position is set', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },   // 000000 - no bits set
        { name: 'b', flags: 2 },   // 000010 - bit 1 set
        { name: 'c', flags: 32 },  // 100000 - bit 5 set
        { name: 'd', flags: 34 },  // 100010 - bits 1,5 set
        { name: 'e', flags: 4 },   // 000100 - bit 2 set (not 1 or 5)
      ]);

      // Find documents where bit 1 OR bit 5 is set
      const docs = await collection.find({ flags: { $bitsAnySet: [1, 5] } }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'b')).toBe(true); // bit 1 set
      expect(docs.some(d => d.name === 'c')).toBe(true); // bit 5 set
      expect(docs.some(d => d.name === 'd')).toBe(true); // bits 1,5 set
    });

    test('with bitmask number', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 1 },
        { name: 'c', flags: 2 },
        { name: 'd', flags: 3 },
        { name: 'e', flags: 4 },
      ]);

      // Find documents where bit 0 OR bit 1 is set (bitmask 3)
      const docs = await collection.find({ flags: { $bitsAnySet: 3 } }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'b')).toBe(true); // 1 - bit 0 set
      expect(docs.some(d => d.name === 'c')).toBe(true); // 2 - bit 1 set
      expect(docs.some(d => d.name === 'd')).toBe(true); // 3 - bits 0,1 set
    });
  });

  describe('$bitsAnyClear operator', () => {
    test('matches documents where any specified bit position is clear', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },   // 000000 - all bits clear
        { name: 'b', flags: 2 },   // 000010 - bit 1 set, 5 clear
        { name: 'c', flags: 32 },  // 100000 - bit 5 set, 1 clear
        { name: 'd', flags: 34 },  // 100010 - bits 1,5 both set
      ]);

      // Find documents where bit 1 OR bit 5 is clear
      const docs = await collection.find({ flags: { $bitsAnyClear: [1, 5] } }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'a')).toBe(true); // both clear
      expect(docs.some(d => d.name === 'b')).toBe(true); // bit 5 clear
      expect(docs.some(d => d.name === 'c')).toBe(true); // bit 1 clear
      // d (34) should NOT match because both bits 1 and 5 are set
    });

    test('with bitmask number', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 7 },   // 111 - all bits 0,1,2 set
        { name: 'b', flags: 6 },   // 110 - bits 1,2 set (bit 0 clear)
        { name: 'c', flags: 5 },   // 101 - bits 0,2 set (bit 1 clear)
        { name: 'd', flags: 3 },   // 011 - bits 0,1 set (bit 2 clear)
      ]);

      // Find documents where any of bits 0,1,2 are clear (bitmask 7)
      const docs = await collection.find({ flags: { $bitsAnyClear: 7 } }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'b')).toBe(true); // bit 0 clear
      expect(docs.some(d => d.name === 'c')).toBe(true); // bit 1 clear
      expect(docs.some(d => d.name === 'd')).toBe(true); // bit 2 clear
      // a (7) should NOT match because all bits are set
    });
  });

  describe('Combined with other operators', () => {
    test('bitwise combined with comparison operators', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 7, status: 'active' },
        { name: 'b', flags: 3, status: 'active' },
        { name: 'c', flags: 7, status: 'inactive' },
        { name: 'd', flags: 1, status: 'active' },
      ]);

      // Find active documents where bits 0 and 1 are set
      const docs = await collection.find({
        flags: { $bitsAllSet: [0, 1] },
        status: 'active'
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'b')).toBe(true);
    });

    test('bitwise combined with $gt', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 34, value: 100 },
        { name: 'b', flags: 34, value: 50 },
        { name: 'c', flags: 2, value: 100 },
        { name: 'd', flags: 32, value: 100 },
      ]);

      // Find documents with bits 1,5 set AND value > 75
      const docs = await collection.find({
        flags: { $bitsAllSet: [1, 5] },
        value: { $gt: 75 }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });

    test('bitwise with $or logical operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 1 },   // bit 0
        { name: 'b', flags: 2 },   // bit 1
        { name: 'c', flags: 4 },   // bit 2
        { name: 'd', flags: 8 },   // bit 3
      ]);

      // Find documents where bit 0 is set OR bit 2 is set
      const docs = await collection.find({
        $or: [
          { flags: { $bitsAllSet: [0] } },
          { flags: { $bitsAllSet: [2] } }
        ]
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'c')).toBe(true);
    });

    test('bitwise with $and logical operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', readPerm: 4, writePerm: 2 },   // read bit 2, write bit 1
        { name: 'b', readPerm: 4, writePerm: 0 },   // read bit 2, no write
        { name: 'c', readPerm: 0, writePerm: 2 },   // no read, write bit 1
        { name: 'd', readPerm: 0, writePerm: 0 },   // no permissions
      ]);

      // Find documents with read permission (bit 2) AND write permission (bit 1)
      const docs = await collection.find({
        $and: [
          { readPerm: { $bitsAllSet: [2] } },
          { writePerm: { $bitsAllSet: [1] } }
        ]
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });
  });

  describe('Edge cases', () => {
    test('bitmask of 0 with $bitsAllSet matches all documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 1 },
        { name: 'c', flags: 255 },
      ]);

      // $bitsAllSet with mask 0 - (value & 0) = 0 for all values
      const docs = await collection.find({ flags: { $bitsAllSet: 0 } }).toArray();

      expect(docs.length).toBe(3);
    });

    test('bitmask of 0 with $bitsAllClear matches all documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 1 },
        { name: 'c', flags: 255 },
      ]);

      // $bitsAllClear with mask 0 - (value & 0) = 0 for all values
      const docs = await collection.find({ flags: { $bitsAllClear: 0 } }).toArray();

      expect(docs.length).toBe(3);
    });

    test('bitmask of 0 with $bitsAnySet matches no documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 1 },
        { name: 'c', flags: 255 },
      ]);

      // $bitsAnySet with mask 0 - (value & 0) != 0 is always false
      const docs = await collection.find({ flags: { $bitsAnySet: 0 } }).toArray();

      expect(docs.length).toBe(0);
    });

    test('bitmask of 0 with $bitsAnyClear matches no documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 1 },
        { name: 'c', flags: 255 },
      ]);

      // $bitsAnyClear with mask 0 - (value & 0) != 0 is always false
      const docs = await collection.find({ flags: { $bitsAnyClear: 0 } }).toArray();

      expect(docs.length).toBe(0);
    });

    test('large bitmask values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      // Test with larger values
      const largeValue = (1 << 20) | (1 << 10) | (1 << 5); // bits 5, 10, 20

      await collection.insertMany([
        { name: 'a', flags: largeValue },
        { name: 'b', flags: (1 << 20) | (1 << 10) },  // missing bit 5
        { name: 'c', flags: (1 << 5) },                // only bit 5
      ]);

      // Find documents with bits 5, 10, and 20 all set
      const docs = await collection.find({
        flags: { $bitsAllSet: [5, 10, 20] }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });

    test('empty positions array with $bitsAllSet matches all', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', flags: 0 },
        { name: 'b', flags: 255 },
      ]);

      // Empty array converts to mask 0
      const docs = await collection.find({ flags: { $bitsAllSet: [] } }).toArray();

      expect(docs.length).toBe(2);
    });

    test('nested field with bitwise operators', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', permissions: { flags: 7 } },
        { name: 'b', permissions: { flags: 3 } },
        { name: 'c', permissions: { flags: 1 } },
      ]);

      // Find documents where nested flags has bits 0 and 1 set
      const docs = await collection.find({
        'permissions.flags': { $bitsAllSet: [0, 1] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'b')).toBe(true);
    });

    test('position 0 (least significant bit)', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'even', value: 0 },
        { name: 'odd1', value: 1 },
        { name: 'even2', value: 2 },
        { name: 'odd2', value: 3 },
        { name: 'even3', value: 4 },
        { name: 'odd3', value: 5 },
      ]);

      // Bit 0 set means odd number
      const oddDocs = await collection.find({ value: { $bitsAllSet: [0] } }).toArray();

      expect(oddDocs.length).toBe(3);
      expect(oddDocs.every(d => d.value % 2 === 1)).toBe(true);

      // Bit 0 clear means even number
      const evenDocs = await collection.find({ value: { $bitsAllClear: [0] } }).toArray();

      expect(evenDocs.length).toBe(3);
      expect(evenDocs.every(d => d.value % 2 === 0)).toBe(true);
    });
  });

  describe('Multiple bitwise operators on same field', () => {
    test('$bitsAllSet combined with $bitsAllClear on same field', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      // Looking for values where bits 0,1 are set AND bits 2,3 are clear
      // Value 3 (011) has bits 0,1 set and bits 2,3 clear
      await collection.insertMany([
        { name: 'a', flags: 3 },   // 0011 - bits 0,1 set, bits 2,3 clear
        { name: 'b', flags: 7 },   // 0111 - bits 0,1,2 set
        { name: 'c', flags: 1 },   // 0001 - only bit 0 set
        { name: 'd', flags: 15 },  // 1111 - all bits set
      ]);

      const docs = await collection.find({
        flags: {
          $bitsAllSet: [0, 1],
          $bitsAllClear: [2, 3]
        }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });
  });
});
