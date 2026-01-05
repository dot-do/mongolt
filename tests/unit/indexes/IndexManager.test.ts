/**
 * IndexManager Test Suite (RED Phase)
 *
 * Tests for:
 * - createIndex with various specifications
 * - dropIndex by name
 * - listIndexes
 * - indexExists
 * - createIndexes (batch)
 * - dropIndexes (all)
 * - Unique index enforcement
 * - Compound indexes
 * - Descending indexes
 * - Index name generation
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { createClient, type Client } from '@libsql/client';
import { IndexManager } from '../../../src/indexes/IndexManager';
import type { IndexSpecification, CreateIndexOptions } from '../../../src/types';

describe('IndexManager', () => {
  let client: Client;
  let indexManager: IndexManager;
  const collectionName = 'test_collection';
  const tableName = `mongolt_default_${collectionName}`;

  beforeEach(async () => {
    // Create an in-memory libsql client for each test
    client = createClient({ url: ':memory:' });

    // Create the collection table (as mongolt would)
    await client.execute(`
      CREATE TABLE IF NOT EXISTS ${tableName} (
        _id TEXT PRIMARY KEY,
        data JSON NOT NULL
      )
    `);

    // Create the index manager
    indexManager = new IndexManager(client, collectionName, 'default');
  });

  afterEach(async () => {
    client.close();
  });

  describe('generateIndexName', () => {
    test('generates name for single field ascending index', () => {
      const name = indexManager.generateIndexName({ email: 1 });
      expect(name).toBe('email_1');
    });

    test('generates name for single field descending index', () => {
      const name = indexManager.generateIndexName({ score: -1 });
      expect(name).toBe('score_-1');
    });

    test('generates name for compound index', () => {
      const name = indexManager.generateIndexName({ lastName: 1, firstName: 1 });
      expect(name).toBe('lastName_1_firstName_1');
    });

    test('generates name for text index', () => {
      const name = indexManager.generateIndexName({ content: 'text' });
      expect(name).toBe('content_text');
    });

    test('generates name for hashed index', () => {
      const name = indexManager.generateIndexName({ userId: 'hashed' });
      expect(name).toBe('userId_hashed');
    });

    test('handles nested field paths', () => {
      const name = indexManager.generateIndexName({ 'address.city': 1 });
      expect(name).toBe('address.city_1');
    });
  });

  describe('createIndex', () => {
    test('creates single field ascending index', async () => {
      const name = await indexManager.create({ email: 1 });
      expect(name).toBe('email_1');

      // Verify index exists in SQLite
      const result = await client.execute(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='${tableName}' AND name LIKE '%email%'
      `);
      expect(result.rows.length).toBeGreaterThan(0);
    });

    test('creates single field descending index', async () => {
      const name = await indexManager.create({ score: -1 });
      expect(name).toBe('score_-1');

      // Verify index exists
      const result = await client.execute(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='${tableName}'
      `);
      expect(result.rows.some(r => String(r.name).includes('score'))).toBe(true);
    });

    test('creates compound index', async () => {
      const name = await indexManager.create({ lastName: 1, firstName: 1 });
      expect(name).toBe('lastName_1_firstName_1');
    });

    test('creates unique index', async () => {
      const name = await indexManager.create({ email: 1 }, { unique: true });
      expect(name).toBe('email_1');

      // Insert a document
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ email: 'test@example.com' })],
      });

      // Attempt to insert duplicate - should fail
      await expect(
        client.execute({
          sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
          args: ['doc2', JSON.stringify({ email: 'test@example.com' })],
        })
      ).rejects.toThrow();
    });

    test('respects custom name option', async () => {
      const name = await indexManager.create(
        { email: 1 },
        { name: 'custom_email_idx' }
      );
      expect(name).toBe('custom_email_idx');
    });

    test('creates sparse index', async () => {
      const name = await indexManager.create(
        { optionalField: 1 },
        { sparse: true }
      );
      expect(name).toBe('optionalField_1');
      // Sparse indexes exclude null values - we'll verify the index was created
      const exists = await indexManager.exists('optionalField_1');
      expect(exists).toBe(true);
    });

    test('throws error for duplicate index name', async () => {
      await indexManager.create({ field1: 1 }, { name: 'my_index' });
      await expect(
        indexManager.create({ field2: 1 }, { name: 'my_index' })
      ).rejects.toThrow();
    });

    test('handles nested field paths', async () => {
      const name = await indexManager.create({ 'address.city': 1 });
      expect(name).toBe('address.city_1');

      // Insert a document and verify it works
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ address: { city: 'NYC' } })],
      });

      // Query using the indexed field - should not error
      const result = await client.execute(`
        SELECT * FROM ${tableName} WHERE json_extract(data, '$.address.city') = 'NYC'
      `);
      expect(result.rows.length).toBe(1);
    });
  });

  describe('createIndexes (batch)', () => {
    test('creates multiple indexes at once', async () => {
      const names = await indexManager.createMany([
        { key: { email: 1 } },
        { key: { name: 1 } },
        { key: { age: -1 } },
      ]);

      expect(names).toHaveLength(3);
      expect(names).toContain('email_1');
      expect(names).toContain('name_1');
      expect(names).toContain('age_-1');
    });

    test('respects custom names in batch', async () => {
      const names = await indexManager.createMany([
        { key: { email: 1 }, name: 'idx_email' },
        { key: { name: 1 }, name: 'idx_name' },
      ]);

      expect(names).toEqual(['idx_email', 'idx_name']);
    });

    test('returns empty array for empty input', async () => {
      const names = await indexManager.createMany([]);
      expect(names).toEqual([]);
    });
  });

  describe('dropIndex', () => {
    test('drops existing index by name', async () => {
      await indexManager.create({ email: 1 });
      expect(await indexManager.exists('email_1')).toBe(true);

      await indexManager.drop('email_1');
      expect(await indexManager.exists('email_1')).toBe(false);
    });

    test('throws error for non-existent index', async () => {
      await expect(indexManager.drop('nonexistent_index')).rejects.toThrow();
    });

    test('prevents dropping _id index', async () => {
      await expect(indexManager.drop('_id_')).rejects.toThrow();
    });
  });

  describe('dropIndexes', () => {
    test('drops all indexes except _id', async () => {
      await indexManager.create({ email: 1 });
      await indexManager.create({ name: 1 });
      await indexManager.create({ age: -1 });

      await indexManager.dropAll();

      expect(await indexManager.exists('email_1')).toBe(false);
      expect(await indexManager.exists('name_1')).toBe(false);
      expect(await indexManager.exists('age_-1')).toBe(false);
    });

    test('succeeds even with no indexes to drop', async () => {
      await expect(indexManager.dropAll()).resolves.toBeUndefined();
    });
  });

  describe('listIndexes', () => {
    test('returns array of index info', async () => {
      await indexManager.create({ email: 1 });
      await indexManager.create({ name: 1, age: -1 });

      const indexes = await indexManager.list();

      expect(Array.isArray(indexes)).toBe(true);
      expect(indexes.length).toBeGreaterThanOrEqual(2);
    });

    test('includes _id index in list', async () => {
      const indexes = await indexManager.list();

      // The _id index should always be present (it's the primary key)
      const idIndex = indexes.find((idx) => idx.name === '_id_');
      expect(idIndex).toBeDefined();
    });

    test('returns correct key specification', async () => {
      await indexManager.create({ email: 1 });
      const indexes = await indexManager.list();

      const emailIndex = indexes.find((idx) => idx.name === 'email_1');
      expect(emailIndex).toBeDefined();
      expect(emailIndex?.key).toEqual({ email: 1 });
    });

    test('indicates unique indexes', async () => {
      await indexManager.create({ email: 1 }, { unique: true });
      const indexes = await indexManager.list();

      const emailIndex = indexes.find((idx) => idx.name === 'email_1');
      expect(emailIndex?.unique).toBe(true);
    });

    test('returns empty result for no custom indexes', async () => {
      const indexes = await indexManager.list();
      // Should only have _id_ index
      expect(indexes.length).toBe(1);
      expect(indexes[0]!.name).toBe('_id_');
    });
  });

  describe('indexExists', () => {
    test('returns true for existing index', async () => {
      await indexManager.create({ email: 1 });
      expect(await indexManager.exists('email_1')).toBe(true);
    });

    test('returns false for non-existent index', async () => {
      expect(await indexManager.exists('nonexistent')).toBe(false);
    });

    test('returns true for _id index', async () => {
      expect(await indexManager.exists('_id_')).toBe(true);
    });
  });

  describe('index metadata storage', () => {
    test('stores index metadata in _mongolt_indexes table', async () => {
      await indexManager.create({ email: 1 }, { unique: true });

      const result = await client.execute(`
        SELECT * FROM _mongolt_indexes
        WHERE collection = '${collectionName}' AND name = 'email_1'
      `);

      expect(result.rows.length).toBe(1);
      expect(result.rows[0]!.unique_index).toBe(1);
    });

    test('removes metadata when index is dropped', async () => {
      await indexManager.create({ email: 1 });
      await indexManager.drop('email_1');

      const result = await client.execute(`
        SELECT * FROM _mongolt_indexes
        WHERE collection = '${collectionName}' AND name = 'email_1'
      `);

      expect(result.rows.length).toBe(0);
    });
  });

  describe('SQL translation', () => {
    test('translates simple ascending index correctly', async () => {
      const sql = indexManager.translateToSql(
        { email: 1 },
        'email_1',
        {}
      );
      expect(sql).toContain('CREATE INDEX');
      expect(sql).toContain("json_extract(data, '$.email')");
    });

    test('translates unique index correctly', async () => {
      const sql = indexManager.translateToSql(
        { email: 1 },
        'email_1',
        { unique: true }
      );
      expect(sql).toContain('CREATE UNIQUE INDEX');
    });

    test('translates descending index correctly', async () => {
      const sql = indexManager.translateToSql(
        { score: -1 },
        'score_-1',
        {}
      );
      expect(sql).toContain('DESC');
    });

    test('translates compound index correctly', async () => {
      const sql = indexManager.translateToSql(
        { lastName: 1, firstName: 1 },
        'lastName_1_firstName_1',
        {}
      );
      expect(sql).toContain("json_extract(data, '$.lastName')");
      expect(sql).toContain("json_extract(data, '$.firstName')");
    });

    test('translates nested field paths correctly', async () => {
      const sql = indexManager.translateToSql(
        { 'address.city': 1 },
        'address.city_1',
        {}
      );
      expect(sql).toContain("json_extract(data, '$.address.city')");
    });

    test('translates sparse index with WHERE clause', async () => {
      const sql = indexManager.translateToSql(
        { optionalField: 1 },
        'optionalField_1',
        { sparse: true }
      );
      expect(sql).toContain('WHERE');
      expect(sql).toContain('IS NOT NULL');
    });
  });

  describe('unique index enforcement', () => {
    test('allows inserting unique values', async () => {
      await indexManager.create({ email: 1 }, { unique: true });

      // Insert first document
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ email: 'user1@example.com' })],
      });

      // Insert second document with different email
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc2', JSON.stringify({ email: 'user2@example.com' })],
      });

      const result = await client.execute(`SELECT COUNT(*) as count FROM ${tableName}`);
      expect(Number(result.rows[0]!.count)).toBe(2);
    });

    test('rejects duplicate values in unique index', async () => {
      await indexManager.create({ email: 1 }, { unique: true });

      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ email: 'duplicate@example.com' })],
      });

      await expect(
        client.execute({
          sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
          args: ['doc2', JSON.stringify({ email: 'duplicate@example.com' })],
        })
      ).rejects.toThrow();
    });

    test('allows null values in unique index (multiple nulls allowed)', async () => {
      await indexManager.create({ email: 1 }, { unique: true });

      // Insert documents without email field (null in JSON)
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ name: 'User 1' })],
      });

      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc2', JSON.stringify({ name: 'User 2' })],
      });

      const result = await client.execute(`SELECT COUNT(*) as count FROM ${tableName}`);
      expect(Number(result.rows[0]!.count)).toBe(2);
    });

    test('compound unique index enforces uniqueness on combination', async () => {
      await indexManager.create({ firstName: 1, lastName: 1 }, { unique: true });

      // Insert first document
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ firstName: 'John', lastName: 'Doe' })],
      });

      // Same firstName, different lastName - should succeed
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc2', JSON.stringify({ firstName: 'John', lastName: 'Smith' })],
      });

      // Different firstName, same lastName - should succeed
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc3', JSON.stringify({ firstName: 'Jane', lastName: 'Doe' })],
      });

      // Same firstName and lastName - should fail
      await expect(
        client.execute({
          sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
          args: ['doc4', JSON.stringify({ firstName: 'John', lastName: 'Doe' })],
        })
      ).rejects.toThrow();
    });
  });

  describe('edge cases', () => {
    test('handles field names with special characters', async () => {
      // MongoDB allows dots in field names (but they're special)
      // We should handle field names that don't conflict with path notation
      const name = await indexManager.create({ user_email: 1 });
      expect(name).toBe('user_email_1');
    });

    test('handles very long field names', async () => {
      const longFieldName = 'a'.repeat(100);
      const name = await indexManager.create({ [longFieldName]: 1 });
      expect(name).toBe(`${longFieldName}_1`);
    });

    test('handles deeply nested field paths', async () => {
      const name = await indexManager.create({ 'level1.level2.level3.field': 1 });
      expect(name).toBe('level1.level2.level3.field_1');

      const sql = indexManager.translateToSql(
        { 'level1.level2.level3.field': 1 },
        'level1.level2.level3.field_1',
        {}
      );
      expect(sql).toContain("json_extract(data, '$.level1.level2.level3.field')");
    });

    test('handles index on array field', async () => {
      // This creates an index on the array as a whole, not on elements
      const name = await indexManager.create({ tags: 1 });
      expect(name).toBe('tags_1');

      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: ['doc1', JSON.stringify({ tags: ['a', 'b', 'c'] })],
      });

      // Should not throw
      const result = await client.execute(`SELECT * FROM ${tableName}`);
      expect(result.rows.length).toBe(1);
    });
  });

  describe('error handling', () => {
    test('throws meaningful error for invalid index specification', async () => {
      // Empty spec
      await expect(indexManager.create({})).rejects.toThrow();
    });

    test('throws error for unsupported index type', async () => {
      // 2dsphere is not supported in SQLite
      await expect(
        indexManager.create({ location: '2dsphere' as any })
      ).rejects.toThrow();
    });
  });
});

describe('IndexManager with Collection integration', () => {
  // These tests verify the Collection class methods work correctly
  // They will be implemented when Collection is wired up

  let client: Client;
  let indexManager: IndexManager;
  const collectionName = 'integration_test';
  const tableName = `mongolt_default_${collectionName}`;

  beforeEach(async () => {
    client = createClient({ url: ':memory:' });
    await client.execute(`
      CREATE TABLE IF NOT EXISTS ${tableName} (
        _id TEXT PRIMARY KEY,
        data JSON NOT NULL
      )
    `);
    indexManager = new IndexManager(client, collectionName, 'default');
  });

  afterEach(async () => {
    client.close();
  });

  test('indexes improve query performance (conceptual)', async () => {
    // Create index on email
    await indexManager.create({ email: 1 });

    // Insert test documents
    for (let i = 0; i < 100; i++) {
      await client.execute({
        sql: `INSERT INTO ${tableName} (_id, data) VALUES (?, ?)`,
        args: [`doc${i}`, JSON.stringify({ email: `user${i}@example.com`, name: `User ${i}` })],
      });
    }

    // Query should use the index (we can't easily verify this in SQLite without EXPLAIN)
    const result = await client.execute({
      sql: `SELECT * FROM ${tableName} WHERE json_extract(data, '$.email') = ?`,
      args: ['user50@example.com'],
    });

    expect(result.rows.length).toBe(1);
  });

  test('createIndex is idempotent', async () => {
    // First creation should succeed
    const name1 = await indexManager.create({ email: 1 });
    expect(name1).toBe('email_1');

    // Second creation with same spec should return the same name without error
    // (MongoDB behavior - it's a no-op if the index already exists with same spec)
    const name2 = await indexManager.create({ email: 1 });
    expect(name2).toBe('email_1');
  });
});
