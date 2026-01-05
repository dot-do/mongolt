/**
 * Array Query Operators Tests ($all, $elemMatch, $size)
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Array Query Operators', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  describe('$all operator', () => {
    test('matches arrays containing all specified values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', tags: ['red', 'blue', 'green'] },
        { name: 'b', tags: ['red', 'blue'] },
        { name: 'c', tags: ['red', 'green'] },
        { name: 'd', tags: ['blue'] },
      ]);

      const docs = await collection.find({ tags: { $all: ['red', 'blue'] } }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'b')).toBe(true);
    });

    test('matches single element in $all', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', tags: ['red', 'blue'] },
        { name: 'b', tags: ['green'] },
      ]);

      const docs = await collection.find({ tags: { $all: ['red'] } }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0].name).toBe('a');
    });

    test('returns empty for non-matching $all', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', tags: ['red', 'blue'] },
        { name: 'b', tags: ['green'] },
      ]);

      const docs = await collection.find({ tags: { $all: ['red', 'green'] } }).toArray();

      expect(docs.length).toBe(0);
    });

    test('$all with numbers', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', scores: [1, 2, 3, 4] },
        { name: 'b', scores: [1, 2] },
        { name: 'c', scores: [3, 4, 5] },
      ]);

      const docs = await collection.find({ scores: { $all: [1, 2] } }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'b')).toBe(true);
    });
  });

  describe('$size operator', () => {
    test('matches arrays with exact size', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', tags: ['x', 'y', 'z'] },
        { name: 'b', tags: ['x', 'y'] },
        { name: 'c', tags: ['x'] },
        { name: 'd', tags: [] },
      ]);

      const docs = await collection.find({ tags: { $size: 2 } }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0].name).toBe('b');
    });

    test('matches empty arrays with $size: 0', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', tags: [] },
        { name: 'b', tags: ['x'] },
      ]);

      const docs = await collection.find({ tags: { $size: 0 } }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0].name).toBe('a');
    });

    test('$size with larger arrays', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', items: [1, 2, 3, 4, 5] },
        { name: 'b', items: [1, 2, 3, 4, 5, 6] },
        { name: 'c', items: [1, 2, 3, 4, 5] },
      ]);

      const docs = await collection.find({ items: { $size: 5 } }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'c')).toBe(true);
    });
  });

  describe('$elemMatch operator', () => {
    test('matches array elements with comparison operators', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', scores: [50, 75, 90] },
        { name: 'b', scores: [60, 70, 80] },
        { name: 'c', scores: [90, 95, 100] },
      ]);

      // Find documents where at least one score is > 80 AND < 95
      const docs = await collection.find({
        scores: { $elemMatch: { $gt: 80, $lt: 95 } }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // Has 90
      expect(docs.some(d => d.name === 'c')).toBe(true); // Has 90
    });

    test('$elemMatch with object array elements', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'order1', items: [{ product: 'A', qty: 5 }, { product: 'B', qty: 10 }] },
        { name: 'order2', items: [{ product: 'A', qty: 15 }, { product: 'C', qty: 2 }] },
        { name: 'order3', items: [{ product: 'B', qty: 3 }, { product: 'C', qty: 1 }] },
      ]);

      // Find orders with an item that is product A with qty > 10
      const docs = await collection.find({
        items: { $elemMatch: { product: 'A', qty: { $gt: 10 } } }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0].name).toBe('order2');
    });

    test('$elemMatch with $gte and $lte', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', values: [1, 5, 10] },
        { name: 'b', values: [2, 3, 4] },
        { name: 'c', values: [6, 7, 8] },
      ]);

      // Find documents where at least one value is >= 5 AND <= 7
      const docs = await collection.find({
        values: { $elemMatch: { $gte: 5, $lte: 7 } }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // Has 5
      expect(docs.some(d => d.name === 'c')).toBe(true); // Has 6, 7
    });
  });

  describe('Combined array operators', () => {
    test('$all and $size together', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', tags: ['x', 'y'] },
        { name: 'b', tags: ['x', 'y', 'z'] },
        { name: 'c', tags: ['x'] },
      ]);

      // Has both x and y AND exactly 2 elements
      const docs = await collection.find({
        tags: { $all: ['x', 'y'], $size: 2 }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0].name).toBe('a');
    });
  });
});
