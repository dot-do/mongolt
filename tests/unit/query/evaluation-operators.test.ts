/**
 * Evaluation Query Operators Tests ($mod)
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Evaluation Query Operators', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  describe('$mod operator', () => {
    test('finds documents where field is divisible by N (remainder 0)', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', qty: 4 },
        { name: 'b', qty: 8 },
        { name: 'c', qty: 10 },
        { name: 'd', qty: 12 },
        { name: 'e', qty: 5 },
      ]);

      // Find documents where qty is divisible by 4 (remainder 0)
      const docs = await collection.find({ qty: { $mod: [4, 0] } }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 4 % 4 = 0
      expect(docs.some(d => d.name === 'b')).toBe(true); // 8 % 4 = 0
      expect(docs.some(d => d.name === 'd')).toBe(true); // 12 % 4 = 0
    });

    test('finds documents with specific remainder', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', value: 1 },
        { name: 'b', value: 4 },
        { name: 'c', value: 7 },
        { name: 'd', value: 10 },
        { name: 'e', value: 13 },
      ]);

      // Find documents where value % 3 = 1
      // 1 % 3 = 1, 4 % 3 = 1, 7 % 3 = 1, 10 % 3 = 1, 13 % 3 = 1 (all match!)
      const docs = await collection.find({ value: { $mod: [3, 1] } }).toArray();

      expect(docs.length).toBe(5);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 1 % 3 = 1
      expect(docs.some(d => d.name === 'b')).toBe(true); // 4 % 3 = 1
      expect(docs.some(d => d.name === 'c')).toBe(true); // 7 % 3 = 1
      expect(docs.some(d => d.name === 'd')).toBe(true); // 10 % 3 = 1
      expect(docs.some(d => d.name === 'e')).toBe(true); // 13 % 3 = 1
    });

    test('$mod with negative numbers', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', num: -4 },
        { name: 'b', num: -2 },
        { name: 'c', num: 0 },
        { name: 'd', num: 2 },
        { name: 'e', num: 4 },
      ]);

      // Find documents where num % 2 = 0 (even numbers)
      const docs = await collection.find({ num: { $mod: [2, 0] } }).toArray();

      expect(docs.length).toBe(5); // All are even
    });

    test('$mod combined with other operators', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', qty: 10, status: 'active' },
        { name: 'b', qty: 15, status: 'active' },
        { name: 'c', qty: 20, status: 'inactive' },
        { name: 'd', qty: 25, status: 'active' },
      ]);

      // Find documents where qty is divisible by 5 AND qty > 10
      const docs = await collection.find({
        qty: { $mod: [5, 0], $gt: 10 }
      }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'b')).toBe(true); // 15 % 5 = 0, 15 > 10
      expect(docs.some(d => d.name === 'c')).toBe(true); // 20 % 5 = 0, 20 > 10
      expect(docs.some(d => d.name === 'd')).toBe(true); // 25 % 5 = 0, 25 > 10
    });

    test('$mod on nested field', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', stats: { count: 10 } },
        { name: 'b', stats: { count: 15 } },
        { name: 'c', stats: { count: 20 } },
        { name: 'd', stats: { count: 25 } },
      ]);

      // Find documents where stats.count % 10 = 0
      const docs = await collection.find({
        'stats.count': { $mod: [10, 0] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 10 % 10 = 0
      expect(docs.some(d => d.name === 'c')).toBe(true); // 20 % 10 = 0
    });

    test('$mod with divisor 2 (find even/odd)', async () => {
      const db = client.db('testdb');
      const collection = db.collection('numbers');

      await collection.insertMany([
        { value: 1 },
        { value: 2 },
        { value: 3 },
        { value: 4 },
        { value: 5 },
        { value: 6 },
      ]);

      // Find odd numbers (value % 2 = 1)
      const oddDocs = await collection.find({ value: { $mod: [2, 1] } }).toArray();
      expect(oddDocs.length).toBe(3);
      expect(oddDocs.map(d => d.value).sort()).toEqual([1, 3, 5]);

      // Find even numbers (value % 2 = 0)
      const evenDocs = await collection.find({ value: { $mod: [2, 0] } }).toArray();
      expect(evenDocs.length).toBe(3);
      expect(evenDocs.map(d => d.value).sort()).toEqual([2, 4, 6]);
    });

    test('$mod with divisor 3', async () => {
      const db = client.db('testdb');
      const collection = db.collection('numbers');

      await collection.insertMany([
        { value: 0 },
        { value: 1 },
        { value: 2 },
        { value: 3 },
        { value: 4 },
        { value: 5 },
        { value: 6 },
        { value: 7 },
        { value: 8 },
        { value: 9 },
      ]);

      // Find numbers divisible by 3
      const docs = await collection.find({ value: { $mod: [3, 0] } }).toArray();
      expect(docs.length).toBe(4);
      expect(docs.map(d => d.value).sort((a, b) => a - b)).toEqual([0, 3, 6, 9]);
    });

    test('$mod with divisor 5', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { qty: 5 },
        { qty: 10 },
        { qty: 12 },
        { qty: 15 },
        { qty: 17 },
        { qty: 20 },
      ]);

      // Find quantities divisible by 5
      const docs = await collection.find({ qty: { $mod: [5, 0] } }).toArray();
      expect(docs.length).toBe(4);
      expect(docs.map(d => d.qty).sort((a, b) => a - b)).toEqual([5, 10, 15, 20]);
    });

    test('$mod with divisor 10', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { price: 10 },
        { price: 15 },
        { price: 20 },
        { price: 25 },
        { price: 30 },
        { price: 100 },
      ]);

      // Find prices divisible by 10
      const docs = await collection.find({ price: { $mod: [10, 0] } }).toArray();
      expect(docs.length).toBe(4);
      expect(docs.map(d => d.price).sort((a, b) => a - b)).toEqual([10, 20, 30, 100]);
    });

    test('$mod with $and logical operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 6, y: 10 },
        { name: 'b', x: 12, y: 15 },
        { name: 'c', x: 9, y: 20 },
        { name: 'd', x: 18, y: 25 },
      ]);

      // Find documents where x % 3 = 0 AND y % 5 = 0
      // a: x=6 (6%3=0), y=10 (10%5=0) - matches
      // b: x=12 (12%3=0), y=15 (15%5=0) - matches
      // c: x=9 (9%3=0), y=20 (20%5=0) - matches
      // d: x=18 (18%3=0), y=25 (25%5=0) - matches
      const docs = await collection.find({
        $and: [
          { x: { $mod: [3, 0] } },
          { y: { $mod: [5, 0] } }
        ]
      }).toArray();

      expect(docs.length).toBe(4);
      expect(docs.some(d => d.name === 'a')).toBe(true); // x=6 % 3=0, y=10 % 5=0
      expect(docs.some(d => d.name === 'b')).toBe(true); // x=12 % 3=0, y=15 % 5=0
      expect(docs.some(d => d.name === 'c')).toBe(true); // x=9 % 3=0, y=20 % 5=0
      expect(docs.some(d => d.name === 'd')).toBe(true); // x=18 % 3=0, y=25 % 5=0
    });

    test('$mod with $or logical operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', value: 4 },
        { name: 'b', value: 5 },
        { name: 'c', value: 6 },
        { name: 'd', value: 7 },
      ]);

      // Find documents where value is divisible by 2 OR divisible by 5
      const docs = await collection.find({
        $or: [
          { value: { $mod: [2, 0] } },
          { value: { $mod: [5, 0] } }
        ]
      }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 4 % 2 = 0
      expect(docs.some(d => d.name === 'b')).toBe(true); // 5 % 5 = 0
      expect(docs.some(d => d.name === 'c')).toBe(true); // 6 % 2 = 0
    });

    test('$mod returns no results when no matches', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { value: 1 },
        { value: 2 },
        { value: 4 },
        { value: 5 },
      ]);

      // Find documents where value % 3 = 0 (none exist)
      const docs = await collection.find({ value: { $mod: [3, 0] } }).toArray();
      expect(docs.length).toBe(0);
    });

    test('$mod with remainder 2', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { n: 2 },
        { n: 5 },
        { n: 8 },
        { n: 11 },
        { n: 14 },
      ]);

      // Find documents where n % 3 = 2
      // 2 % 3 = 2, 5 % 3 = 2, 8 % 3 = 2, 11 % 3 = 2, 14 % 3 = 2 (all match!)
      const docs = await collection.find({ n: { $mod: [3, 2] } }).toArray();
      expect(docs.length).toBe(5);
      expect(docs.map(d => d.n).sort((a, b) => a - b)).toEqual([2, 5, 8, 11, 14]);
    });
  });
});
