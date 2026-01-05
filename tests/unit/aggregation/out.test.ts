/**
 * $out Stage Tests
 *
 * The $out stage writes the results of the aggregation pipeline to a specified collection.
 * Since PipelineExecutor operates on in-memory documents without direct database access,
 * it returns documents with metadata indicating the target collection.
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $out Stage', () => {
  const testDocs: Document[] = [
    { _id: '1', name: 'Alice', age: 30, department: 'Engineering' },
    { _id: '2', name: 'Bob', age: 25, department: 'Marketing' },
    { _id: '3', name: 'Charlie', age: 35, department: 'Engineering' },
    { _id: '4', name: 'Diana', age: 28, department: 'Sales' },
    { _id: '5', name: 'Eve', age: 32, department: 'Engineering' },
  ];

  describe('Basic $out with string collection name', () => {
    test('returns all documents with $out metadata', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: 'outputCollection' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);
      expect(result[0].name).toBe('Alice');

      // Check $out metadata
      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta).toBeDefined();
      expect(outMeta?.coll).toBe('outputCollection');
      expect(outMeta?.db).toBeUndefined();
    });

    test('preserves documents unchanged', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: 'backup' }
      ];

      const result = await executor.execute(pipeline);

      // Documents should be unchanged
      expect(result[0]).toEqual({ _id: '1', name: 'Alice', age: 30, department: 'Engineering' });
      expect(result[1]).toEqual({ _id: '2', name: 'Bob', age: 25, department: 'Marketing' });
    });
  });

  describe('$out with { db, coll } object', () => {
    test('returns documents with full db/coll metadata', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: { db: 'archiveDb', coll: 'archivedUsers' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta).toBeDefined();
      expect(outMeta?.db).toBe('archiveDb');
      expect(outMeta?.coll).toBe('archivedUsers');
    });

    test('works with different database', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: { db: 'otherDatabase', coll: 'users_backup' } }
      ];

      const result = await executor.execute(pipeline);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.db).toBe('otherDatabase');
      expect(outMeta?.coll).toBe('users_backup');
    });
  });

  describe('$out after other pipeline stages', () => {
    test('$out after $match', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { department: 'Engineering' } },
        { $out: 'engineers' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // Only engineers
      expect(result.every(doc => doc.department === 'Engineering')).toBe(true);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.coll).toBe('engineers');
    });

    test('$out after $project', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $project: { name: 1, department: 1 } },
        { $out: 'simplified' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);
      expect(result[0]).toHaveProperty('_id');
      expect(result[0]).toHaveProperty('name');
      expect(result[0]).toHaveProperty('department');
      expect(result[0]).not.toHaveProperty('age');

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.coll).toBe('simplified');
    });

    test('$out after $group', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$department',
            count: { $sum: 1 },
            avgAge: { $avg: '$age' }
          }
        },
        { $out: 'departmentStats' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // 3 departments
      expect(result.every(doc => doc._id && typeof doc.count === 'number')).toBe(true);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.coll).toBe('departmentStats');
    });

    test('$out after $sort and $limit', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sort: { age: -1 } },
        { $limit: 3 },
        { $out: 'top3Oldest' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].name).toBe('Charlie'); // age 35
      expect(result[1].name).toBe('Eve'); // age 32
      expect(result[2].name).toBe('Alice'); // age 30

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.coll).toBe('top3Oldest');
    });

    test('$out after complex pipeline', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 28 } } },
        { $addFields: { senior: true } },
        { $project: { name: 1, department: 1, senior: 1 } },
        { $sort: { name: 1 } },
        { $out: { db: 'reporting', coll: 'seniorEmployees' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(4); // 4 employees >= 28
      expect(result.every(doc => doc.senior === true)).toBe(true);
      expect(result[0].name).toBe('Alice');

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.db).toBe('reporting');
      expect(outMeta?.coll).toBe('seniorEmployees');
    });
  });

  describe('$out with empty results', () => {
    test('$out with no matching documents', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { department: 'NonExistent' } },
        { $out: 'emptyCollection' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta?.coll).toBe('emptyCollection');
    });
  });

  describe('$out metadata is non-enumerable', () => {
    test('__$out__ property is not visible in iteration', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: 'testCollection' }
      ];

      const result = await executor.execute(pipeline);

      // The __$out__ property should not appear in Object.keys
      expect(Object.keys(result)).not.toContain('__$out__');

      // But getOutMetadata should still work
      expect(PipelineExecutor.getOutMetadata(result)).toBeDefined();
    });

    test('documents do not contain $out metadata', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: 'testCollection' }
      ];

      const result = await executor.execute(pipeline);

      // Individual documents should not have the metadata
      for (const doc of result) {
        expect(doc.__$out__).toBeUndefined();
      }
    });
  });

  describe('getOutMetadata static method', () => {
    test('returns undefined when no $out stage was used', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { department: 'Engineering' } }
      ];

      const result = await executor.execute(pipeline);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta).toBeUndefined();
    });

    test('returns correct metadata for string $out', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: 'myCollection' }
      ];

      const result = await executor.execute(pipeline);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta).toEqual({ coll: 'myCollection' });
    });

    test('returns correct metadata for object $out', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $out: { db: 'targetDb', coll: 'targetColl' } }
      ];

      const result = await executor.execute(pipeline);

      const outMeta = PipelineExecutor.getOutMetadata(result);
      expect(outMeta).toEqual({ db: 'targetDb', coll: 'targetColl' });
    });
  });
});

describe('$out with Documents from Previous Stages', () => {
  test('documents are deep copied in $out', async () => {
    const originalDocs: Document[] = [
      { _id: '1', data: { nested: { value: 'original' } } }
    ];

    const executor = new PipelineExecutor(originalDocs);
    const pipeline: AggregationStage[] = [
      { $out: 'output' }
    ];

    const result = await executor.execute(pipeline);

    // Modify the result
    result[0].data.nested.value = 'modified';

    // Original should be unchanged (if deep copy is working)
    expect(originalDocs[0].data.nested.value).toBe('original');
  });
});
