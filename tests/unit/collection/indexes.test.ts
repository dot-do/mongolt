/**
 * Tests for Collection index management methods
 *
 * Tests for:
 * - createIndex
 * - createIndexes
 * - dropIndex
 * - dropIndexes
 * - listIndexes
 * - indexExists
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Collection Index Management', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  // ==========================================================================
  // createIndex Tests
  // ==========================================================================
  describe('createIndex', () => {
    test('should create a simple ascending index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex({ email: 1 });

      expect(indexName).toBe('email_1');
    });

    test('should create a descending index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex({ score: -1 });

      expect(indexName).toBe('score_-1');
    });

    test('should create a compound index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex({ lastName: 1, firstName: 1 });

      expect(indexName).toBe('lastName_1_firstName_1');
    });

    test('should create a unique index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex({ email: 1 }, { unique: true });

      expect(indexName).toBe('email_1');

      // Verify uniqueness is enforced
      await collection.insertOne({ email: 'test@example.com' });
      await expect(
        collection.insertOne({ email: 'test@example.com' })
      ).rejects.toThrow();
    });

    test('should accept custom index name', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex(
        { email: 1 },
        { name: 'custom_email_idx' }
      );

      expect(indexName).toBe('custom_email_idx');
    });

    test('should create a sparse index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex(
        { optionalField: 1 },
        { sparse: true }
      );

      expect(indexName).toBe('optionalField_1');

      // Verify index exists
      const exists = await collection.indexExists('optionalField_1');
      expect(exists).toBe(true);
    });

    test('should handle nested field paths', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexName = await collection.createIndex({ 'address.city': 1 });

      expect(indexName).toBe('address.city_1');
    });

    test('should be idempotent for same spec', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const name1 = await collection.createIndex({ email: 1 });
      const name2 = await collection.createIndex({ email: 1 });

      expect(name1).toBe(name2);
    });

    test('should throw for conflicting index with same name', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ field1: 1 }, { name: 'my_index' });

      await expect(
        collection.createIndex({ field2: 1 }, { name: 'my_index' })
      ).rejects.toThrow();
    });
  });

  // ==========================================================================
  // createIndexes Tests
  // ==========================================================================
  describe('createIndexes', () => {
    test('should create multiple indexes at once', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const names = await collection.createIndexes([
        { key: { email: 1 } },
        { key: { name: 1 } },
        { key: { age: -1 } },
      ]);

      expect(names).toHaveLength(3);
      expect(names).toContain('email_1');
      expect(names).toContain('name_1');
      expect(names).toContain('age_-1');
    });

    test('should respect custom names in batch', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const names = await collection.createIndexes([
        { key: { email: 1 }, name: 'idx_email' },
        { key: { name: 1 }, name: 'idx_name' },
      ]);

      expect(names).toEqual(['idx_email', 'idx_name']);
    });

    test('should handle unique indexes in batch', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const names = await collection.createIndexes([
        { key: { email: 1 }, unique: true },
        { key: { username: 1 }, unique: true },
      ]);

      expect(names).toHaveLength(2);

      // Verify unique constraint works
      await collection.insertOne({ email: 'a@test.com', username: 'user1' });
      await expect(
        collection.insertOne({ email: 'a@test.com', username: 'user2' })
      ).rejects.toThrow();
    });

    test('should return empty array for empty input', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const names = await collection.createIndexes([]);

      expect(names).toEqual([]);
    });
  });

  // ==========================================================================
  // dropIndex Tests
  // ==========================================================================
  describe('dropIndex', () => {
    test('should drop an existing index by name', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 });
      expect(await collection.indexExists('email_1')).toBe(true);

      await collection.dropIndex('email_1');

      expect(await collection.indexExists('email_1')).toBe(false);
    });

    test('should throw for non-existent index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await expect(
        collection.dropIndex('nonexistent_index')
      ).rejects.toThrow();
    });

    test('should prevent dropping _id index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await expect(collection.dropIndex('_id_')).rejects.toThrow();
    });

    test('should drop index with custom name', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 }, { name: 'custom_idx' });
      expect(await collection.indexExists('custom_idx')).toBe(true);

      await collection.dropIndex('custom_idx');

      expect(await collection.indexExists('custom_idx')).toBe(false);
    });
  });

  // ==========================================================================
  // dropIndexes Tests
  // ==========================================================================
  describe('dropIndexes', () => {
    test('should drop all indexes except _id', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 });
      await collection.createIndex({ name: 1 });
      await collection.createIndex({ age: -1 });

      await collection.dropIndexes();

      expect(await collection.indexExists('email_1')).toBe(false);
      expect(await collection.indexExists('name_1')).toBe(false);
      expect(await collection.indexExists('age_-1')).toBe(false);
      // _id index should still exist
      expect(await collection.indexExists('_id_')).toBe(true);
    });

    test('should succeed even with no indexes to drop', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      // Should not throw
      await collection.dropIndexes();

      const indexes = await collection.listIndexes();
      expect(indexes.length).toBe(1); // Only _id_ index
    });
  });

  // ==========================================================================
  // listIndexes Tests
  // ==========================================================================
  describe('listIndexes', () => {
    test('should return array of index info', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 });
      await collection.createIndex({ name: 1, age: -1 });

      const indexes = await collection.listIndexes();

      expect(Array.isArray(indexes)).toBe(true);
      // At least _id_, email_1, and name_1_age_-1
      expect(indexes.length).toBeGreaterThanOrEqual(3);
    });

    test('should include _id index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexes = await collection.listIndexes();

      const idIndex = indexes.find((idx) => idx.name === '_id_');
      expect(idIndex).toBeDefined();
      expect(idIndex?.key).toEqual({ _id: 1 });
      expect(idIndex?.unique).toBe(true);
    });

    test('should return correct key specification', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 });

      const indexes = await collection.listIndexes();
      const emailIndex = indexes.find((idx) => idx.name === 'email_1');

      expect(emailIndex).toBeDefined();
      expect(emailIndex?.key).toEqual({ email: 1 });
    });

    test('should indicate unique indexes', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 }, { unique: true });

      const indexes = await collection.listIndexes();
      const emailIndex = indexes.find((idx) => idx.name === 'email_1');

      expect(emailIndex?.unique).toBe(true);
    });

    test('should indicate sparse indexes', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ optionalField: 1 }, { sparse: true });

      const indexes = await collection.listIndexes();
      const sparseIndex = indexes.find((idx) => idx.name === 'optionalField_1');

      expect(sparseIndex?.sparse).toBe(true);
    });

    test('should only have _id index for new collection', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const indexes = await collection.listIndexes();

      expect(indexes.length).toBe(1);
      expect(indexes[0]?.name).toBe('_id_');
    });
  });

  // ==========================================================================
  // indexExists Tests
  // ==========================================================================
  describe('indexExists', () => {
    test('should return true for existing index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 });

      expect(await collection.indexExists('email_1')).toBe(true);
    });

    test('should return false for non-existent index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      expect(await collection.indexExists('nonexistent')).toBe(false);
    });

    test('should return true for _id index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      expect(await collection.indexExists('_id_')).toBe(true);
    });

    test('should return true for custom-named index', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ email: 1 }, { name: 'my_email_idx' });

      expect(await collection.indexExists('my_email_idx')).toBe(true);
      expect(await collection.indexExists('email_1')).toBe(false);
    });
  });

  // ==========================================================================
  // Integration Tests
  // ==========================================================================
  describe('integration', () => {
    test('indexes work with document operations', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      // Create index
      await collection.createIndex({ email: 1 }, { unique: true });

      // Insert documents
      await collection.insertOne({ email: 'user1@test.com', name: 'User 1' });
      await collection.insertOne({ email: 'user2@test.com', name: 'User 2' });

      // Query using indexed field
      const user = await collection.findOne({ email: 'user1@test.com' });
      expect(user?.name).toBe('User 1');

      // Verify uniqueness
      await expect(
        collection.insertOne({ email: 'user1@test.com', name: 'Duplicate' })
      ).rejects.toThrow();
    });

    test('compound unique index enforces combination uniqueness', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ firstName: 1, lastName: 1 }, { unique: true });

      // Insert first document
      await collection.insertOne({ firstName: 'John', lastName: 'Doe' });

      // Same firstName, different lastName - should succeed
      await collection.insertOne({ firstName: 'John', lastName: 'Smith' });

      // Different firstName, same lastName - should succeed
      await collection.insertOne({ firstName: 'Jane', lastName: 'Doe' });

      // Same firstName and lastName - should fail
      await expect(
        collection.insertOne({ firstName: 'John', lastName: 'Doe' })
      ).rejects.toThrow();
    });

    test('dropping collection should not affect other collections indexes', async () => {
      const db = client.db('test');
      const collection1 = db.collection('users');
      const collection2 = db.collection('products');

      await collection1.createIndex({ email: 1 });
      await collection2.createIndex({ sku: 1 });

      // Drop first collection
      await collection1.drop();

      // Second collection's indexes should still exist
      expect(await collection2.indexExists('sku_1')).toBe(true);
    });

    test('index on nested field works with queries', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      await collection.createIndex({ 'address.city': 1 });

      await collection.insertMany([
        { name: 'User 1', address: { city: 'NYC', zip: '10001' } },
        { name: 'User 2', address: { city: 'LA', zip: '90001' } },
        { name: 'User 3', address: { city: 'NYC', zip: '10002' } },
      ]);

      const nycUsers = await collection.find({ 'address.city': 'NYC' }).toArray();
      expect(nycUsers.length).toBe(2);
    });
  });
});
