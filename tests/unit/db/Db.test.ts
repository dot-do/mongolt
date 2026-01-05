/**
 * Db Test Suite
 *
 * Tests for:
 * - collection() - Get collection reference (lazy)
 * - createCollection() - Explicitly create collection (creates table)
 * - dropCollection() - Drop collection (drop table)
 * - listCollections() - List all collections
 * - command() - Run database command (limited support)
 * - stats() - Get database stats
 */

import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import { Db } from '../../../src/db/Db';
import { Collection } from '../../../src/collection/Collection';

describe('Db', () => {
  let client: MongoClient;
  let db: Db;

  beforeAll(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    db = client.db('testdb');
    // Clean up any leftover collections from previous tests
    const collections = await db.listCollections().toArray();
    for (const col of collections) {
      await db.dropCollection(col.name);
    }
  });

  describe('constructor and properties', () => {
    test('should have correct databaseName property', () => {
      expect(db.databaseName).toBe('testdb');
    });

    test('should have correct name property (alias for databaseName)', () => {
      expect(db.name).toBe('testdb');
    });

    test('should have reference to client', () => {
      expect(db.client).toBe(client);
    });
  });

  describe('collection()', () => {
    test('should return Collection instance', () => {
      const col = db.collection('users');
      expect(col).toBeInstanceOf(Collection);
    });

    test('should return Collection with correct name', () => {
      const col = db.collection('users');
      expect(col.collectionName).toBe('users');
    });

    test('should return Collection with correct namespace', () => {
      const col = db.collection('users');
      expect(col.namespace).toBe('testdb.users');
    });

    test('should return same Collection instance for same name (cached)', () => {
      const col1 = db.collection('users');
      const col2 = db.collection('users');
      expect(col1).toBe(col2);
    });

    test('should return different Collection instances for different names', () => {
      const users = db.collection('users');
      const products = db.collection('products');
      expect(users).not.toBe(products);
      expect(users.collectionName).toBe('users');
      expect(products.collectionName).toBe('products');
    });

    test('should be lazy - not create table until first operation', async () => {
      db.collection('lazy_test');
      // Collection reference created, but table should not exist yet
      const collections = await db.listCollections({ name: 'lazy_test' }).toArray();
      expect(collections.length).toBe(0);
    });

    test('should support generic type parameter for schema', () => {
      interface User {
        name: string;
        email: string;
        age: number;
      }
      const col = db.collection<User>('typed_users');
      expect(col).toBeInstanceOf(Collection);
      // TypeScript should infer the correct type
    });
  });

  describe('createCollection()', () => {
    test('should create a new collection and return Collection instance', async () => {
      const col = await db.createCollection('products');
      expect(col).toBeInstanceOf(Collection);
      expect(col.collectionName).toBe('products');
    });

    test('should create table in SQLite', async () => {
      await db.createCollection('test_table');
      const collections = await db.listCollections().toArray();
      expect(collections.map(c => c.name)).toContain('test_table');
    });

    test('should be idempotent - creating same collection twice should not throw', async () => {
      await db.createCollection('idempotent_test');
      await expect(db.createCollection('idempotent_test')).resolves.toBeInstanceOf(Collection);
    });

    test('should support options parameter', async () => {
      const col = await db.createCollection('with_options', {
        validator: { $jsonSchema: { required: ['name'] } },
        validationLevel: 'strict',
        validationAction: 'error',
      });
      expect(col).toBeInstanceOf(Collection);
    });

    test('should cache Collection reference after creation', async () => {
      const created = await db.createCollection('cached_collection');
      const retrieved = db.collection('cached_collection');
      expect(created).toBe(retrieved);
    });

    test('should support generic type parameter', async () => {
      interface Product {
        name: string;
        price: number;
      }
      const col = await db.createCollection<Product>('typed_products');
      expect(col).toBeInstanceOf(Collection);
    });
  });

  describe('dropCollection()', () => {
    test('should drop existing collection and return true', async () => {
      await db.createCollection('to_drop');
      const dropped = await db.dropCollection('to_drop');
      expect(dropped).toBe(true);
    });

    test('should remove table from SQLite', async () => {
      await db.createCollection('will_be_gone');
      await db.dropCollection('will_be_gone');
      const collections = await db.listCollections().toArray();
      expect(collections.map(c => c.name)).not.toContain('will_be_gone');
    });

    test('should return false for non-existent collection', async () => {
      const dropped = await db.dropCollection('never_existed');
      expect(dropped).toBe(false);
    });

    test('should remove Collection from cache after drop', async () => {
      const original = await db.createCollection('cached_then_dropped');
      await db.dropCollection('cached_then_dropped');
      // Getting collection reference should return new instance
      await db.createCollection('cached_then_dropped');
      const newCol = db.collection('cached_then_dropped');
      expect(newCol).not.toBe(original);
    });
  });

  describe('listCollections()', () => {
    test('should return empty cursor for database with no collections', async () => {
      const list = await db.listCollections().toArray();
      expect(list).toEqual([]);
    });

    test('should return all collections', async () => {
      await db.createCollection('col1');
      await db.createCollection('col2');
      await db.createCollection('col3');

      const list = await db.listCollections().toArray();
      const names = list.map(c => c.name).sort();
      expect(names).toEqual(['col1', 'col2', 'col3']);
    });

    test('should return collection info objects with name property', async () => {
      await db.createCollection('info_test');
      const list = await db.listCollections().toArray();
      expect(list[0]).toHaveProperty('name');
      expect(list[0].name).toBe('info_test');
    });

    test('should return collection info objects with type property', async () => {
      await db.createCollection('type_test');
      const list = await db.listCollections().toArray();
      expect(list[0]).toHaveProperty('type');
      expect(list[0].type).toBe('collection');
    });

    test('should filter by name using string', async () => {
      await db.createCollection('find_me');
      await db.createCollection('not_this');
      await db.createCollection('or_this');

      const list = await db.listCollections({ name: 'find_me' }).toArray();
      expect(list.length).toBe(1);
      expect(list[0].name).toBe('find_me');
    });

    test('should filter by name using regex', async () => {
      await db.createCollection('users_active');
      await db.createCollection('users_inactive');
      await db.createCollection('products');

      const list = await db.listCollections({ name: /^users/ }).toArray();
      expect(list.length).toBe(2);
      const names = list.map(c => c.name).sort();
      expect(names).toEqual(['users_active', 'users_inactive']);
    });

    test('should support options parameter', async () => {
      await db.createCollection('options_test');
      const list = await db.listCollections({}, { batchSize: 10 }).toArray();
      expect(list.length).toBeGreaterThanOrEqual(1);
    });

    test('should return cursor that supports iteration', async () => {
      await db.createCollection('iter_test');
      const cursor = db.listCollections();

      // Cursor should be iterable
      const results: any[] = [];
      for await (const item of cursor) {
        results.push(item);
      }
      expect(results.length).toBe(1);
    });

    test('should only list collections from this database', async () => {
      const db2 = client.db('otherdb');
      await db.createCollection('my_collection');
      await db2.createCollection('other_collection');

      const myList = await db.listCollections().toArray();
      const otherList = await db2.listCollections().toArray();

      expect(myList.map(c => c.name)).toContain('my_collection');
      expect(myList.map(c => c.name)).not.toContain('other_collection');
      expect(otherList.map(c => c.name)).toContain('other_collection');
      expect(otherList.map(c => c.name)).not.toContain('my_collection');

      // Cleanup
      await db2.dropCollection('other_collection');
    });
  });

  describe('command()', () => {
    test('should support ping command', async () => {
      const result = await db.command({ ping: 1 });
      expect(result).toEqual({ ok: 1 });
    });

    test('should support serverStatus command', async () => {
      const result = await db.command({ serverStatus: 1 });
      expect(result).toHaveProperty('ok', 1);
      expect(result).toHaveProperty('version');
    });

    test('should support listCollections command', async () => {
      await db.createCollection('cmd_test');
      const result = await db.command({ listCollections: 1 });
      expect(result).toHaveProperty('ok', 1);
      expect(result).toHaveProperty('cursor');
      expect(result.cursor).toHaveProperty('firstBatch');
    });

    test('should support create command', async () => {
      const result = await db.command({ create: 'from_command' });
      expect(result).toHaveProperty('ok', 1);
      const collections = await db.listCollections({ name: 'from_command' }).toArray();
      expect(collections.length).toBe(1);
    });

    test('should support drop command', async () => {
      await db.createCollection('drop_via_cmd');
      const result = await db.command({ drop: 'drop_via_cmd' });
      expect(result).toHaveProperty('ok', 1);
    });

    test('should return error for unsupported commands', async () => {
      const result = await db.command({ unsupportedCommand: 1 });
      expect(result).toHaveProperty('ok', 0);
      expect(result).toHaveProperty('errmsg');
    });

    test('should support collStats command', async () => {
      await db.createCollection('stats_collection');
      const result = await db.command({ collStats: 'stats_collection' });
      expect(result).toHaveProperty('ok', 1);
      expect(result).toHaveProperty('ns');
      expect(result).toHaveProperty('count');
    });
  });

  describe('stats()', () => {
    test('should return database statistics', async () => {
      const stats = await db.stats();
      expect(stats).toHaveProperty('db');
      expect(stats.db).toBe('testdb');
    });

    test('should return collections count', async () => {
      await db.createCollection('stats1');
      await db.createCollection('stats2');
      const stats = await db.stats();
      expect(stats).toHaveProperty('collections');
      expect(stats.collections).toBeGreaterThanOrEqual(2);
    });

    test('should return storage size', async () => {
      const stats = await db.stats();
      expect(stats).toHaveProperty('dataSize');
      expect(typeof stats.dataSize).toBe('number');
    });

    test('should return ok: 1 for success', async () => {
      const stats = await db.stats();
      expect(stats).toHaveProperty('ok', 1);
    });
  });

  describe('collectionNames()', () => {
    test('should return array of collection names', async () => {
      await db.createCollection('name1');
      await db.createCollection('name2');
      const names = await db.collectionNames();
      expect(names).toContain('name1');
      expect(names).toContain('name2');
    });

    test('should return empty array for empty database', async () => {
      const names = await db.collectionNames();
      expect(names).toEqual([]);
    });
  });

  describe('dropDatabase()', () => {
    test('should drop all collections in database', async () => {
      await db.createCollection('drop1');
      await db.createCollection('drop2');

      const result = await db.dropDatabase();
      expect(result).toHaveProperty('ok', 1);
      expect(result).toHaveProperty('dropped', 'testdb');

      const collections = await db.listCollections().toArray();
      expect(collections.length).toBe(0);
    });
  });

  describe('renameCollection()', () => {
    test('should rename collection', async () => {
      await db.createCollection('old_name');
      const result = await db.renameCollection('old_name', 'new_name');
      expect(result).toBeInstanceOf(Collection);
      expect(result.collectionName).toBe('new_name');

      const collections = await db.listCollections().toArray();
      const names = collections.map(c => c.name);
      expect(names).not.toContain('old_name');
      expect(names).toContain('new_name');
    });

    test('should throw error if source collection does not exist', async () => {
      await expect(db.renameCollection('nonexistent', 'new_name')).rejects.toThrow();
    });

    test('should support dropTarget option', async () => {
      await db.createCollection('source');
      await db.createCollection('target');

      const result = await db.renameCollection('source', 'target', { dropTarget: true });
      expect(result.collectionName).toBe('target');
    });
  });

  describe('admin()', () => {
    test('should return admin database reference', () => {
      const admin = db.admin();
      expect(admin).toBeDefined();
      expect(admin.databaseName).toBe('admin');
    });
  });

  describe('error handling', () => {
    test('should handle invalid collection names', () => {
      expect(() => db.collection('')).toThrow();
    });

    test('should handle collection names with special characters', () => {
      // These should throw according to MongoDB spec
      expect(() => db.collection('test$collection')).toThrow();
      expect(() => db.collection('system.test')).toThrow();
    });

    test('should allow valid collection names with underscores and numbers', () => {
      const col = db.collection('valid_name_123');
      expect(col).toBeInstanceOf(Collection);
    });
  });

  describe('watch() (change streams)', () => {
    test('should throw not supported error', () => {
      expect(() => db.watch()).toThrow(/not supported/i);
    });
  });
});
