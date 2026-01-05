/**
 * $project Stage Tests
 * TDD: RED phase - Tests for $project in aggregation pipeline
 *
 * The $project stage reshapes documents by:
 * - Including specific fields (field: 1)
 * - Excluding specific fields (field: 0)
 * - Creating computed fields (field: expression)
 * - Renaming fields (newName: "$oldName")
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $project Stage', () => {
  // Test data
  const testDocs: Document[] = [
    {
      _id: '1',
      firstName: 'Alice',
      lastName: 'Smith',
      age: 25,
      email: 'alice@example.com',
      password: 'secret123',
      profile: {
        bio: 'Developer',
        interests: ['coding', 'reading'],
      },
    },
    {
      _id: '2',
      firstName: 'Bob',
      lastName: 'Jones',
      age: 30,
      email: 'bob@example.com',
      password: 'secret456',
      profile: {
        bio: 'Designer',
        interests: ['art', 'music'],
      },
    },
  ];

  // Create executor with test documents
  function createExecutor(docs: Document[] = testDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('Field inclusion (field: 1)', () => {
    test('includes only specified fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { firstName: 1, age: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      // _id is included by default
      expect(result[0]).toHaveProperty('_id');
      expect(result[0]).toHaveProperty('firstName');
      expect(result[0]).toHaveProperty('age');
      expect(result[0]).not.toHaveProperty('lastName');
      expect(result[0]).not.toHaveProperty('email');
      expect(result[0]).not.toHaveProperty('password');
    });

    test('includes _id by default when including other fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { firstName: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('_id', '1');
      expect(result[0]).toHaveProperty('firstName', 'Alice');
      expect(Object.keys(result[0]).length).toBe(2);
    });

    test('includes nested fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { firstName: 1, 'profile.bio': 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('firstName');
      expect(result[0]).toHaveProperty('profile');
      expect(result[0].profile).toHaveProperty('bio');
      expect(result[0].profile).not.toHaveProperty('interests');
    });
  });

  describe('Field exclusion (field: 0)', () => {
    test('excludes specified fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { password: 0 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).not.toHaveProperty('password');
      expect(result[0]).toHaveProperty('firstName');
      expect(result[0]).toHaveProperty('email');
    });

    test('excludes multiple fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { password: 0, email: 0 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).not.toHaveProperty('password');
      expect(result[0]).not.toHaveProperty('email');
      expect(result[0]).toHaveProperty('firstName');
      expect(result[0]).toHaveProperty('lastName');
    });

    test('excludes _id when explicitly set to 0', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { _id: 0, firstName: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).not.toHaveProperty('_id');
      expect(result[0]).toHaveProperty('firstName', 'Alice');
      expect(Object.keys(result[0]).length).toBe(1);
    });

    test('excludes nested fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { 'profile.bio': 0, password: 0 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('profile');
      expect(result[0].profile).not.toHaveProperty('bio');
      expect(result[0].profile).toHaveProperty('interests');
    });
  });

  describe('Field renaming ("$field")', () => {
    test('renames field using $ reference', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { _id: 0, name: '$firstName' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).not.toHaveProperty('firstName');
      expect(result[0]).toHaveProperty('name', 'Alice');
    });

    test('renames nested field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { _id: 0, bio: '$profile.bio' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('bio', 'Developer');
      expect(result[0]).not.toHaveProperty('profile');
    });
  });

  describe('Computed fields', () => {
    test('$concat concatenates strings', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            fullName: { $concat: ['$firstName', ' ', '$lastName'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('fullName', 'Alice Smith');
      expect(result[1]).toHaveProperty('fullName', 'Bob Jones');
    });

    test('$add adds numbers', async () => {
      const docsWithNumbers: Document[] = [
        { _id: '1', a: 10, b: 5 },
        { _id: '2', a: 20, b: 15 },
      ];
      const executor = createExecutor(docsWithNumbers);
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            sum: { $add: ['$a', '$b'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('sum', 15);
      expect(result[1]).toHaveProperty('sum', 35);
    });

    test('$subtract subtracts numbers', async () => {
      const docsWithNumbers: Document[] = [
        { _id: '1', a: 10, b: 5 },
        { _id: '2', a: 20, b: 15 },
      ];
      const executor = createExecutor(docsWithNumbers);
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            diff: { $subtract: ['$a', '$b'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('diff', 5);
      expect(result[1]).toHaveProperty('diff', 5);
    });

    test('$multiply multiplies numbers', async () => {
      const docsWithNumbers: Document[] = [
        { _id: '1', a: 10, b: 5 },
        { _id: '2', a: 20, b: 15 },
      ];
      const executor = createExecutor(docsWithNumbers);
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            product: { $multiply: ['$a', '$b'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('product', 50);
      expect(result[1]).toHaveProperty('product', 300);
    });

    test('$divide divides numbers', async () => {
      const docsWithNumbers: Document[] = [
        { _id: '1', a: 10, b: 5 },
        { _id: '2', a: 20, b: 4 },
      ];
      const executor = createExecutor(docsWithNumbers);
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            quotient: { $divide: ['$a', '$b'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('quotient', 2);
      expect(result[1]).toHaveProperty('quotient', 5);
    });

    test('$toLower converts string to lowercase', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            nameLower: { $toLower: '$firstName' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('nameLower', 'alice');
      expect(result[1]).toHaveProperty('nameLower', 'bob');
    });

    test('$toUpper converts string to uppercase', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            nameUpper: { $toUpper: '$firstName' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('nameUpper', 'ALICE');
      expect(result[1]).toHaveProperty('nameUpper', 'BOB');
    });

    test('literal values are preserved', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            firstName: 1,
            status: 'active',
            count: 0,
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Note: count: 0 means exclude, not literal 0
      expect(result[0]).toHaveProperty('firstName', 'Alice');
      expect(result[0]).toHaveProperty('status', 'active');
    });

    test('nested computed fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            user: {
              name: '$firstName',
              contact: '$email'
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('user');
      expect(result[0].user).toHaveProperty('name', 'Alice');
      expect(result[0].user).toHaveProperty('contact', 'alice@example.com');
    });
  });

  describe('$project with $match', () => {
    test('$project after $match', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { age: { $gte: 28 } } },
        { $project: { _id: 0, firstName: 1, age: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]).toEqual({ firstName: 'Bob', age: 30 });
    });

    test('$match after $project uses projected fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { _id: 1, firstName: 1, age: 1 } },
        { $match: { firstName: 'Alice' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]).toEqual({ _id: '1', firstName: 'Alice', age: 25 });
    });
  });

  describe('$project edge cases', () => {
    test('empty projection returns only _id', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: {} }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(Object.keys(result[0])).toEqual(['_id']);
    });

    test('handles missing fields gracefully', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { _id: 0, firstName: 1, nonexistent: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('firstName');
      expect(result[0]).not.toHaveProperty('nonexistent');
    });

    test('handles null values in computed expressions', async () => {
      const docsWithNull: Document[] = [
        { _id: '1', value: null },
        { _id: '2', value: 'test' },
      ];
      const executor = createExecutor(docsWithNull);
      const pipeline: AggregationStage[] = [
        {
          $project: {
            _id: 0,
            upper: { $toUpper: '$value' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('upper', null);
      expect(result[1]).toHaveProperty('upper', 'TEST');
    });

    test('preserves array values', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $project: { _id: 0, interests: '$profile.interests' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]).toHaveProperty('interests');
      expect(Array.isArray(result[0].interests)).toBe(true);
      expect(result[0].interests).toEqual(['coding', 'reading']);
    });
  });
});
