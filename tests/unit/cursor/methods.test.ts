/**
 * Cursor Methods Test Suite
 *
 * Tests for cursor transformation methods:
 * - map() - transforms documents
 * - filter() - client-side filtering
 * - reduce() - aggregation to single value
 * - flatMap() - map and flatten results
 * - Chaining with other cursor methods (sort, limit, etc.)
 */

import { describe, test, expect } from 'bun:test';
import { FindCursor } from '../../../src/cursor/FindCursor';
import { AggregationCursor } from '../../../src/cursor/AggregationCursor';
import type { Document } from '../../../src/types';

// Mock executor function type for testing
type QueryExecutor<T> = () => Promise<T[]>;

// Helper to create a mock FindCursor with test data
function createTestCursor<T extends Document = Document>(
  data: T[],
  filter: Document = {}
): FindCursor<T> {
  const executor: QueryExecutor<T> = async () => data;
  return new FindCursor<T>(executor, filter);
}

// Helper to create a mock AggregationCursor with test data
function createTestAggregationCursor<T extends Document = Document>(
  data: T[],
  pipeline: Document[] = []
): AggregationCursor<T> {
  const executor: QueryExecutor<T> = async () => data;
  return new AggregationCursor<T>(executor, pipeline);
}

describe('Cursor Transformation Methods', () => {
  // ============================================
  // map() tests
  // ============================================

  describe('map()', () => {
    test('should transform documents', async () => {
      const testData = [
        { _id: '1', name: 'Alice', age: 25 },
        { _id: '2', name: 'Bob', age: 30 },
        { _id: '3', name: 'Charlie', age: 35 },
      ];
      const cursor = createTestCursor(testData);
      const mappedCursor = cursor.map((doc) => ({
        _id: doc._id,
        displayName: doc.name.toUpperCase(),
        ageGroup: doc.age >= 30 ? 'senior' : 'junior',
      }));

      const docs = await mappedCursor.toArray();
      expect(docs).toHaveLength(3);
      expect(docs[0]).toEqual({ _id: '1', displayName: 'ALICE', ageGroup: 'junior' });
      expect(docs[1]).toEqual({ _id: '2', displayName: 'BOB', ageGroup: 'senior' });
      expect(docs[2]).toEqual({ _id: '3', displayName: 'CHARLIE', ageGroup: 'senior' });
    });

    test('should handle empty cursor', async () => {
      const cursor = createTestCursor([]);
      const mappedCursor = cursor.map((doc) => ({ _id: doc._id, upper: doc.name.toUpperCase() }));
      const docs = await mappedCursor.toArray();
      expect(docs).toHaveLength(0);
    });

    test('should allow iteration with next()', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const mappedCursor = cursor.map((doc) => ({ _id: doc._id, upper: doc.name.toUpperCase() }));

      const doc1 = await mappedCursor.next();
      const doc2 = await mappedCursor.next();
      const doc3 = await mappedCursor.next();

      expect(doc1).toEqual({ _id: '1', upper: 'ALICE' });
      expect(doc2).toEqual({ _id: '2', upper: 'BOB' });
      expect(doc3).toBeNull();
    });

    test('should work with async iteration', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
      ];
      const cursor = createTestCursor(testData);
      const mappedCursor = cursor.map((doc) => ({ _id: doc._id, upper: doc.name.toUpperCase() }));

      const docs: Document[] = [];
      for await (const doc of mappedCursor) {
        docs.push(doc);
      }

      expect(docs).toHaveLength(2);
      expect(docs[0]).toEqual({ _id: '1', upper: 'ALICE' });
    });

    test('should work on AggregationCursor', async () => {
      const testData = [
        { _id: '1', total: 100 },
        { _id: '2', total: 200 },
      ];
      const cursor = createTestAggregationCursor(testData);
      const mappedCursor = cursor.map((doc) => ({
        _id: doc._id,
        totalWithTax: Math.round(doc.total * 1.1),
      }));

      const docs = await mappedCursor.toArray();
      expect(docs[0].totalWithTax).toBe(110);
      expect(docs[1].totalWithTax).toBe(220);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1', name: 'Alice' }]);
      await cursor.toArray();
      expect(() => cursor.map((doc) => doc)).toThrow();
    });
  });

  // ============================================
  // Chaining with sort, limit, then map
  // ============================================

  describe('map() chaining with other cursor methods', () => {
    test('should chain sort().map()', async () => {
      const testData = [
        { _id: '3', name: 'Charlie', score: 90 },
        { _id: '1', name: 'Alice', score: 85 },
        { _id: '2', name: 'Bob', score: 95 },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .sort({ score: -1 })
        .map((doc) => ({ _id: doc._id, rank: doc.name }))
        .toArray();

      // Sorted by score descending: Bob(95), Charlie(90), Alice(85)
      expect(result[0].rank).toBe('Bob');
      expect(result[1].rank).toBe('Charlie');
      expect(result[2].rank).toBe('Alice');
    });

    test('should chain limit().map()', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .limit(2)
        .map((doc) => ({ _id: doc._id, upper: doc.name.toUpperCase() }))
        .toArray();

      expect(result).toHaveLength(2);
      expect(result[0].upper).toBe('ALICE');
      expect(result[1].upper).toBe('BOB');
    });

    test('should chain skip().map()', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .skip(1)
        .map((doc) => ({ _id: doc._id, upper: doc.name.toUpperCase() }))
        .toArray();

      expect(result).toHaveLength(2);
      expect(result[0].upper).toBe('BOB');
      expect(result[1].upper).toBe('CHARLIE');
    });

    test('should chain sort().limit().map()', async () => {
      const testData = [
        { _id: '1', name: 'David', score: 70 },
        { _id: '2', name: 'Alice', score: 95 },
        { _id: '3', name: 'Charlie', score: 80 },
        { _id: '4', name: 'Bob', score: 90 },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .sort({ score: -1 })
        .limit(2)
        .map((doc) => ({ _id: doc._id, topScorer: doc.name }))
        .toArray();

      // Top 2 by score: Alice(95), Bob(90)
      expect(result).toHaveLength(2);
      expect(result[0].topScorer).toBe('Alice');
      expect(result[1].topScorer).toBe('Bob');
    });

    test('should chain sort().skip().limit().map()', async () => {
      const testData = [
        { _id: '1', name: 'David', score: 70 },
        { _id: '2', name: 'Alice', score: 95 },
        { _id: '3', name: 'Charlie', score: 80 },
        { _id: '4', name: 'Bob', score: 90 },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .sort({ score: -1 })
        .skip(1)
        .limit(2)
        .map((doc) => ({ _id: doc._id, rank: doc.name, position: 0 }))
        .toArray();

      // Sorted: Alice(95), Bob(90), Charlie(80), David(70)
      // Skip 1: Bob(90), Charlie(80), David(70)
      // Limit 2: Bob(90), Charlie(80)
      expect(result).toHaveLength(2);
      expect(result[0].rank).toBe('Bob');
      expect(result[1].rank).toBe('Charlie');
    });

    test('should chain project().map()', async () => {
      const testData = [
        { _id: '1', name: 'Alice', email: 'alice@test.com', password: 'secret' },
        { _id: '2', name: 'Bob', email: 'bob@test.com', password: 'secret2' },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .project({ name: 1, email: 1 })
        .map((doc) => ({ _id: doc._id, contact: `${doc.name} <${doc.email}>` }))
        .toArray();

      expect(result[0].contact).toBe('Alice <alice@test.com>');
      expect(result[1].contact).toBe('Bob <bob@test.com>');
    });
  });

  // ============================================
  // filter() tests
  // ============================================

  describe('filter()', () => {
    test('should filter documents with predicate', async () => {
      const testData = [
        { _id: '1', name: 'Alice', age: 25, status: 'active' },
        { _id: '2', name: 'Bob', age: 30, status: 'inactive' },
        { _id: '3', name: 'Charlie', age: 35, status: 'active' },
      ];
      const cursor = createTestCursor(testData);
      const filteredCursor = cursor.filter((doc) => doc.status === 'active');

      const docs = await filteredCursor.toArray();
      expect(docs).toHaveLength(2);
      expect(docs[0].name).toBe('Alice');
      expect(docs[1].name).toBe('Charlie');
    });

    test('should return empty array when no documents match', async () => {
      const testData = [
        { _id: '1', name: 'Alice', age: 25 },
        { _id: '2', name: 'Bob', age: 30 },
      ];
      const cursor = createTestCursor(testData);
      const filteredCursor = cursor.filter((doc) => doc.age > 50);

      const docs = await filteredCursor.toArray();
      expect(docs).toHaveLength(0);
    });

    test('should handle empty cursor', async () => {
      const cursor = createTestCursor([]);
      const filteredCursor = cursor.filter(() => true);
      const docs = await filteredCursor.toArray();
      expect(docs).toHaveLength(0);
    });

    test('should work with complex predicates', async () => {
      const testData = [
        { _id: '1', name: 'Alice', score: 85, department: 'engineering' },
        { _id: '2', name: 'Bob', score: 70, department: 'sales' },
        { _id: '3', name: 'Charlie', score: 90, department: 'engineering' },
        { _id: '4', name: 'David', score: 75, department: 'engineering' },
      ];
      const cursor = createTestCursor(testData);
      const filteredCursor = cursor.filter(
        (doc) => doc.department === 'engineering' && doc.score >= 80
      );

      const docs = await filteredCursor.toArray();
      expect(docs).toHaveLength(2);
      expect(docs.map((d) => d.name)).toEqual(['Alice', 'Charlie']);
    });

    test('should work on AggregationCursor', async () => {
      const testData = [
        { _id: '1', total: 100 },
        { _id: '2', total: 200 },
        { _id: '3', total: 50 },
      ];
      const cursor = createTestAggregationCursor(testData);
      const filteredCursor = cursor.filter((doc) => doc.total >= 100);

      const docs = await filteredCursor.toArray();
      expect(docs).toHaveLength(2);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1', name: 'Alice' }]);
      await cursor.toArray();
      expect(() => cursor.filter(() => true)).toThrow();
    });

    test('should chain with map()', async () => {
      const testData = [
        { _id: '1', name: 'Alice', age: 25 },
        { _id: '2', name: 'Bob', age: 30 },
        { _id: '3', name: 'Charlie', age: 35 },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .filter((doc) => doc.age >= 30)
        .map((doc) => ({ _id: doc._id, senior: doc.name }))
        .toArray();

      expect(result).toHaveLength(2);
      expect(result[0].senior).toBe('Bob');
      expect(result[1].senior).toBe('Charlie');
    });
  });

  // ============================================
  // reduce() tests
  // ============================================

  describe('reduce()', () => {
    test('should reduce documents to single value', async () => {
      const testData = [
        { _id: '1', name: 'Alice', amount: 100 },
        { _id: '2', name: 'Bob', amount: 200 },
        { _id: '3', name: 'Charlie', amount: 150 },
      ];
      const cursor = createTestCursor(testData);
      const total = await cursor.reduce((acc, doc) => acc + doc.amount, 0);

      expect(total).toBe(450);
    });

    test('should provide index to reducer', async () => {
      const testData = [
        { _id: '1', name: 'Alice' },
        { _id: '2', name: 'Bob' },
        { _id: '3', name: 'Charlie' },
      ];
      const cursor = createTestCursor(testData);
      const indices: number[] = [];
      await cursor.reduce((acc, _doc, index) => {
        indices.push(index);
        return acc;
      }, null);

      expect(indices).toEqual([0, 1, 2]);
    });

    test('should return initial value for empty cursor', async () => {
      const cursor = createTestCursor([]);
      const result = await cursor.reduce((acc, doc) => acc + doc.amount, 100);
      expect(result).toBe(100);
    });

    test('should build complex aggregations', async () => {
      const testData = [
        { _id: '1', category: 'A', value: 10 },
        { _id: '2', category: 'B', value: 20 },
        { _id: '3', category: 'A', value: 30 },
        { _id: '4', category: 'B', value: 40 },
      ];
      const cursor = createTestCursor(testData);
      const grouped = await cursor.reduce(
        (acc, doc) => {
          acc[doc.category] = (acc[doc.category] || 0) + doc.value;
          return acc;
        },
        {} as Record<string, number>
      );

      expect(grouped).toEqual({ A: 40, B: 60 });
    });

    test('should work with sort().limit() before reduce()', async () => {
      const testData = [
        { _id: '1', name: 'Alice', score: 85 },
        { _id: '2', name: 'Bob', score: 95 },
        { _id: '3', name: 'Charlie', score: 90 },
        { _id: '4', name: 'David', score: 80 },
      ];
      const cursor = createTestCursor(testData);
      // Get sum of top 2 scores
      const topScoresSum = await cursor.sort({ score: -1 }).limit(2).reduce((acc, doc) => acc + doc.score, 0);

      // Top 2: Bob(95) + Charlie(90) = 185
      expect(topScoresSum).toBe(185);
    });

    test('should work on AggregationCursor', async () => {
      const testData = [
        { _id: '1', count: 5 },
        { _id: '2', count: 10 },
        { _id: '3', count: 15 },
      ];
      const cursor = createTestAggregationCursor(testData);
      const total = await cursor.reduce((acc, doc) => acc + doc.count, 0);
      expect(total).toBe(30);
    });

    test('should calculate average', async () => {
      const testData = [
        { _id: '1', value: 10 },
        { _id: '2', value: 20 },
        { _id: '3', value: 30 },
      ];
      const cursor = createTestCursor(testData);
      const { sum, count } = await cursor.reduce(
        (acc, doc) => ({ sum: acc.sum + doc.value, count: acc.count + 1 }),
        { sum: 0, count: 0 }
      );
      const average = sum / count;
      expect(average).toBe(20);
    });
  });

  // ============================================
  // flatMap() tests
  // ============================================

  describe('flatMap()', () => {
    test('should flatten mapped arrays', async () => {
      const testData = [
        { _id: '1', tags: ['a', 'b'] },
        { _id: '2', tags: ['c'] },
        { _id: '3', tags: ['d', 'e', 'f'] },
      ];
      const cursor = createTestCursor(testData);
      const flattenedCursor = cursor.flatMap((doc) =>
        doc.tags.map((tag: string) => ({ _id: `${doc._id}-${tag}`, tag }))
      );

      const docs = await flattenedCursor.toArray();
      expect(docs).toHaveLength(6);
      expect(docs.map((d) => d.tag)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    });

    test('should handle empty arrays in transform', async () => {
      const testData = [
        { _id: '1', items: [1, 2] },
        { _id: '2', items: [] },
        { _id: '3', items: [3] },
      ];
      const cursor = createTestCursor(testData);
      const flattenedCursor = cursor.flatMap((doc) =>
        doc.items.map((item: number) => ({ _id: `${doc._id}-${item}`, value: item }))
      );

      const docs = await flattenedCursor.toArray();
      expect(docs).toHaveLength(3);
      expect(docs.map((d) => d.value)).toEqual([1, 2, 3]);
    });

    test('should handle empty cursor', async () => {
      const cursor = createTestCursor([]);
      const flattenedCursor = cursor.flatMap((doc) => [doc, doc]);
      const docs = await flattenedCursor.toArray();
      expect(docs).toHaveLength(0);
    });

    test('should work with async iteration', async () => {
      const testData = [
        { _id: '1', values: [10, 20] },
        { _id: '2', values: [30] },
      ];
      const cursor = createTestCursor(testData);
      const flattenedCursor = cursor.flatMap((doc) =>
        doc.values.map((v: number) => ({ _id: `${doc._id}`, value: v }))
      );

      const values: number[] = [];
      for await (const doc of flattenedCursor) {
        values.push(doc.value);
      }

      expect(values).toEqual([10, 20, 30]);
    });

    test('should work on AggregationCursor', async () => {
      const testData = [
        { _id: '1', items: ['x', 'y'] },
        { _id: '2', items: ['z'] },
      ];
      const cursor = createTestAggregationCursor(testData);
      const flattenedCursor = cursor.flatMap((doc) =>
        doc.items.map((item: string) => ({ _id: doc._id, item }))
      );

      const docs = await flattenedCursor.toArray();
      expect(docs).toHaveLength(3);
    });

    test('should throw error if called after execution', async () => {
      const cursor = createTestCursor([{ _id: '1', items: [] }]);
      await cursor.toArray();
      expect(() => cursor.flatMap(() => [])).toThrow();
    });

    test('should chain with filter()', async () => {
      const testData = [
        { _id: '1', tags: ['important', 'urgent'] },
        { _id: '2', tags: ['normal'] },
        { _id: '3', tags: ['important'] },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .flatMap((doc) => doc.tags.map((tag: string) => ({ _id: doc._id, tag })))
        .filter((doc) => doc.tag === 'important')
        .toArray();

      expect(result).toHaveLength(2);
      expect(result.every((d) => d.tag === 'important')).toBe(true);
    });
  });

  // ============================================
  // Complex chaining scenarios
  // ============================================

  describe('Complex method chaining', () => {
    test('should chain filter().map().reduce()', async () => {
      const testData = [
        { _id: '1', name: 'Alice', salary: 50000, active: true },
        { _id: '2', name: 'Bob', salary: 60000, active: false },
        { _id: '3', name: 'Charlie', salary: 70000, active: true },
        { _id: '4', name: 'David', salary: 55000, active: true },
      ];
      const cursor = createTestCursor(testData);
      const totalActiveSalary = await cursor
        .filter((doc) => doc.active)
        .map((doc) => ({ _id: doc._id, salary: doc.salary }))
        .reduce((acc, doc) => acc + doc.salary, 0);

      // Active: Alice(50000) + Charlie(70000) + David(55000) = 175000
      expect(totalActiveSalary).toBe(175000);
    });

    test('should chain sort().limit().map().filter()', async () => {
      const testData = [
        { _id: '1', name: 'Alice', score: 85, passed: true },
        { _id: '2', name: 'Bob', score: 95, passed: true },
        { _id: '3', name: 'Charlie', score: 60, passed: false },
        { _id: '4', name: 'David', score: 90, passed: true },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .sort({ score: -1 })
        .limit(3)
        .map((doc) => ({ _id: doc._id, name: doc.name, grade: doc.score >= 90 ? 'A' : 'B' }))
        .filter((doc) => doc.grade === 'A')
        .toArray();

      // Top 3 by score: Bob(95), David(90), Alice(85)
      // Grades: Bob=A, David=A, Alice=B
      // Filter A: Bob, David
      expect(result).toHaveLength(2);
      expect(result.map((d) => d.name)).toEqual(['Bob', 'David']);
    });

    test('should handle multiple map() calls', async () => {
      const testData = [
        { _id: '1', value: 10 },
        { _id: '2', value: 20 },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .map((doc) => ({ _id: doc._id, doubled: doc.value * 2 }))
        .map((doc) => ({ _id: doc._id, final: doc.doubled + 5 }))
        .toArray();

      expect(result[0].final).toBe(25); // 10*2+5
      expect(result[1].final).toBe(45); // 20*2+5
    });

    test('should handle multiple filter() calls', async () => {
      const testData = [
        { _id: '1', age: 25, active: true, verified: true },
        { _id: '2', age: 30, active: true, verified: false },
        { _id: '3', age: 35, active: false, verified: true },
        { _id: '4', age: 40, active: true, verified: true },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .filter((doc) => doc.active)
        .filter((doc) => doc.verified)
        .filter((doc) => doc.age >= 30)
        .toArray();

      expect(result).toHaveLength(1);
      expect(result[0]._id).toBe('4');
    });

    test('should work with project() in the chain', async () => {
      const testData = [
        { _id: '1', name: 'Alice', email: 'a@test.com', secret: 'x' },
        { _id: '2', name: 'Bob', email: 'b@test.com', secret: 'y' },
      ];
      const cursor = createTestCursor(testData);
      const result = await cursor
        .project({ name: 1, email: 1 })
        .map((doc) => ({ _id: doc._id, display: `${doc.name} (${doc.email})` }))
        .toArray();

      expect(result[0].display).toBe('Alice (a@test.com)');
      expect(result[0]).not.toHaveProperty('secret');
    });
  });
});
