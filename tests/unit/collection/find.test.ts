/**
 * Tests for Collection find operations (findOne, find)
 *
 * TDD RED Phase: Tests for basic document retrieval
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import { ObjectId } from '../../../src/bson/ObjectId';

describe('Collection Find Operations', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  // ==========================================================================
  // findOne Tests
  // ==========================================================================
  describe('findOne', () => {
    test('should find a document by _id', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const insertResult = await collection.insertOne({ name: 'John', age: 30 });
      const found = await collection.findOne({ _id: insertResult.insertedId });

      expect(found).toBeDefined();
      expect(found?.name).toBe('John');
      expect(found?.age).toBe(30);
    });

    test('should find a document by simple field match', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', age: 30 },
        { name: 'Jane', age: 25 },
        { name: 'Bob', age: 35 },
      ]);

      const found = await collection.findOne({ name: 'Jane' });

      expect(found).toBeDefined();
      expect(found?.name).toBe('Jane');
      expect(found?.age).toBe(25);
    });

    test('should return null when no document matches', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertOne({ name: 'John', age: 30 });

      const found = await collection.findOne({ name: 'NotFound' });

      expect(found).toBeNull();
    });

    test('should return null on empty collection', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const found = await collection.findOne({ name: 'Anyone' });

      expect(found).toBeNull();
    });

    test('should find document with empty filter (any document)', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', age: 30 },
        { name: 'Jane', age: 25 },
      ]);

      const found = await collection.findOne({});

      expect(found).toBeDefined();
      expect(found?.name).toBeDefined();
    });

    test('should find by nested field using dot notation', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', address: { city: 'NYC', zip: '10001' } },
        { name: 'Jane', address: { city: 'LA', zip: '90001' } },
      ]);

      const found = await collection.findOne({ 'address.city': 'LA' });

      expect(found).toBeDefined();
      expect(found?.name).toBe('Jane');
      expect(found?.address.city).toBe('LA');
    });

    test('should find by numeric field', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', score: 85 },
        { name: 'Jane', score: 90 },
        { name: 'Bob', score: 85 },
      ]);

      const found = await collection.findOne({ score: 90 });

      expect(found).toBeDefined();
      expect(found?.name).toBe('Jane');
    });

    test('should find by boolean field', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', active: true },
        { name: 'Jane', active: false },
      ]);

      const found = await collection.findOne({ active: false });

      expect(found).toBeDefined();
      expect(found?.name).toBe('Jane');
    });

    test('should find by multiple field conditions', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', age: 30, role: 'admin' },
        { name: 'Jane', age: 25, role: 'user' },
        { name: 'Bob', age: 30, role: 'user' },
      ]);

      const found = await collection.findOne({ age: 30, role: 'user' });

      expect(found).toBeDefined();
      expect(found?.name).toBe('Bob');
    });
  });

  // ==========================================================================
  // find + toArray Tests
  // ==========================================================================
  describe('find', () => {
    test('should find all documents with empty filter', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', age: 30 },
        { name: 'Jane', age: 25 },
        { name: 'Bob', age: 35 },
      ]);

      const cursor = collection.find({});
      const results = await cursor.toArray();

      expect(results.length).toBe(3);
    });

    test('should find documents matching filter', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', role: 'admin' },
        { name: 'Jane', role: 'user' },
        { name: 'Bob', role: 'user' },
      ]);

      const cursor = collection.find({ role: 'user' });
      const results = await cursor.toArray();

      expect(results.length).toBe(2);
      expect(results.every((r) => r.role === 'user')).toBe(true);
    });

    test('should return empty array when no documents match', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', role: 'admin' },
        { name: 'Jane', role: 'user' },
      ]);

      const cursor = collection.find({ role: 'guest' });
      const results = await cursor.toArray();

      expect(results.length).toBe(0);
    });

    test('should return empty array on empty collection', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const cursor = collection.find({});
      const results = await cursor.toArray();

      expect(results.length).toBe(0);
    });
  });

  // ==========================================================================
  // Cursor Methods Tests
  // ==========================================================================
  describe('cursor methods', () => {
    test('limit() should restrict number of results', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'A', index: 1 },
        { name: 'B', index: 2 },
        { name: 'C', index: 3 },
        { name: 'D', index: 4 },
        { name: 'E', index: 5 },
      ]);

      const cursor = collection.find({}).limit(3);
      const results = await cursor.toArray();

      expect(results.length).toBe(3);
    });

    test('skip() should skip documents', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'A', index: 1 },
        { name: 'B', index: 2 },
        { name: 'C', index: 3 },
        { name: 'D', index: 4 },
        { name: 'E', index: 5 },
      ]);

      const cursor = collection.find({}).skip(2);
      const results = await cursor.toArray();

      expect(results.length).toBe(3);
    });

    test('sort() should order results ascending', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'C', index: 3 },
        { name: 'A', index: 1 },
        { name: 'B', index: 2 },
      ]);

      const cursor = collection.find({}).sort({ index: 1 });
      const results = await cursor.toArray();

      expect(results[0].name).toBe('A');
      expect(results[1].name).toBe('B');
      expect(results[2].name).toBe('C');
    });

    test('sort() should order results descending', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'C', index: 3 },
        { name: 'A', index: 1 },
        { name: 'B', index: 2 },
      ]);

      const cursor = collection.find({}).sort({ index: -1 });
      const results = await cursor.toArray();

      expect(results[0].name).toBe('C');
      expect(results[1].name).toBe('B');
      expect(results[2].name).toBe('A');
    });

    test('skip() + limit() should paginate', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'A', index: 1 },
        { name: 'B', index: 2 },
        { name: 'C', index: 3 },
        { name: 'D', index: 4 },
        { name: 'E', index: 5 },
      ]);

      // Page 2 (items 3-4)
      const cursor = collection.find({}).skip(2).limit(2);
      const results = await cursor.toArray();

      expect(results.length).toBe(2);
    });

    test('sort() + skip() + limit() should work together', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'E', index: 5 },
        { name: 'B', index: 2 },
        { name: 'D', index: 4 },
        { name: 'A', index: 1 },
        { name: 'C', index: 3 },
      ]);

      const cursor = collection.find({}).sort({ index: 1 }).skip(1).limit(2);
      const results = await cursor.toArray();

      expect(results.length).toBe(2);
      expect(results[0].name).toBe('B');
      expect(results[1].name).toBe('C');
    });
  });

  // ==========================================================================
  // Cursor Iteration Tests
  // ==========================================================================
  describe('cursor iteration', () => {
    test('next() should return documents one at a time', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'John', index: 1 },
        { name: 'Jane', index: 2 },
      ]);

      const cursor = collection.find({}).sort({ index: 1 });

      const first = await cursor.next();
      expect(first?.name).toBe('John');

      const second = await cursor.next();
      expect(second?.name).toBe('Jane');

      const third = await cursor.next();
      expect(third).toBeNull();
    });

    test('hasNext() should indicate remaining documents', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertOne({ name: 'John' });

      const cursor = collection.find({});

      expect(await cursor.hasNext()).toBe(true);
      await cursor.next();
      expect(await cursor.hasNext()).toBe(false);
    });

    test('forEach() should iterate all documents', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'A', index: 1 },
        { name: 'B', index: 2 },
        { name: 'C', index: 3 },
      ]);

      const names: string[] = [];
      const cursor = collection.find({});

      await cursor.forEach((doc) => {
        names.push(doc.name);
      });

      expect(names.length).toBe(3);
    });
  });

  // ==========================================================================
  // Document Reconstruction Tests
  // ==========================================================================
  describe('document reconstruction', () => {
    test('_id should be restored as ObjectId', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const insertResult = await collection.insertOne({ name: 'John' });
      const found = await collection.findOne({ _id: insertResult.insertedId });

      expect(found?._id).toBeDefined();
      expect(found?._id instanceof ObjectId).toBe(true);
    });

    test('string _id should remain string', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.insertOne({ _id: 'custom-id', name: 'John' });
      const found = await collection.findOne({ _id: 'custom-id' });

      expect(found?._id).toBe('custom-id');
    });

    test('nested objects should be properly reconstructed', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const doc = {
        name: 'John',
        profile: {
          bio: 'Developer',
          settings: {
            theme: 'dark',
            notifications: true,
          },
        },
      };

      await collection.insertOne(doc);
      const found = await collection.findOne({ name: 'John' });

      expect(found?.profile.bio).toBe('Developer');
      expect(found?.profile.settings.theme).toBe('dark');
      expect(found?.profile.settings.notifications).toBe(true);
    });

    test('arrays should be properly reconstructed', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const doc = {
        name: 'John',
        tags: ['a', 'b', 'c'],
        scores: [1, 2, 3],
      };

      await collection.insertOne(doc);
      const found = await collection.findOne({ name: 'John' });

      expect(Array.isArray(found?.tags)).toBe(true);
      expect(found?.tags).toEqual(['a', 'b', 'c']);
      expect(found?.scores).toEqual([1, 2, 3]);
    });

    test('null values should be preserved', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const doc = { name: 'John', middleName: null };

      await collection.insertOne(doc);
      const found = await collection.findOne({ name: 'John' });

      expect(found?.middleName).toBeNull();
    });
  });
});
