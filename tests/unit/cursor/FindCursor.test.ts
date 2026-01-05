/**
 * FindCursor Test Suite - RED Phase
 *
 * Tests for:
 * - Basic cursor operations: toArray(), forEach(), next(), hasNext(), count()
 * - Cursor chaining: limit(), skip(), sort(), project()
 * - Async iteration: Symbol.asyncIterator
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { FindCursor } from '../../../src/cursor/FindCursor';
import type { Document } from '../../../src/types';

// Mock executor function type for testing
type QueryExecutor<T> = () => Promise<T[]>;

// Helper to create a mock cursor with test data
function createTestCursor<T extends Document = Document>(
  data: T[],
  filter: Document = {}
): FindCursor<T> {
  const executor: QueryExecutor<T> = async () => data;
  return new FindCursor<T>(executor, filter);
}

describe('FindCursor', () => {
  // ============================================
  // DB4-k44a.8.1: Cursor basics tests
  // ============================================

  describe('toArray()', () => {
    test('should return all documents', async () => {
      const testData = [
        { _id: '1', name: 'Alice', status: 'active' },
        { _id: '2', name: 'Bob', status: 'active' },
        { _id: '3', name: 'Charlie', status: 'inactive' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.toArray();
      expect(docs).toHaveLength(3);
      expect(docs).toEqual(testData);
    });

    test('should return empty array when no documents match', async () => {
      const cursor = createTestCursor([]);
      const docs = await cursor.toArray();
      expect(docs).toEqual([]);
      expect(docs).toHaveLength(0);
    });

    test('should return same results on multiple calls (cursor is exhausted)', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      const docs1 = await cursor.toArray();
      const docs2 = await cursor.toArray();
      expect(docs1).toEqual(docs2);
    });

    test('should only execute query once', async () => {
      let executionCount = 0;
      const executor = async () => {
        executionCount++;
        return [{ _id: '1', name: 'Test' }];
      };
      const cursor = new FindCursor(executor, {});
      await cursor.toArray();
      await cursor.toArray();
      expect(executionCount).toBe(1);
    });
  });

  describe('forEach()', () => {
    test('should iterate over all documents', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const names: string[] = [];
      await cursor.forEach((doc) => {
        names.push(doc.name);
      });
      expect(names).toEqual(['Alice', 'Bob', 'Charlie']);
    });

    test('should handle empty result set', async () => {
      const cursor = createTestCursor([]);
      let count = 0;
      await cursor.forEach(() => {
        count++;
      });
      expect(count).toBe(0);
    });

    test('should provide document index as second argument', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const indices: number[] = [];
      await cursor.forEach((doc, index) => {
        indices.push(index);
      });
      expect(indices).toEqual([0, 1]);
    });
  });

  describe('next()', () => {
    test('should return documents one at a time', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const doc1 = await cursor.next();
      const doc2 = await cursor.next();
      expect(doc1).toEqual({ _id: '1', name: 'Alice' });
      expect(doc2).toEqual({ _id: '2', name: 'Bob' });
    });

    test('should return null when cursor is exhausted', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      await cursor.next();
      const doc = await cursor.next();
      expect(doc).toBeNull();
    });

    test('should return null for empty cursor', async () => {
      const cursor = createTestCursor([]);
      const doc = await cursor.next();
      expect(doc).toBeNull();
    });

    test('should work correctly after toArray()', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      await cursor.toArray();
      // After toArray, cursor should be at the end
      const doc = await cursor.next();
      expect(doc).toBeNull();
    });
  });

  describe('hasNext()', () => {
    test('should return true when documents remain', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      expect(await cursor.hasNext()).toBe(true);
    });

    test('should return false when cursor is exhausted', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      await cursor.next();
      expect(await cursor.hasNext()).toBe(false);
    });

    test('should return false for empty cursor', async () => {
      const cursor = createTestCursor([]);
      expect(await cursor.hasNext()).toBe(false);
    });

    test('should not advance the cursor', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      await cursor.hasNext();
      await cursor.hasNext();
      const doc = await cursor.next();
      expect(doc).toEqual({ _id: '1', name: 'Alice' });
    });
  });

  describe('count()', () => {
    test('should return total count of documents', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const count = await cursor.count();
      expect(count).toBe(3);
    });

    test('should return 0 for empty result set', async () => {
      const cursor = createTestCursor([]);
      const count = await cursor.count();
      expect(count).toBe(0);
    });

    test('should not affect cursor position', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      await cursor.count();
      const doc = await cursor.next();
      expect(doc).toEqual({ _id: '1', name: 'Alice' });
    });
  });

  // ============================================
  // DB4-k44a.8.4: Cursor chaining tests
  // ============================================

  describe('limit()', () => {
    test('should restrict number of results', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
        { _id: '4', name: 'David' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.limit(2).toArray();
      expect(docs).toHaveLength(2);
      expect(docs).toEqual([
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ]);
    });

    test('should return all documents when limit exceeds count', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.limit(10).toArray();
      expect(docs).toHaveLength(2);
    });

    test('should return empty array when limit is 0', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      const docs = await cursor.limit(0).toArray();
      expect(docs).toHaveLength(0);
    });

    test('should return this for chaining', () => {
      const cursor = createTestCursor([]);
      const result = cursor.limit(10);
      expect(result).toBe(cursor);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.toArray();
      expect(() => cursor.limit(10)).toThrow();
    });
  });

  describe('skip()', () => {
    test('should offset results', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.skip(1).toArray();
      expect(docs).toHaveLength(2);
      expect(docs).toEqual([
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ]);
    });

    test('should return empty array when skip exceeds count', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.skip(10).toArray();
      expect(docs).toHaveLength(0);
    });

    test('should work with skip(0)', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      const docs = await cursor.skip(0).toArray();
      expect(docs).toHaveLength(1);
    });

    test('should return this for chaining', () => {
      const cursor = createTestCursor([]);
      const result = cursor.skip(5);
      expect(result).toBe(cursor);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.toArray();
      expect(() => cursor.skip(5)).toThrow();
    });
  });

  describe('sort()', () => {
    test('should sort ascending by field', async () => {
      const testData = [
        { _id: '1', name: 'Charlie', age: 30 },
        { _id: '2', name: 'Alice', age: 25 },
        { _id: '3', name: 'Bob', age: 35 },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.sort({ name: 1 }).toArray();
      expect(docs[0].name).toBe('Alice');
      expect(docs[1].name).toBe('Bob');
      expect(docs[2].name).toBe('Charlie');
    });

    test('should sort descending by field', async () => {
      const testData = [
        { _id: '1', name: 'Alice', age: 25 },
        { _id: '2', name: 'Bob', age: 35 },
        { _id: '3', name: 'Charlie', age: 30 },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.sort({ age: -1 }).toArray();
      expect(docs[0].age).toBe(35);
      expect(docs[1].age).toBe(30);
      expect(docs[2].age).toBe(25);
    });

    test('should sort by multiple fields', async () => {
      const testData = [
        { _id: '1', category: 'A', priority: 2 },
        { _id: '2', category: 'B', priority: 1 },
        { _id: '3', category: 'A', priority: 1 },
        { _id: '4', category: 'B', priority: 2 },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.sort({ category: 1, priority: -1 }).toArray();
      expect(docs[0]).toEqual({ _id: '1', category: 'A', priority: 2 });
      expect(docs[1]).toEqual({ _id: '3', category: 'A', priority: 1 });
      expect(docs[2]).toEqual({ _id: '4', category: 'B', priority: 2 });
      expect(docs[3]).toEqual({ _id: '2', category: 'B', priority: 1 });
    });

    test('should return this for chaining', () => {
      const cursor = createTestCursor([]);
      const result = cursor.sort({ name: 1 });
      expect(result).toBe(cursor);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.toArray();
      expect(() => cursor.sort({ name: 1 })).toThrow();
    });
  });

  describe('project()', () => {
    test('should include only specified fields (inclusion mode)', async () => {
      const testData = [
        { _id: '1', name: 'Alice', email: 'alice@test.com', password: 'secret' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.project({ name: 1, email: 1 }).toArray();
      expect(docs[0]).toEqual({ _id: '1', name: 'Alice', email: 'alice@test.com' });
      expect(docs[0]).not.toHaveProperty('password');
    });

    test('should exclude specified fields (exclusion mode)', async () => {
      const testData = [
        { _id: '1', name: 'Alice', email: 'alice@test.com', password: 'secret' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.project({ password: 0 }).toArray();
      expect(docs[0]).toEqual({ _id: '1', name: 'Alice', email: 'alice@test.com' });
      expect(docs[0]).not.toHaveProperty('password');
    });

    test('should include _id by default in inclusion mode', async () => {
      const testData = [
        { _id: '1', name: 'Alice', email: 'alice@test.com' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.project({ name: 1 }).toArray();
      expect(docs[0]).toHaveProperty('_id', '1');
      expect(docs[0]).toHaveProperty('name', 'Alice');
    });

    test('should exclude _id when explicitly set to 0', async () => {
      const testData = [
        { _id: '1', name: 'Alice', email: 'alice@test.com' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.project({ name: 1, _id: 0 }).toArray();
      expect(docs[0]).not.toHaveProperty('_id');
      expect(docs[0]).toEqual({ name: 'Alice' });
    });

    test('should return this for chaining', () => {
      const cursor = createTestCursor([]);
      const result = cursor.project({ name: 1 });
      expect(result).toBe(cursor);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.toArray();
      expect(() => cursor.project({ name: 1 })).toThrow();
    });
  });

  describe('method chaining', () => {
    test('should chain limit and skip', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
        { _id: '4', name: 'David' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.skip(1).limit(2).toArray();
      expect(docs).toHaveLength(2);
      expect(docs).toEqual([
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ]);
    });

    test('should chain sort, skip, and limit', async () => {
      const testData = [
        { _id: '1', name: 'David', age: 40 },
        { _id: '2', name: 'Alice', age: 25 },
        { _id: '3', name: 'Charlie', age: 35 },
        { _id: '4', name: 'Bob', age: 30 },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor.sort({ name: 1 }).skip(1).limit(2).toArray();
      expect(docs).toHaveLength(2);
      expect(docs[0].name).toBe('Bob');
      expect(docs[1].name).toBe('Charlie');
    });

    test('should chain all methods: sort, skip, limit, project', async () => {
      const testData = [
        { _id: '1', name: 'David', age: 40, email: 'd@test.com' },
        { _id: '2', name: 'Alice', age: 25, email: 'a@test.com' },
        { _id: '3', name: 'Charlie', age: 35, email: 'c@test.com' },
        { _id: '4', name: 'Bob', age: 30, email: 'b@test.com' },
      ];
      const cursor = createTestCursor(testData);
      const docs = await cursor
        .sort({ name: 1 })
        .skip(1)
        .limit(2)
        .project({ name: 1, age: 1 })
        .toArray();
      expect(docs).toHaveLength(2);
      // After sort by name ASC: Alice(2), Bob(4), Charlie(3), David(1)
      // After skip(1): Bob(4), Charlie(3), David(1)
      // After limit(2): Bob(4), Charlie(3)
      expect(docs[0]).toEqual({ _id: '4', name: 'Bob', age: 30 });
      expect(docs[1]).toEqual({ _id: '3', name: 'Charlie', age: 35 });
    });
  });

  // ============================================
  // DB4-k44a.8.7: Async iteration tests
  // ============================================

  describe('Symbol.asyncIterator', () => {
    test('should be iterable with for await...of', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const docs: Document[] = [];
      for await (const doc of cursor) {
        docs.push(doc);
      }
      expect(docs).toHaveLength(3);
      expect(docs).toEqual(testData);
    });

    test('should handle empty cursor', async () => {
      const cursor = createTestCursor([]);
      const docs: Document[] = [];
      for await (const doc of cursor) {
        docs.push(doc);
      }
      expect(docs).toHaveLength(0);
    });

    test('should work with limit applied', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const docs: Document[] = [];
      for await (const doc of cursor.limit(2)) {
        docs.push(doc);
      }
      expect(docs).toHaveLength(2);
    });

    test('should work with skip applied', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const docs: Document[] = [];
      for await (const doc of cursor.skip(1)) {
        docs.push(doc);
      }
      expect(docs).toHaveLength(2);
      expect(docs[0].name).toBe('Bob');
    });

    test('should work with sort applied', async () => {
      const testData = [
        { _id: '1', name: 'Charlie' },
        { _id: '2', name: 'Alice' },
        { _id: '3', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const names: string[] = [];
      for await (const doc of cursor.sort({ name: 1 })) {
        names.push(doc.name);
      }
      expect(names).toEqual(['Alice', 'Bob', 'Charlie']);
    });

    test('should support early break from iteration', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const docs: Document[] = [];
      for await (const doc of cursor) {
        docs.push(doc);
        if (docs.length === 2) break;
      }
      expect(docs).toHaveLength(2);
    });

    test('should return proper async iterator object', () => {
      const cursor = createTestCursor([]);
      const iterator = cursor[Symbol.asyncIterator]();
      expect(typeof iterator.next).toBe('function');
    });
  });

  describe('cursor reuse prevention', () => {
    test('should prevent modification after query execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.toArray();

      expect(() => cursor.limit(10)).toThrow();
      expect(() => cursor.skip(5)).toThrow();
      expect(() => cursor.sort({ name: 1 })).toThrow();
      expect(() => cursor.project({ name: 1 })).toThrow();
    });

    test('next() should trigger execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.next();
      expect(() => cursor.limit(10)).toThrow();
    });

    test('hasNext() should trigger execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.hasNext();
      expect(() => cursor.limit(10)).toThrow();
    });

    test('forEach() should trigger execution', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.forEach(() => {});
      expect(() => cursor.limit(10)).toThrow();
    });
  });

  // ============================================
  // Additional cursor operations
  // ============================================

  describe('rewind()', () => {
    test('should reset cursor position to beginning', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);

      // Iterate through all documents
      await cursor.next();
      await cursor.next();
      expect(await cursor.hasNext()).toBe(false);

      // Rewind and iterate again
      cursor.rewind();
      expect(await cursor.hasNext()).toBe(true);
      const doc = await cursor.next();
      expect(doc?.name).toBe('Alice');
    });

    test('should allow re-iteration with for await after rewind', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);

      // First iteration
      const docs1: Document[] = [];
      for await (const doc of cursor) {
        docs1.push(doc);
      }
      expect(docs1).toHaveLength(2);

      // Rewind
      cursor.rewind();

      // Second iteration
      const docs2: Document[] = [];
      for await (const doc of cursor) {
        docs2.push(doc);
      }
      expect(docs2).toHaveLength(2);
    });
  });

  describe('close()', () => {
    test('should mark cursor as closed', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      expect(cursor.closed).toBe(false);
      await cursor.close();
      expect(cursor.closed).toBe(true);
    });

    test('should prevent async iteration after close', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.close();

      const iterate = async () => {
        for await (const _ of cursor) {
          // Should not reach here
        }
      };
      await expect(iterate()).rejects.toThrow();
    });

    test('should prevent rewind after close', async () => {
      const cursor = createTestCursor([{ _id: '1' }]);
      await cursor.close();
      expect(() => cursor.rewind()).toThrow();
    });
  });

  describe('tryNext()', () => {
    test('should return next document', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      const doc = await cursor.tryNext();
      expect(doc?.name).toBe('Alice');
    });

    test('should return null when exhausted', async () => {
      const cursor = createTestCursor([]);
      const doc = await cursor.tryNext();
      expect(doc).toBeNull();
    });
  });

  describe('map()', () => {
    test('should transform documents', async () => {
      const testData = [
        { _id: '1', name: 'Alice', age: 25 },
        { _id: '2', name: 'Bob', age: 30 },
      ];
      const cursor = createTestCursor(testData);
      const mappedCursor = cursor.map((doc) => ({
        _id: doc._id,
        displayName: doc.name.toUpperCase(),
      }));

      const docs = await mappedCursor.toArray();
      expect(docs).toHaveLength(2);
      expect(docs[0].displayName).toBe('ALICE');
      expect(docs[1].displayName).toBe('BOB');
    });

    test('should not modify original cursor', async () => {
      const testData = [{ _id: '1', name: 'Alice' }];
      const cursor = createTestCursor(testData);
      cursor.map((doc) => ({ _id: doc._id, upper: doc.name.toUpperCase() }));

      // Original cursor should still work normally
      const docs = await cursor.toArray();
      expect(docs[0].name).toBe('Alice');
    });
  });
});
