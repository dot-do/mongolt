/**
 * Tests for Collection stats() method
 *
 * Tests for:
 * - Empty collection stats
 * - Collection with documents
 * - Verify count accuracy
 * - Verify size calculations
 * - Collection with indexes
 * - Namespace format correct
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Collection - stats', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  // ==========================================================================
  // Empty Collection Tests
  // ==========================================================================
  describe('empty collection', () => {
    test('returns zero count for empty collection', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.count).toBe(0);
    });

    test('returns zero size for empty collection', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.size).toBe(0);
    });

    test('returns zero avgObjSize for empty collection', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.avgObjSize).toBe(0);
    });

    test('has correct namespace for empty collection', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.ns).toBe('testdb.items');
    });

    test('includes _id index even for empty collection', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.nindexes).toBe(1);
      expect(stats.indexSizes).toHaveProperty('_id_');
    });
  });

  // ==========================================================================
  // Collection with Documents Tests
  // ==========================================================================
  describe('collection with documents', () => {
    test('returns correct document count', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1', value: 100 },
        { name: 'item2', value: 200 },
        { name: 'item3', value: 300 },
      ]);

      const stats = await collection.stats();

      expect(stats.count).toBe(3);
    });

    test('returns positive size for documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1', value: 100 },
        { name: 'item2', value: 200 },
      ]);

      const stats = await collection.stats();

      expect(stats.size).toBeGreaterThan(0);
    });

    test('calculates reasonable avgObjSize', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1', value: 100 },
        { name: 'item2', value: 200 },
        { name: 'item3', value: 300 },
      ]);

      const stats = await collection.stats();

      // avgObjSize should be approximately size / count
      const expectedAvg = Math.round(stats.size / stats.count);
      expect(stats.avgObjSize).toBe(expectedAvg);
    });

    test('size increases with more documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertOne({ name: 'item1', value: 100 });
      const stats1 = await collection.stats();

      await collection.insertMany([
        { name: 'item2', value: 200 },
        { name: 'item3', value: 300 },
      ]);
      const stats2 = await collection.stats();

      expect(stats2.size).toBeGreaterThan(stats1.size);
      expect(stats2.count).toBeGreaterThan(stats1.count);
    });

    test('size reflects document content size', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      // Insert a small document
      await collection.insertOne({ a: 1 });
      const smallStats = await collection.stats();

      // Clear and insert a larger document
      await collection.deleteMany({});
      await collection.insertOne({
        name: 'A very long name that takes up more space',
        description: 'This is a much longer description with lots of text',
        data: { nested: { deeply: { value: 'something' } } },
      });
      const largeStats = await collection.stats();

      expect(largeStats.size).toBeGreaterThan(smallStats.size);
    });
  });

  // ==========================================================================
  // Count Accuracy Tests
  // ==========================================================================
  describe('count accuracy', () => {
    test('count matches countDocuments()', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
        { name: 'd' },
        { name: 'e' },
      ]);

      const stats = await collection.stats();
      const exactCount = await collection.countDocuments();

      expect(stats.count).toBe(exactCount);
    });

    test('count updates after deletions', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1' },
        { name: 'item2' },
        { name: 'item3' },
      ]);

      const statsBefore = await collection.stats();
      expect(statsBefore.count).toBe(3);

      await collection.deleteOne({ name: 'item1' });

      const statsAfter = await collection.stats();
      expect(statsAfter.count).toBe(2);
    });

    test('count updates after updates', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1' },
        { name: 'item2' },
      ]);

      const statsBefore = await collection.stats();
      expect(statsBefore.count).toBe(2);

      // Updates should not change count
      await collection.updateOne({ name: 'item1' }, { $set: { value: 999 } });

      const statsAfter = await collection.stats();
      expect(statsAfter.count).toBe(2);
    });
  });

  // ==========================================================================
  // Size Calculation Tests
  // ==========================================================================
  describe('size calculations', () => {
    test('storageSize is at least as large as size', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1', value: 100 },
        { name: 'item2', value: 200 },
        { name: 'item3', value: 300 },
      ]);

      const stats = await collection.stats();

      expect(stats.storageSize).toBeGreaterThanOrEqual(stats.size);
    });

    test('totalIndexSize is sum of individual index sizes', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1', email: 'a@test.com' },
        { name: 'item2', email: 'b@test.com' },
      ]);

      await collection.createIndex({ name: 1 });
      await collection.createIndex({ email: 1 });

      const stats = await collection.stats();

      const sumOfIndexSizes = Object.values(stats.indexSizes).reduce((sum, size) => sum + size, 0);
      expect(stats.totalIndexSize).toBe(sumOfIndexSizes);
    });

    test('size is zero when collection is empty', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.size).toBe(0);
    });
  });

  // ==========================================================================
  // Index Tests
  // ==========================================================================
  describe('collection with indexes', () => {
    test('nindexes includes _id index by default', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      // Default _id_ index
      expect(stats.nindexes).toBe(1);
    });

    test('nindexes increases with additional indexes', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.createIndex({ name: 1 });
      await collection.createIndex({ email: 1 });

      const stats = await collection.stats();

      // _id_ + name_1 + email_1 = 3 indexes
      expect(stats.nindexes).toBe(3);
    });

    test('indexSizes contains all index names', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.createIndex({ name: 1 });
      await collection.createIndex({ email: 1 }, { name: 'custom_email_idx' });

      const stats = await collection.stats();

      expect(stats.indexSizes).toHaveProperty('_id_');
      expect(stats.indexSizes).toHaveProperty('name_1');
      expect(stats.indexSizes).toHaveProperty('custom_email_idx');
    });

    test('nindexes decreases after dropping index', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.createIndex({ name: 1 });
      await collection.createIndex({ email: 1 });

      const statsBefore = await collection.stats();
      expect(statsBefore.nindexes).toBe(3);

      await collection.dropIndex('name_1');

      const statsAfter = await collection.stats();
      expect(statsAfter.nindexes).toBe(2);
    });

    test('index sizes reflect document count', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      // Empty collection
      await collection.createIndex({ name: 1 });
      const emptyStats = await collection.stats();
      const emptyIndexSize = emptyStats.indexSizes['name_1'];

      // Add documents
      await collection.insertMany([
        { name: 'item1' },
        { name: 'item2' },
        { name: 'item3' },
      ]);
      const populatedStats = await collection.stats();
      const populatedIndexSize = populatedStats.indexSizes['name_1'];

      // Index size should increase with more documents
      expect(populatedIndexSize).toBeGreaterThan(emptyIndexSize);
    });
  });

  // ==========================================================================
  // Namespace Tests
  // ==========================================================================
  describe('namespace format', () => {
    test('namespace is dbname.collectionname format', async () => {
      const db = client.db('myDatabase');
      const collection = db.collection('myCollection');

      const stats = await collection.stats();

      expect(stats.ns).toBe('myDatabase.myCollection');
    });

    test('namespace handles special characters in names', async () => {
      const db = client.db('test_db');
      const collection = db.collection('users_v2');

      const stats = await collection.stats();

      expect(stats.ns).toBe('test_db.users_v2');
    });

    test('namespace matches collection.namespace property', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const stats = await collection.stats();

      expect(stats.ns).toBe(collection.namespace);
    });
  });

  // ==========================================================================
  // Integration Tests
  // ==========================================================================
  describe('integration', () => {
    test('stats work with various document types', async () => {
      const db = client.db('testdb');
      const collection = db.collection('mixed');

      await collection.insertMany([
        { type: 'string', value: 'hello world' },
        { type: 'number', value: 42 },
        { type: 'boolean', value: true },
        { type: 'array', value: [1, 2, 3] },
        { type: 'object', value: { nested: 'data' } },
        { type: 'null', value: null },
      ]);

      const stats = await collection.stats();

      expect(stats.count).toBe(6);
      expect(stats.size).toBeGreaterThan(0);
      expect(stats.avgObjSize).toBeGreaterThan(0);
    });

    test('stats remain consistent across multiple calls', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'item1' },
        { name: 'item2' },
      ]);

      const stats1 = await collection.stats();
      const stats2 = await collection.stats();

      expect(stats1.count).toBe(stats2.count);
      expect(stats1.size).toBe(stats2.size);
      expect(stats1.avgObjSize).toBe(stats2.avgObjSize);
      expect(stats1.nindexes).toBe(stats2.nindexes);
      expect(stats1.ns).toBe(stats2.ns);
    });

    test('stats work after bulk operations', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.bulkWrite([
        { insertOne: { document: { name: 'a' } } },
        { insertOne: { document: { name: 'b' } } },
        { insertOne: { document: { name: 'c' } } },
      ]);

      const stats = await collection.stats();

      expect(stats.count).toBe(3);
    });
  });
});
