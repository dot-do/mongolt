/**
 * $sample Stage Tests
 * Tests for random document selection in aggregation pipeline
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $sample Stage', () => {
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

  describe('$sample stage', () => {
    test('samples fewer documents than collection size', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 3 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Each result should be a valid document from the original set
      for (const doc of result) {
        expect(testDocs.some(d => d._id === doc._id)).toBe(true);
      }
      // Results should be unique
      const ids = result.map(d => d._id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    test('samples more documents than available returns all documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 100 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(6);
      // Should contain all original documents
      const resultIds = new Set(result.map(d => d._id));
      for (const doc of testDocs) {
        expect(resultIds.has(doc._id)).toBe(true);
      }
    });

    test('sample with size 0 returns empty result', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 0 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('sample with size 1 returns single random document', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      // Result should be a valid document from the original set
      expect(testDocs.some(d => d._id === result[0]._id)).toBe(true);
    });

    test('sample preserves document structure', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 2 } }
      ];

      const result = await executor.execute(pipeline);

      for (const doc of result) {
        // Each document should have all original fields
        expect(doc).toHaveProperty('_id');
        expect(doc).toHaveProperty('name');
        expect(doc).toHaveProperty('age');
        expect(doc).toHaveProperty('score');
        // Verify types
        expect(typeof doc._id).toBe('string');
        expect(typeof doc.name).toBe('string');
        expect(typeof doc.age).toBe('number');
        expect(typeof doc.score).toBe('number');
      }
    });

    test('sample with exact collection size returns all documents', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 6 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(6);
      const resultIds = new Set(result.map(d => d._id));
      expect(resultIds.size).toBe(6);
    });

    test('sample from empty collection returns empty array', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        { $sample: { size: 5 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('sample produces different results on multiple executions (randomness)', async () => {
      // Run multiple times and verify we get at least some variation
      const results: string[][] = [];

      for (let i = 0; i < 20; i++) {
        const executor = createExecutor();
        const pipeline: AggregationStage[] = [
          { $sample: { size: 3 } }
        ];
        const result = await executor.execute(pipeline);
        results.push(result.map(d => d._id as string).sort());
      }

      // Convert to strings for comparison
      const resultStrings = results.map(r => r.join(','));
      const uniqueResults = new Set(resultStrings);

      // With 20 iterations and choosing 3 from 6, we should get multiple different combinations
      // There are C(6,3) = 20 possible combinations, so we'd expect variation
      // Allow for some randomness - just verify we don't get the exact same result every time
      expect(uniqueResults.size).toBeGreaterThan(1);
    });
  });

  describe('$sample in aggregation pipeline with other stages', () => {
    test('$match then $sample', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 28 } } },
        { $sample: { size: 2 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      // All results should have age >= 28
      for (const doc of result) {
        expect(doc.age).toBeGreaterThanOrEqual(28);
      }
    });

    test('$sample then $sort', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 4 } },
        { $sort: { name: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(4);
      // Results should be sorted alphabetically by name
      for (let i = 0; i < result.length - 1; i++) {
        expect(result[i].name <= result[i + 1].name).toBe(true);
      }
    });

    test('$sample then $project', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 3 } },
        { $project: { name: 1, score: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      for (const doc of result) {
        expect(doc).toHaveProperty('_id');
        expect(doc).toHaveProperty('name');
        expect(doc).toHaveProperty('score');
        expect(doc).not.toHaveProperty('age');
      }
    });

    test('$sample then $limit', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 5 } },
        { $limit: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
    });

    test('$sample then $count', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 4 } },
        { $count: 'sampledCount' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].sampledCount).toBe(4);
    });

    test('$sample then $group', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $sample: { size: 6 } },
        { $group: { _id: '$age', count: { $sum: 1 } } }
      ];

      const result = await executor.execute(pipeline);

      // Should have grouped by unique ages
      expect(result.length).toBeGreaterThan(0);
      const totalCount = result.reduce((sum, doc) => sum + doc.count, 0);
      expect(totalCount).toBe(6);
    });

    test('$sample in $facet', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $facet: {
            randomSample: [
              { $sample: { size: 3 } }
            ],
            allDocs: [
              { $match: {} }
            ]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].randomSample.length).toBe(3);
      expect(result[0].allDocs.length).toBe(6);
    });
  });

  describe('$sample with complex documents', () => {
    test('sample preserves nested objects', async () => {
      const docsWithNested: Document[] = [
        { _id: '1', user: { name: 'Alice', profile: { level: 5 } } },
        { _id: '2', user: { name: 'Bob', profile: { level: 10 } } },
        { _id: '3', user: { name: 'Charlie', profile: { level: 3 } } },
      ];
      const executor = createExecutor(docsWithNested);
      const pipeline: AggregationStage[] = [
        { $sample: { size: 2 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      for (const doc of result) {
        expect(doc.user).toBeDefined();
        expect(doc.user.name).toBeDefined();
        expect(doc.user.profile).toBeDefined();
        expect(doc.user.profile.level).toBeDefined();
      }
    });

    test('sample preserves arrays', async () => {
      const docsWithArrays: Document[] = [
        { _id: '1', tags: ['a', 'b', 'c'] },
        { _id: '2', tags: ['d', 'e'] },
        { _id: '3', tags: ['f'] },
      ];
      const executor = createExecutor(docsWithArrays);
      const pipeline: AggregationStage[] = [
        { $sample: { size: 2 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      for (const doc of result) {
        expect(Array.isArray(doc.tags)).toBe(true);
      }
    });
  });
});
