/**
 * Tests for distinct() and estimatedDocumentCount()
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Collection - distinct', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  describe('basic distinct', () => {
    test('returns unique string values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'electronics', name: 'phone' },
        { category: 'electronics', name: 'tablet' },
        { category: 'clothing', name: 'shirt' },
        { category: 'electronics', name: 'laptop' },
        { category: 'food', name: 'apple' },
      ]);

      const categories = await collection.distinct('category');

      expect(categories.length).toBe(3);
      expect(categories).toContain('electronics');
      expect(categories).toContain('clothing');
      expect(categories).toContain('food');
    });

    test('returns unique numeric values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', score: 100 },
        { name: 'b', score: 200 },
        { name: 'c', score: 100 },
        { name: 'd', score: 300 },
        { name: 'e', score: 200 },
      ]);

      const scores = await collection.distinct<number>('score');

      expect(scores.length).toBe(3);
      expect(scores).toContain(100);
      expect(scores).toContain(200);
      expect(scores).toContain(300);
    });

    test('returns empty array for non-existent field', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a' },
        { name: 'b' },
      ]);

      const values = await collection.distinct('nonExistent');

      expect(values).toEqual([]);
    });

    test('returns empty array for empty collection', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const values = await collection.distinct('category');

      expect(values).toEqual([]);
    });
  });

  describe('distinct with filter', () => {
    test('filters documents before getting distinct values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'electronics', status: 'active' },
        { category: 'clothing', status: 'active' },
        { category: 'electronics', status: 'inactive' },
        { category: 'food', status: 'inactive' },
      ]);

      const activeCategories = await collection.distinct('category', { status: 'active' });

      expect(activeCategories.length).toBe(2);
      expect(activeCategories).toContain('electronics');
      expect(activeCategories).toContain('clothing');
      expect(activeCategories).not.toContain('food');
    });

    test('works with complex filters', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'A', price: 50 },
        { category: 'B', price: 150 },
        { category: 'A', price: 200 },
        { category: 'C', price: 75 },
      ]);

      const categories = await collection.distinct('category', { price: { $gt: 100 } });

      expect(categories.length).toBe(2);
      expect(categories).toContain('A');
      expect(categories).toContain('B');
    });
  });

  describe('distinct on _id', () => {
    test('returns unique _id values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { _id: 'id1', name: 'a' },
        { _id: 'id2', name: 'b' },
        { _id: 'id3', name: 'c' },
      ]);

      const ids = await collection.distinct('_id');

      expect(ids.length).toBe(3);
      expect(ids).toContain('id1');
      expect(ids).toContain('id2');
      expect(ids).toContain('id3');
    });
  });

  describe('distinct on nested fields', () => {
    test('returns unique values from nested object', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { user: { role: 'admin' } },
        { user: { role: 'user' } },
        { user: { role: 'admin' } },
        { user: { role: 'guest' } },
      ]);

      const roles = await collection.distinct('user.role');

      expect(roles.length).toBe(3);
      expect(roles).toContain('admin');
      expect(roles).toContain('user');
      expect(roles).toContain('guest');
    });
  });

  describe('distinct with null/undefined values', () => {
    test('excludes documents with null field', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'A' },
        { category: null },
        { category: 'B' },
      ]);

      const categories = await collection.distinct('category');

      expect(categories.length).toBe(2);
      expect(categories).toContain('A');
      expect(categories).toContain('B');
    });

    test('excludes documents with missing field', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'A', name: 'a' },
        { name: 'b' }, // missing category
        { category: 'B', name: 'c' },
      ]);

      const categories = await collection.distinct('category');

      expect(categories.length).toBe(2);
      expect(categories).toContain('A');
      expect(categories).toContain('B');
    });
  });

  describe('distinct with boolean values', () => {
    test('returns unique boolean values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { active: true },
        { active: false },
        { active: true },
        { active: false },
      ]);

      const values = await collection.distinct('active');

      expect(values.length).toBe(2);
      // SQLite stores booleans as 0/1
      expect(values).toContain(0);
      expect(values).toContain(1);
    });
  });
});

describe('Collection - estimatedDocumentCount', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  test('returns 0 for empty collection', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    const count = await collection.estimatedDocumentCount();

    expect(count).toBe(0);
  });

  test('returns correct count for populated collection', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertMany([
      { name: 'a' },
      { name: 'b' },
      { name: 'c' },
    ]);

    const count = await collection.estimatedDocumentCount();

    expect(count).toBe(3);
  });

  test('updates after inserts and deletes', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    // Insert some documents
    await collection.insertMany([
      { name: 'a' },
      { name: 'b' },
      { name: 'c' },
    ]);

    expect(await collection.estimatedDocumentCount()).toBe(3);

    // Insert more
    await collection.insertOne({ name: 'd' });
    expect(await collection.estimatedDocumentCount()).toBe(4);

    // Delete some
    await collection.deleteMany({ name: { $in: ['a', 'b'] } });
    expect(await collection.estimatedDocumentCount()).toBe(2);
  });

  test('is consistent with countDocuments for empty filter', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertMany([
      { name: 'a', category: 'x' },
      { name: 'b', category: 'y' },
      { name: 'c', category: 'x' },
    ]);

    const estimated = await collection.estimatedDocumentCount();
    const exact = await collection.countDocuments();

    expect(estimated).toBe(exact);
  });
});
