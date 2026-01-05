/**
 * $merge Stage Tests
 *
 * The $merge stage writes the results of the aggregation pipeline to a specified collection
 * with more control than $out. It supports different behaviors for matching and non-matching
 * documents through whenMatched and whenNotMatched options.
 *
 * Since PipelineExecutor operates on in-memory documents without direct database access,
 * it returns documents with metadata indicating the target collection and merge options.
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $merge Stage', () => {
  const testDocs: Document[] = [
    { _id: '1', name: 'Alice', age: 30, department: 'Engineering' },
    { _id: '2', name: 'Bob', age: 25, department: 'Marketing' },
    { _id: '3', name: 'Charlie', age: 35, department: 'Engineering' },
    { _id: '4', name: 'Diana', age: 28, department: 'Sales' },
    { _id: '5', name: 'Eve', age: 32, department: 'Engineering' },
  ];

  describe('Simple string form { $merge: "collection" }', () => {
    test('returns all documents with $merge metadata', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $merge: 'outputCollection' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);
      expect(result[0].name).toBe('Alice');

      // Check $merge metadata
      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta).toBeDefined();
      expect(mergeMeta?.into.coll).toBe('outputCollection');
      expect(mergeMeta?.into.db).toBeUndefined();
      // Check default options
      expect(mergeMeta?.on).toBe('_id');
      expect(mergeMeta?.whenMatched).toBe('merge');
      expect(mergeMeta?.whenNotMatched).toBe('insert');
    });

    test('preserves documents unchanged', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $merge: 'backup' }
      ];

      const result = await executor.execute(pipeline);

      // Documents should be unchanged
      expect(result[0]).toEqual({ _id: '1', name: 'Alice', age: 30, department: 'Engineering' });
      expect(result[1]).toEqual({ _id: '2', name: 'Bob', age: 25, department: 'Marketing' });
    });
  });

  describe('Full form with all options specified', () => {
    test('returns documents with full merge options', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'targetCollection',
            on: 'name',
            whenMatched: 'replace',
            whenNotMatched: 'discard'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta).toBeDefined();
      expect(mergeMeta?.into.coll).toBe('targetCollection');
      expect(mergeMeta?.on).toBe('name');
      expect(mergeMeta?.whenMatched).toBe('replace');
      expect(mergeMeta?.whenNotMatched).toBe('discard');
    });

    test('works with { db, coll } object for into', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: { db: 'archiveDb', coll: 'archivedUsers' },
            on: '_id',
            whenMatched: 'keepExisting',
            whenNotMatched: 'insert'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta).toBeDefined();
      expect(mergeMeta?.into.db).toBe('archiveDb');
      expect(mergeMeta?.into.coll).toBe('archivedUsers');
      expect(mergeMeta?.whenMatched).toBe('keepExisting');
    });

    test('works with array of fields for on', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'employees',
            on: ['name', 'department'],
            whenMatched: 'merge',
            whenNotMatched: 'insert'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.on).toEqual(['name', 'department']);
    });

    test('works with whenMatched: fail', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'newCollection',
            whenMatched: 'fail',
            whenNotMatched: 'insert'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.whenMatched).toBe('fail');
    });

    test('works with whenNotMatched: fail', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'existingCollection',
            whenMatched: 'replace',
            whenNotMatched: 'fail'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.whenNotMatched).toBe('fail');
    });
  });

  describe('Default options behavior', () => {
    test('defaults on to _id when not specified', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'collection',
            whenMatched: 'replace'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.on).toBe('_id');
    });

    test('defaults whenMatched to merge when not specified', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'collection',
            whenNotMatched: 'discard'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.whenMatched).toBe('merge');
    });

    test('defaults whenNotMatched to insert when not specified', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: 'collection',
            whenMatched: 'replace'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.whenNotMatched).toBe('insert');
    });
  });

  describe('$merge after other pipeline stages', () => {
    test('$merge after $match', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { department: 'Engineering' } },
        { $merge: 'engineers' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // Only engineers
      expect(result.every(doc => doc.department === 'Engineering')).toBe(true);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.into.coll).toBe('engineers');
    });

    test('$merge after $project', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $project: { name: 1, department: 1 } },
        { $merge: 'simplified' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5);
      expect(result[0]).toHaveProperty('_id');
      expect(result[0]).toHaveProperty('name');
      expect(result[0]).toHaveProperty('department');
      expect(result[0]).not.toHaveProperty('age');

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.into.coll).toBe('simplified');
    });

    test('$merge after $group', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$department',
            count: { $sum: 1 },
            avgAge: { $avg: '$age' }
          }
        },
        {
          $merge: {
            into: 'departmentStats',
            on: '_id',
            whenMatched: 'replace'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // 3 departments
      expect(result.every(doc => doc._id && typeof doc.count === 'number')).toBe(true);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.into.coll).toBe('departmentStats');
      expect(mergeMeta?.whenMatched).toBe('replace');
    });

    test('$merge after $sort and $limit', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $sort: { age: -1 } },
        { $limit: 3 },
        { $merge: 'top3Oldest' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].name).toBe('Charlie'); // age 35
      expect(result[1].name).toBe('Eve'); // age 32
      expect(result[2].name).toBe('Alice'); // age 30

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.into.coll).toBe('top3Oldest');
    });

    test('$merge after complex pipeline', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 28 } } },
        { $addFields: { senior: true } },
        { $project: { name: 1, department: 1, senior: 1 } },
        { $sort: { name: 1 } },
        {
          $merge: {
            into: { db: 'reporting', coll: 'seniorEmployees' },
            on: 'name',
            whenMatched: 'merge',
            whenNotMatched: 'insert'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(4); // 4 employees >= 28
      expect(result.every(doc => doc.senior === true)).toBe(true);
      expect(result[0].name).toBe('Alice');

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.into.db).toBe('reporting');
      expect(mergeMeta?.into.coll).toBe('seniorEmployees');
      expect(mergeMeta?.on).toBe('name');
    });
  });

  describe('$merge with empty results', () => {
    test('$merge with no matching documents', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { department: 'NonExistent' } },
        { $merge: 'emptyCollection' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta?.into.coll).toBe('emptyCollection');
    });
  });

  describe('$merge metadata is non-enumerable', () => {
    test('__$merge__ property is not visible in iteration', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $merge: 'testCollection' }
      ];

      const result = await executor.execute(pipeline);

      // The __$merge__ property should not appear in Object.keys
      expect(Object.keys(result)).not.toContain('__$merge__');

      // But getMergeMetadata should still work
      expect(PipelineExecutor.getMergeMetadata(result)).toBeDefined();
    });

    test('documents do not contain $merge metadata', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $merge: 'testCollection' }
      ];

      const result = await executor.execute(pipeline);

      // Individual documents should not have the metadata
      for (const doc of result) {
        expect((doc as any).__$merge__).toBeUndefined();
      }
    });
  });

  describe('getMergeMetadata static method', () => {
    test('returns undefined when no $merge stage was used', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { department: 'Engineering' } }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta).toBeUndefined();
    });

    test('returns correct metadata for string $merge', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $merge: 'myCollection' }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta).toEqual({
        into: { coll: 'myCollection' },
        on: '_id',
        whenMatched: 'merge',
        whenNotMatched: 'insert'
      });
    });

    test('returns correct metadata for full $merge options', async () => {
      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $merge: {
            into: { db: 'targetDb', coll: 'targetColl' },
            on: ['field1', 'field2'],
            whenMatched: 'replace',
            whenNotMatched: 'discard'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const mergeMeta = PipelineExecutor.getMergeMetadata(result);
      expect(mergeMeta).toEqual({
        into: { db: 'targetDb', coll: 'targetColl' },
        on: ['field1', 'field2'],
        whenMatched: 'replace',
        whenNotMatched: 'discard'
      });
    });
  });
});

describe('$merge with Documents from Previous Stages', () => {
  test('documents are deep copied in $merge', async () => {
    const originalDocs: Document[] = [
      { _id: '1', data: { nested: { value: 'original' } } }
    ];

    const executor = new PipelineExecutor(originalDocs);
    const pipeline: AggregationStage[] = [
      { $merge: 'output' }
    ];

    const result = await executor.execute(pipeline);

    // Modify the result
    result[0].data.nested.value = 'modified';

    // Original should be unchanged (if deep copy is working)
    expect(originalDocs[0].data.nested.value).toBe('original');
  });
});

describe('$merge vs $out comparison', () => {
  test('$merge provides more options than $out', async () => {
    const docs: Document[] = [
      { _id: '1', name: 'Test' }
    ];

    const executor1 = new PipelineExecutor(docs);
    const outResult = await executor1.execute([{ $out: 'collection' }]);

    const executor2 = new PipelineExecutor(docs);
    const mergeResult = await executor2.execute([{ $merge: 'collection' }]);

    // $out only has collection info
    const outMeta = PipelineExecutor.getOutMetadata(outResult);
    expect(outMeta).toEqual({ coll: 'collection' });

    // $merge has additional options
    const mergeMeta = PipelineExecutor.getMergeMetadata(mergeResult);
    expect(mergeMeta?.into.coll).toBe('collection');
    expect(mergeMeta?.on).toBeDefined();
    expect(mergeMeta?.whenMatched).toBeDefined();
    expect(mergeMeta?.whenNotMatched).toBeDefined();
  });
});
