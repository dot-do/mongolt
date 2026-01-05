/**
 * $sort, $limit, $skip Stage Tests
 * Tests for sorting and pagination in aggregation pipeline
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $sort, $limit, $skip Stages', () => {
  // Test data
  const testDocs: Document[] = [
    { _id: '1', name: 'Alice', age: 25, score: 85 },
    { _id: '2', name: 'Bob', age: 30, score: 92 },
    { _id: '3', name: 'Charlie', age: 35, score: 78 },
    { _id: '4', name: 'Diana', age: 28, score: 95 },
    { _id: '5', name: 'Eve', age: 22, score: 88 },
    { _id: '6', name: 'Frank', age: 28, score: 82 },
  ];

  // Create executor with test documents
  function createExecutor(docs: Document[] = testDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('$sort stage', () => {
    test('sorts by single field ascending', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sort: { age: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(6);
      expect(result[0].name).toBe('Eve');   // age 22
      expect(result[1].name).toBe('Alice'); // age 25
      expect(result[5].name).toBe('Charlie'); // age 35
    });

    test('sorts by single field descending', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sort: { score: -1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].name).toBe('Diana');   // score 95
      expect(result[1].name).toBe('Bob');     // score 92
      expect(result[5].name).toBe('Charlie'); // score 78
    });

    test('sorts by multiple fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sort: { age: 1, score: -1 } }
      ];

      const result = await executor.execute(pipeline);

      // First by age ascending, then by score descending
      expect(result[0].name).toBe('Eve');   // age 22
      expect(result[1].name).toBe('Alice'); // age 25
      // Diana and Frank both age 28, Diana has higher score (95 vs 82)
      expect(result[2].name).toBe('Diana'); // age 28, score 95
      expect(result[3].name).toBe('Frank'); // age 28, score 82
    });

    test('sorts strings alphabetically', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sort: { name: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].name).toBe('Alice');
      expect(result[1].name).toBe('Bob');
      expect(result[5].name).toBe('Frank');
    });

    test('handles null/undefined values in sort', async () => {
      const docsWithNull: Document[] = [
        { _id: '1', value: 10 },
        { _id: '2', value: null },
        { _id: '3', value: 30 },
        { _id: '4' }, // undefined value
      ];
      const executor = createExecutor(docsWithNull);
      const pipeline: AggregationStage[] = [
        { $sort: { value: 1 } }
      ];

      const result = await executor.execute(pipeline);

      // Numbers first, null/undefined last
      expect(result[0].value).toBe(10);
      expect(result[1].value).toBe(30);
    });
  });

  describe('$limit stage', () => {
    test('limits to specified number of documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $limit: 3 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]._id).toBe('1');
      expect(result[2]._id).toBe('3');
    });

    test('returns all documents if limit exceeds count', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $limit: 100 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(6);
    });

    test('limit of 0 returns empty array', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $limit: 0 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });
  });

  describe('$skip stage', () => {
    test('skips specified number of documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $skip: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(4);
      expect(result[0]._id).toBe('3');
    });

    test('returns empty if skip exceeds count', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $skip: 100 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('skip of 0 returns all documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $skip: 0 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(6);
    });
  });

  describe('Combined $sort, $limit, $skip', () => {
    test('$sort then $limit', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sort: { score: -1 } },
        { $limit: 3 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].name).toBe('Diana'); // score 95
      expect(result[1].name).toBe('Bob');   // score 92
      expect(result[2].name).toBe('Eve');   // score 88
    });

    test('$sort then $skip then $limit (pagination)', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sort: { score: -1 } },
        { $skip: 2 },
        { $limit: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0].name).toBe('Eve');   // score 88 (3rd highest)
      expect(result[1].name).toBe('Alice'); // score 85 (4th highest)
    });

    test('$match then $sort then $limit', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 25 } } },
        { $sort: { score: -1 } },
        { $limit: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      // Diana (95) and Bob (92) are the top 2 among age >= 25
      expect(result[0].name).toBe('Diana');
      expect(result[1].name).toBe('Bob');
    });
  });

  describe('With $group', () => {
    test('$group then $sort', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$age',
            avgScore: { $avg: '$score' }
          }
        },
        { $sort: { avgScore: -1 } }
      ];

      const result = await executor.execute(pipeline);

      // Sort by average score descending
      // Bob (30) has score 92, Diana+Frank (28) avg 88.5, etc.
      expect(result[0]._id).toBe(30); // Bob has score 92
      expect(result[0].avgScore).toBe(92);
    });

    test('$group then $sort then $limit', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$age',
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 1 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe(28); // Two people are 28 (Diana and Frank)
      expect(result[0].count).toBe(2);
    });
  });
});
