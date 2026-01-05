/**
 * $match Stage Tests
 * TDD: RED phase - Tests for $match in aggregation pipeline
 *
 * Unit tests for the PipelineExecutor $match stage implementation.
 * These tests operate on the PipelineExecutor directly to test
 * the aggregation logic in isolation.
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $match Stage', () => {
  // Test data
  const testDocs: Document[] = [
    { _id: '1', name: 'Alice', age: 25, status: 'active', department: 'engineering' },
    { _id: '2', name: 'Bob', age: 30, status: 'active', department: 'sales' },
    { _id: '3', name: 'Charlie', age: 35, status: 'inactive', department: 'engineering' },
    { _id: '4', name: 'Diana', age: 28, status: 'active', department: 'marketing' },
    { _id: '5', name: 'Eve', age: 22, status: 'inactive', department: 'engineering' },
  ];

  // Create executor with test documents
  function createExecutor(docs: Document[] = testDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('Basic $match filtering', () => {
    test('$match filters documents by exact value', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { status: 'active' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result.every((d: Document) => d.status === 'active')).toBe(true);
    });

    test('$match filters documents by multiple fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { status: 'active', department: 'engineering' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].name).toBe('Alice');
    });

    test('$match with empty filter returns all documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: {} }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);
    });
  });

  describe('$match with comparison operators', () => {
    test('$match with $gt operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gt: 28 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.every((d: Document) => d.age > 28)).toBe(true);
    });

    test('$match with $gte operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 28 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result.every((d: Document) => d.age >= 28)).toBe(true);
    });

    test('$match with $lt operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $lt: 28 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.every((d: Document) => d.age < 28)).toBe(true);
    });

    test('$match with $lte operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $lte: 28 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result.every((d: Document) => d.age <= 28)).toBe(true);
    });

    test('$match with $ne operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { status: { $ne: 'active' } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.every((d: Document) => d.status !== 'active')).toBe(true);
    });

    test('$match with $in operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { department: { $in: ['engineering', 'marketing'] } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(4);
      expect(result.every((d: Document) =>
        d.department === 'engineering' || d.department === 'marketing'
      )).toBe(true);
    });

    test('$match with $nin operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { department: { $nin: ['engineering', 'marketing'] } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].department).toBe('sales');
    });

    test('$match with range query ($gt and $lt)', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gt: 24, $lt: 32 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result.every((d: Document) => d.age > 24 && d.age < 32)).toBe(true);
    });
  });

  describe('$match with logical operators', () => {
    test('$match with $or operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { $or: [{ status: 'inactive' }, { department: 'sales' }] } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
    });

    test('$match with $and operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { $and: [{ status: 'active' }, { age: { $gte: 25 } }] } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result.every((d: Document) => d.status === 'active' && d.age >= 25)).toBe(true);
    });

    test('$match with $nor operator', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { $nor: [{ status: 'active' }, { department: 'engineering' }] } }
      ];

      const result = await executor.execute(pipeline);

      // Should match documents that are NOT (active OR engineering)
      expect(result.length).toBe(0); // All docs are either active or engineering or both
    });

    test('$match with combined field and logical operators', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $match: {
            department: 'engineering',
            $or: [{ status: 'active' }, { age: { $lt: 25 } }]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2); // Alice (active) and Eve (age < 25)
    });
  });

  describe('$match at different positions in pipeline', () => {
    test('$match as first stage', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { status: 'active' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
    });

    test('multiple $match stages', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { status: 'active' } },
        { $match: { age: { $gte: 28 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.every((d: Document) => d.status === 'active' && d.age >= 28)).toBe(true);
    });
  });

  describe('$match edge cases', () => {
    test('$match with no matching documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { status: 'deleted' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('$match on _id field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { _id: '1' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('1');
      expect(result[0].name).toBe('Alice');
    });

    test('$match with empty documents array', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        { $match: { status: 'active' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('$match with nested field', async () => {
      const docsWithNested: Document[] = [
        { _id: '1', user: { profile: { name: 'Alice' } } },
        { _id: '2', user: { profile: { name: 'Bob' } } },
      ];
      const executor = createExecutor(docsWithNested);
      const pipeline: AggregationStage[] = [
        { $match: { 'user.profile.name': 'Alice' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].user.profile.name).toBe('Alice');
    });

    test('$match with null value', async () => {
      const docsWithNull: Document[] = [
        { _id: '1', value: null },
        { _id: '2', value: 'something' },
        { _id: '3', value: null },
      ];
      const executor = createExecutor(docsWithNull);
      const pipeline: AggregationStage[] = [
        { $match: { value: null } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
    });

    test('$match preserves document structure', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { name: 'Alice' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]).toEqual({
        _id: '1',
        name: 'Alice',
        age: 25,
        status: 'active',
        department: 'engineering'
      });
    });
  });
});
