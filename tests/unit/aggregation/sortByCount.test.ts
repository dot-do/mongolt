/**
 * $sortByCount Stage Tests
 *
 * The $sortByCount stage groups documents by a specified expression,
 * then counts the number of documents in each distinct group, and
 * sorts the results by count in descending order.
 *
 * It is equivalent to:
 * { $group: { _id: <expression>, count: { $sum: 1 } } }
 * { $sort: { count: -1 } }
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $sortByCount Stage', () => {
  describe('Group by simple field value', () => {
    const testDocs: Document[] = [
      { _id: '1', status: 'active', category: 'A' },
      { _id: '2', status: 'inactive', category: 'B' },
      { _id: '3', status: 'active', category: 'A' },
      { _id: '4', status: 'pending', category: 'C' },
      { _id: '5', status: 'active', category: 'B' },
      { _id: '6', status: 'inactive', category: 'A' },
      { _id: '7', status: 'active', category: 'A' },
    ];

    test('groups by field and counts occurrences', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$status' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // active, inactive, pending
      // Should be sorted by count descending
      expect(result[0]._id).toBe('active');
      expect(result[0].count).toBe(4);
      expect(result[1]._id).toBe('inactive');
      expect(result[1].count).toBe(2);
      expect(result[2]._id).toBe('pending');
      expect(result[2].count).toBe(1);
    });

    test('groups by another field', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$category' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // A, B, C
      expect(result[0]._id).toBe('A');
      expect(result[0].count).toBe(4);
      expect(result[1]._id).toBe('B');
      expect(result[1].count).toBe(2);
      expect(result[2]._id).toBe('C');
      expect(result[2].count).toBe(1);
    });
  });

  describe('Group by nested field', () => {
    const testDocs: Document[] = [
      { _id: '1', user: { role: 'admin' }, score: 100 },
      { _id: '2', user: { role: 'user' }, score: 80 },
      { _id: '3', user: { role: 'user' }, score: 90 },
      { _id: '4', user: { role: 'admin' }, score: 95 },
      { _id: '5', user: { role: 'guest' }, score: 60 },
      { _id: '6', user: { role: 'user' }, score: 85 },
    ];

    test('groups by nested field with dot notation', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$user.role' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]._id).toBe('user');
      expect(result[0].count).toBe(3);
      expect(result[1]._id).toBe('admin');
      expect(result[1].count).toBe(2);
      expect(result[2]._id).toBe('guest');
      expect(result[2].count).toBe(1);
    });
  });

  describe('Group by null/missing field', () => {
    const testDocs: Document[] = [
      { _id: '1', status: 'active' },
      { _id: '2', status: null },
      { _id: '3', status: 'active' },
      { _id: '4' }, // missing status
      { _id: '5', status: null },
      { _id: '6', status: 'inactive' },
      { _id: '7' }, // missing status
    ];

    test('groups null values together', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$status' }
      ];

      const result = await executor.execute(pipeline);

      // Should have active, inactive, null, and undefined groups
      expect(result.length).toBe(4);
      // active: 2, null: 2, undefined: 2, inactive: 1
      expect(result[0].count).toBe(2);
      expect(result[1].count).toBe(2);
      expect(result[2].count).toBe(2);
      expect(result[3]._id).toBe('inactive');
      expect(result[3].count).toBe(1);
    });

    test('missing field is treated as undefined', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$nonExistentField' }
      ];

      const result = await executor.execute(pipeline);

      // All documents should be in one group (undefined)
      expect(result.length).toBe(1);
      expect(result[0]._id).toBeUndefined();
      expect(result[0].count).toBe(7);
    });
  });

  describe('Verify count accuracy', () => {
    test('counts are accurate for various group sizes', async () => {
      const testDocs: Document[] = [
        // 5 with type A
        { _id: '1', type: 'A' },
        { _id: '2', type: 'A' },
        { _id: '3', type: 'A' },
        { _id: '4', type: 'A' },
        { _id: '5', type: 'A' },
        // 3 with type B
        { _id: '6', type: 'B' },
        { _id: '7', type: 'B' },
        { _id: '8', type: 'B' },
        // 1 with type C
        { _id: '9', type: 'C' },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$type' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]).toEqual({ _id: 'A', count: 5 });
      expect(result[1]).toEqual({ _id: 'B', count: 3 });
      expect(result[2]).toEqual({ _id: 'C', count: 1 });
    });
  });

  describe('Verify descending sort order', () => {
    test('results are sorted by count in descending order', async () => {
      const testDocs: Document[] = [
        { _id: '1', priority: 'low' },
        { _id: '2', priority: 'high' },
        { _id: '3', priority: 'medium' },
        { _id: '4', priority: 'low' },
        { _id: '5', priority: 'high' },
        { _id: '6', priority: 'high' },
        { _id: '7', priority: 'medium' },
        { _id: '8', priority: 'high' },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$priority' }
      ];

      const result = await executor.execute(pipeline);

      // Verify descending order
      expect(result[0].count).toBe(4); // high
      expect(result[1].count).toBe(2); // low or medium
      expect(result[2].count).toBe(2); // low or medium

      // Each subsequent count should be <= previous
      for (let i = 1; i < result.length; i++) {
        expect(result[i].count).toBeLessThanOrEqual(result[i - 1].count);
      }
    });
  });

  describe('Combined with $match stage', () => {
    const testDocs: Document[] = [
      { _id: '1', department: 'engineering', level: 'senior', active: true },
      { _id: '2', department: 'sales', level: 'junior', active: true },
      { _id: '3', department: 'engineering', level: 'junior', active: false },
      { _id: '4', department: 'engineering', level: 'senior', active: true },
      { _id: '5', department: 'hr', level: 'senior', active: true },
      { _id: '6', department: 'sales', level: 'senior', active: true },
      { _id: '7', department: 'engineering', level: 'mid', active: true },
    ];

    test('$match followed by $sortByCount', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { active: true } },
        { $sortByCount: '$department' }
      ];

      const result = await executor.execute(pipeline);

      // Only active employees grouped by department
      expect(result.length).toBe(3); // engineering, sales, hr
      expect(result[0]._id).toBe('engineering');
      expect(result[0].count).toBe(3); // 3 active engineering (docs 1, 4, 7)
      expect(result[1]._id).toBe('sales');
      expect(result[1].count).toBe(2);
      expect(result[2]._id).toBe('hr');
      expect(result[2].count).toBe(1);
    });

    test('$match with complex filter followed by $sortByCount', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { active: true, level: 'senior' } },
        { $sortByCount: '$department' }
      ];

      const result = await executor.execute(pipeline);

      // Only active senior employees
      expect(result.length).toBe(3);
      // engineering: 2 (docs 1, 4), sales: 1 (doc 6), hr: 1 (doc 5)
      expect(result[0]._id).toBe('engineering');
      expect(result[0].count).toBe(2);
    });
  });

  describe('Empty collection handling', () => {
    test('returns empty array for empty collection', async () => {
      const executor = new PipelineExecutor([]);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$status' }
      ];

      const result = await executor.execute(pipeline);

      expect(result).toEqual([]);
    });

    test('returns empty array when $match filters all documents', async () => {
      const testDocs: Document[] = [
        { _id: '1', status: 'active' },
        { _id: '2', status: 'inactive' },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { status: 'nonexistent' } },
        { $sortByCount: '$status' }
      ];

      const result = await executor.execute(pipeline);

      expect(result).toEqual([]);
    });
  });

  describe('Group by expression', () => {
    const testDocs: Document[] = [
      { _id: '1', status: 'ACTIVE' },
      { _id: '2', status: 'Active' },
      { _id: '3', status: 'active' },
      { _id: '4', status: 'INACTIVE' },
      { _id: '5', status: 'inactive' },
    ];

    test('groups by $toLower expression', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: { $toLower: '$status' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe('active');
      expect(result[0].count).toBe(3);
      expect(result[1]._id).toBe('inactive');
      expect(result[1].count).toBe(2);
    });

    test('groups by $toUpper expression', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: { $toUpper: '$status' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe('ACTIVE');
      expect(result[0].count).toBe(3);
      expect(result[1]._id).toBe('INACTIVE');
      expect(result[1].count).toBe(2);
    });
  });

  describe('Group by numeric values', () => {
    const testDocs: Document[] = [
      { _id: '1', score: 100 },
      { _id: '2', score: 80 },
      { _id: '3', score: 100 },
      { _id: '4', score: 90 },
      { _id: '5', score: 80 },
      { _id: '6', score: 80 },
    ];

    test('groups by numeric field', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$score' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]._id).toBe(80);
      expect(result[0].count).toBe(3);
      expect(result[1]._id).toBe(100);
      expect(result[1].count).toBe(2);
      expect(result[2]._id).toBe(90);
      expect(result[2].count).toBe(1);
    });
  });

  describe('Group by boolean values', () => {
    const testDocs: Document[] = [
      { _id: '1', active: true },
      { _id: '2', active: false },
      { _id: '3', active: true },
      { _id: '4', active: true },
      { _id: '5', active: false },
    ];

    test('groups by boolean field', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$active' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe(true);
      expect(result[0].count).toBe(3);
      expect(result[1]._id).toBe(false);
      expect(result[1].count).toBe(2);
    });
  });

  describe('Single document collection', () => {
    test('handles single document', async () => {
      const testDocs: Document[] = [
        { _id: '1', category: 'single' }
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$category' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('single');
      expect(result[0].count).toBe(1);
    });
  });

  describe('All same values', () => {
    test('handles all documents with same value', async () => {
      const testDocs: Document[] = [
        { _id: '1', status: 'same' },
        { _id: '2', status: 'same' },
        { _id: '3', status: 'same' },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sortByCount: '$status' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('same');
      expect(result[0].count).toBe(3);
    });
  });
});
