/**
 * $unset Stage Tests
 * Tests for the $unset aggregation pipeline stage that removes fields from documents
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $unset Stage', () => {
  const testDocs: Document[] = [
    {
      _id: '1',
      name: 'Alice',
      email: 'alice@example.com',
      age: 30,
      address: {
        city: 'New York',
        zip: '10001',
        country: 'USA'
      },
      tags: ['developer', 'manager']
    },
    {
      _id: '2',
      name: 'Bob',
      email: 'bob@example.com',
      age: 25,
      address: {
        city: 'Los Angeles',
        zip: '90001',
        country: 'USA'
      },
      tags: ['designer']
    },
    {
      _id: '3',
      name: 'Charlie',
      email: 'charlie@example.com',
      age: 35,
      address: {
        city: 'Chicago',
        zip: '60601',
        country: 'USA'
      },
      tags: ['backend', 'devops']
    }
  ];

  function createExecutor(docs: Document[] = testDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('single field unset', () => {
    test('unsets single top-level field with string syntax', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'email' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Email should be removed
      expect(result[0].email).toBeUndefined();
      expect(result[1].email).toBeUndefined();
      expect(result[2].email).toBeUndefined();
      // Other fields should be preserved
      expect(result[0].name).toBe('Alice');
      expect(result[0].age).toBe(30);
      expect(result[0]._id).toBe('1');
    });

    test('unsets _id field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: '_id' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]._id).toBeUndefined();
      expect(result[0].name).toBe('Alice');
    });
  });

  describe('multiple fields unset', () => {
    test('unsets multiple fields with array syntax', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: ['email', 'age'] }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Both email and age should be removed
      expect(result[0].email).toBeUndefined();
      expect(result[0].age).toBeUndefined();
      expect(result[1].email).toBeUndefined();
      expect(result[1].age).toBeUndefined();
      // Other fields should be preserved
      expect(result[0].name).toBe('Alice');
      expect(result[0]._id).toBe('1');
      expect(result[0].tags).toEqual(['developer', 'manager']);
    });

    test('unsets multiple fields including nested fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: ['email', 'address.zip', 'tags'] }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].email).toBeUndefined();
      expect(result[0].tags).toBeUndefined();
      expect(result[0].address.zip).toBeUndefined();
      // Other nested fields should be preserved
      expect(result[0].address.city).toBe('New York');
      expect(result[0].address.country).toBe('USA');
    });
  });

  describe('nested field unset', () => {
    test('unsets nested field with dot notation', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'address.city' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Nested city should be removed
      expect(result[0].address.city).toBeUndefined();
      // Other nested fields should be preserved
      expect(result[0].address.zip).toBe('10001');
      expect(result[0].address.country).toBe('USA');
    });

    test('unsets multiple nested fields with array syntax', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: ['address.city', 'address.country'] }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].address.city).toBeUndefined();
      expect(result[0].address.country).toBeUndefined();
      // zip should remain
      expect(result[0].address.zip).toBe('10001');
    });

    test('unsets entire nested object', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'address' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].address).toBeUndefined();
      // Other fields should be preserved
      expect(result[0].name).toBe('Alice');
      expect(result[0].email).toBe('alice@example.com');
    });
  });

  describe('non-existent field unset', () => {
    test('unset non-existent field is a no-op (no error)', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'nonExistentField' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // All original fields should be preserved
      expect(result[0].name).toBe('Alice');
      expect(result[0].email).toBe('alice@example.com');
      expect(result[0].age).toBe(30);
    });

    test('unset non-existent nested field is a no-op (no error)', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'address.nonExistent' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Address and its fields should be preserved
      expect(result[0].address.city).toBe('New York');
      expect(result[0].address.zip).toBe('10001');
    });

    test('unset field in non-existent parent is a no-op', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'nonExistent.child' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Document should be unchanged
      expect(result[0].name).toBe('Alice');
      expect(result[0].address.city).toBe('New York');
    });

    test('unset mix of existing and non-existing fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: ['email', 'nonExistent', 'address.city', 'address.fake'] }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // Existing fields should be removed
      expect(result[0].email).toBeUndefined();
      expect(result[0].address.city).toBeUndefined();
      // Other fields preserved
      expect(result[0].name).toBe('Alice');
      expect(result[0].address.zip).toBe('10001');
    });
  });

  describe('preserves other fields', () => {
    test('unset preserves all other top-level fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'age' }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toEqual({
        _id: '1',
        name: 'Alice',
        email: 'alice@example.com',
        address: {
          city: 'New York',
          zip: '10001',
          country: 'USA'
        },
        tags: ['developer', 'manager']
      });
    });

    test('unset does not mutate original documents', async () => {
      const originalDocs: Document[] = [
        { _id: '1', name: 'Test', field: 'value' }
      ];
      const executor = createExecutor(originalDocs);
      const pipeline: AggregationStage[] = [
        { $unset: 'field' }
      ];

      const result = await executor.execute(pipeline);

      // Original should still have the field
      expect(originalDocs[0].field).toBe('value');
      // Result should not have the field
      expect(result[0].field).toBeUndefined();
    });
  });

  describe('combined with other pipeline stages', () => {
    test('$match followed by $unset', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 30 } } },
        { $unset: ['email', 'tags'] }
      ];

      const result = await executor.execute(pipeline);

      // Should only include Alice and Charlie (age >= 30)
      expect(result.length).toBe(2);
      expect(result[0].name).toBe('Alice');
      expect(result[1].name).toBe('Charlie');
      // Email and tags should be removed
      expect(result[0].email).toBeUndefined();
      expect(result[0].tags).toBeUndefined();
    });

    test('$addFields followed by $unset', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: { tempField: 'temporary', status: 'active' } },
        { $unset: ['tempField', 'age'] }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      // tempField should be added then removed
      expect(result[0].tempField).toBeUndefined();
      // age should be removed
      expect(result[0].age).toBeUndefined();
      // status should remain (added but not removed)
      expect(result[0].status).toBe('active');
    });

    test('$unset followed by $project', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'address' },
        { $project: { name: 1, email: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]).toEqual({
        _id: '1',
        name: 'Alice',
        email: 'alice@example.com'
      });
    });

    test('$unset followed by $sort and $limit', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: ['email', 'tags', 'address'] },
        { $sort: { age: -1 } },
        { $limit: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      // Sorted by age descending: Charlie (35), Alice (30)
      expect(result[0].name).toBe('Charlie');
      expect(result[1].name).toBe('Alice');
      // Removed fields should not exist
      expect(result[0].email).toBeUndefined();
      expect(result[0].tags).toBeUndefined();
      expect(result[0].address).toBeUndefined();
    });

    test('$group followed by $unset', async () => {
      const docs: Document[] = [
        { _id: '1', category: 'A', value: 10 },
        { _id: '2', category: 'A', value: 20 },
        { _id: '3', category: 'B', value: 30 }
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $group: { _id: '$category', total: { $sum: '$value' }, count: { $sum: 1 } } },
        { $unset: 'count' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      // count should be removed
      expect(result.find(d => d._id === 'A')?.count).toBeUndefined();
      expect(result.find(d => d._id === 'B')?.count).toBeUndefined();
      // total should remain
      expect(result.find(d => d._id === 'A')?.total).toBe(30);
      expect(result.find(d => d._id === 'B')?.total).toBe(30);
    });
  });

  describe('edge cases', () => {
    test('unset with empty array does nothing', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: [] }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]).toEqual(testDocs[0]);
    });

    test('unset on empty document collection returns empty array', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        { $unset: 'field' }
      ];

      const result = await executor.execute(pipeline);

      expect(result).toEqual([]);
    });

    test('unset array field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unset: 'tags' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].tags).toBeUndefined();
      expect(result[1].tags).toBeUndefined();
    });

    test('deeply nested field unset', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level1: {
            level2: {
              level3: {
                value: 'deep',
                other: 'keep'
              }
            }
          }
        }
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $unset: 'level1.level2.level3.value' }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].level1.level2.level3.value).toBeUndefined();
      expect(result[0].level1.level2.level3.other).toBe('keep');
    });
  });
});
