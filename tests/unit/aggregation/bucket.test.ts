/**
 * $bucket Stage Tests
 * Tests for $bucket aggregation stage in aggregation pipeline
 *
 * The $bucket stage categorizes documents into groups (buckets) based on
 * specified boundaries. Each bucket's _id is the lower boundary of the range.
 *
 * Bucket ranges are [lower, upper) - lower inclusive, upper exclusive.
 *
 * Syntax:
 * {
 *   $bucket: {
 *     groupBy: <expression>,           // Expression to group by
 *     boundaries: [<value1>, ...],     // Bucket boundaries (ascending)
 *     default: <literal>,              // Optional: bucket for out-of-range values
 *     output: {                        // Optional: output fields (default: just count)
 *       <field1>: { <accumulator> },
 *       ...
 *     }
 *   }
 * }
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $bucket Stage', () => {
  // Test data - products with prices
  const productDocs: Document[] = [
    { _id: '1', name: 'Apple', price: 1, category: 'fruit' },
    { _id: '2', name: 'Banana', price: 2, category: 'fruit' },
    { _id: '3', name: 'Orange', price: 3, category: 'fruit' },
    { _id: '4', name: 'Milk', price: 5, category: 'dairy' },
    { _id: '5', name: 'Cheese', price: 8, category: 'dairy' },
    { _id: '6', name: 'Bread', price: 4, category: 'bakery' },
    { _id: '7', name: 'Cake', price: 15, category: 'bakery' },
    { _id: '8', name: 'Wine', price: 25, category: 'beverage' },
    { _id: '9', name: 'Steak', price: 50, category: 'meat' },
    { _id: '10', name: 'Lobster', price: 100, category: 'seafood' },
  ];

  // Create executor with test documents
  function createExecutor(docs: Document[] = productDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('Basic numeric boundaries', () => {
    test('groups documents into buckets based on numeric boundaries', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 10, 50, 100],
            default: 'Other'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have 4 buckets: 0-10, 10-50, 50-100, Other (>=100)
      expect(result.length).toBe(4);

      // Find each bucket
      const bucket0 = result.find(b => b._id === 0);
      const bucket10 = result.find(b => b._id === 10);
      const bucket50 = result.find(b => b._id === 50);
      const bucketOther = result.find(b => b._id === 'Other');

      expect(bucket0).toBeDefined();
      expect(bucket0?.count).toBe(6); // prices 1, 2, 3, 4, 5, 8 (all < 10)

      expect(bucket10).toBeDefined();
      expect(bucket10?.count).toBe(2); // prices 15, 25 (10 <= price < 50)

      expect(bucket50).toBeDefined();
      expect(bucket50?.count).toBe(1); // Steak at 50 (50 <= price < 100)

      expect(bucketOther).toBeDefined();
      expect(bucketOther?.count).toBe(1); // Lobster at 100 (>= 100, goes to default)
    });

    test('creates empty buckets for ranges with no documents', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
        { _id: '2', value: 25 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10, 20, 30],
            default: 'Other'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have all 3 regular buckets
      expect(result.length).toBe(3);

      const bucket0 = result.find(b => b._id === 0);
      const bucket10 = result.find(b => b._id === 10);
      const bucket20 = result.find(b => b._id === 20);

      expect(bucket0?.count).toBe(1); // value 5
      expect(bucket10?.count).toBe(0); // empty
      expect(bucket20?.count).toBe(1); // value 25
    });

    test('handles minimum 2 boundaries', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
        { _id: '2', value: 15 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10],
            default: 'overflow'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2); // One regular bucket + default

      const bucket0 = result.find(b => b._id === 0);
      const bucketOverflow = result.find(b => b._id === 'overflow');

      expect(bucket0?.count).toBe(1);
      expect(bucketOverflow?.count).toBe(1);
    });
  });

  describe('With default bucket', () => {
    test('uses default bucket for values below minimum boundary', async () => {
      const docs: Document[] = [
        { _id: '1', value: -5 },
        { _id: '2', value: 5 },
        { _id: '3', value: 15 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10, 20],
            default: 'OutOfRange'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // -5 is below 0, so it goes to default
      // 5 is in [0, 10)
      // 15 is in [10, 20)
      const bucket0 = result.find(b => b._id === 0);
      expect(bucket0?.count).toBe(1); // 5 is in [0, 10)

      const bucket10 = result.find(b => b._id === 10);
      expect(bucket10?.count).toBe(1); // 15 is in [10, 20)

      const bucketDefault = result.find(b => b._id === 'OutOfRange');
      expect(bucketDefault).toBeDefined();
      expect(bucketDefault?.count).toBe(1); // -5 is below 0
    });

    test('uses default bucket for values at or above maximum boundary', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
        { _id: '2', value: 100 },
        { _id: '3', value: 200 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 50, 100],
            default: 'high'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucketHigh = result.find(b => b._id === 'high');
      expect(bucketHigh).toBeDefined();
      expect(bucketHigh?.count).toBe(2); // 100 and 200 are >= 100
    });

    test('uses default bucket for null/undefined values', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
        { _id: '2', value: null },
        { _id: '3' }, // no value field
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10],
            default: 'missing'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucketMissing = result.find(b => b._id === 'missing');
      expect(bucketMissing).toBeDefined();
      expect(bucketMissing?.count).toBe(2); // null and undefined
    });

    test('default bucket with numeric default value', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
        { _id: '2', value: 100 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10],
            default: -1
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucketDefault = result.find(b => b._id === -1);
      expect(bucketDefault).toBeDefined();
      expect(bucketDefault?.count).toBe(1); // 100
    });
  });

  describe('Without default (error for out-of-range)', () => {
    test('throws error when value is below minimum boundary without default', async () => {
      const docs: Document[] = [
        { _id: '1', value: -5 },
        { _id: '2', value: 5 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10]
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket could not find a matching branch/
      );
    });

    test('throws error when value is above maximum boundary without default', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
        { _id: '2', value: 100 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10]
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket could not find a matching branch/
      );
    });

    test('throws error when value is null without default', async () => {
      const docs: Document[] = [
        { _id: '1', value: null },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10]
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket could not find a matching branch/
      );
    });

    test('succeeds when all values are within boundaries', async () => {
      const docs: Document[] = [
        { _id: '1', value: 0 },
        { _id: '2', value: 5 },
        { _id: '3', value: 9 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe(0);
      expect(result[0].count).toBe(3);
    });
  });

  describe('Custom output with accumulators', () => {
    test('uses $sum accumulator in output', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 10, 50, 100],
            default: 'Other',
            output: {
              count: { $sum: 1 },
              totalPrice: { $sum: '$price' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucket0 = result.find(b => b._id === 0);
      expect(bucket0?.count).toBe(6);
      expect(bucket0?.totalPrice).toBe(1 + 2 + 3 + 4 + 5 + 8); // 23
    });

    test('uses $avg accumulator in output', async () => {
      const docs: Document[] = [
        { _id: '1', grade: 85 },
        { _id: '2', grade: 90 },
        { _id: '3', grade: 70 },
        { _id: '4', grade: 75 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$grade',
            boundaries: [0, 70, 80, 90, 100],
            output: {
              count: { $sum: 1 },
              avgGrade: { $avg: '$grade' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucket70 = result.find(b => b._id === 70);
      expect(bucket70?.count).toBe(2); // 70 and 75
      expect(bucket70?.avgGrade).toBe(72.5);

      const bucket80 = result.find(b => b._id === 80);
      expect(bucket80?.count).toBe(1); // 85
      expect(bucket80?.avgGrade).toBe(85);

      const bucket90 = result.find(b => b._id === 90);
      expect(bucket90?.count).toBe(1); // 90
      expect(bucket90?.avgGrade).toBe(90);
    });

    test('uses $push accumulator in output', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 5, 10],
            default: 'expensive',
            output: {
              count: { $sum: 1 },
              products: { $push: '$name' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucket0 = result.find(b => b._id === 0);
      expect(bucket0?.count).toBe(4); // price 1, 2, 3, 4
      expect(bucket0?.products).toContain('Apple');
      expect(bucket0?.products).toContain('Banana');
      expect(bucket0?.products).toContain('Orange');
      expect(bucket0?.products).toContain('Bread');
    });

    test('uses $min and $max accumulators in output', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 10, 100],
            default: 'premium',
            output: {
              count: { $sum: 1 },
              minPrice: { $min: '$price' },
              maxPrice: { $max: '$price' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucket0 = result.find(b => b._id === 0);
      expect(bucket0?.minPrice).toBe(1);
      expect(bucket0?.maxPrice).toBe(8);
    });

    test('uses $first and $last accumulators in output', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5, name: 'first' },
        { _id: '2', value: 7, name: 'middle' },
        { _id: '3', value: 9, name: 'last' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10],
            output: {
              firstItem: { $first: '$name' },
              lastItem: { $last: '$name' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].firstItem).toBe('first');
      expect(result[0].lastItem).toBe('last');
    });

    test('uses $addToSet accumulator in output', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5, category: 'A' },
        { _id: '2', value: 7, category: 'B' },
        { _id: '3', value: 9, category: 'A' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10],
            output: {
              uniqueCategories: { $addToSet: '$category' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].uniqueCategories.sort()).toEqual(['A', 'B']);
    });
  });

  describe('Empty buckets', () => {
    test('includes empty buckets in result', async () => {
      const docs: Document[] = [
        { _id: '1', value: 5 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10, 20, 30]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have 3 buckets: [0,10), [10,20), [20,30)
      expect(result.length).toBe(3);

      expect(result[0]._id).toBe(0);
      expect(result[0].count).toBe(1);

      expect(result[1]._id).toBe(10);
      expect(result[1].count).toBe(0);

      expect(result[2]._id).toBe(20);
      expect(result[2].count).toBe(0);
    });

    test('empty input produces empty buckets', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10, 20]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.every(b => b.count === 0)).toBe(true);
    });
  });

  describe('Nested field as groupBy', () => {
    test('groups by nested field path', async () => {
      const docs: Document[] = [
        { _id: '1', product: { price: 5 } },
        { _id: '2', product: { price: 15 } },
        { _id: '3', product: { price: 25 } },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$product.price',
            boundaries: [0, 10, 20, 30]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]._id).toBe(0);
      expect(result[0].count).toBe(1); // price 5

      expect(result[1]._id).toBe(10);
      expect(result[1].count).toBe(1); // price 15

      expect(result[2]._id).toBe(20);
      expect(result[2].count).toBe(1); // price 25
    });

    test('groups by deeply nested field', async () => {
      const docs: Document[] = [
        { _id: '1', a: { b: { c: 5 } } },
        { _id: '2', a: { b: { c: 15 } } },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$a.b.c',
            boundaries: [0, 10, 20],
            default: 'other'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]._id).toBe(0);
      expect(result[0].count).toBe(1);

      expect(result[1]._id).toBe(10);
      expect(result[1].count).toBe(1);
    });
  });

  describe('Combined with other stages', () => {
    test('$bucket after $match', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { category: 'fruit' } },
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 2, 5]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Only fruits: Apple (1), Banana (2), Orange (3)
      // [0, 2): Apple
      // [2, 5): Banana, Orange

      expect(result.length).toBe(2);

      const bucket0 = result.find(b => b._id === 0);
      expect(bucket0?.count).toBe(1);

      const bucket2 = result.find(b => b._id === 2);
      expect(bucket2?.count).toBe(2);
    });

    test('$sort after $bucket', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 10, 50, 100],
            default: 'Other',
            output: {
              count: { $sum: 1 }
            }
          }
        },
        { $sort: { count: -1 } }
      ];

      const result = await executor.execute(pipeline);

      // Buckets sorted by count descending
      expect(result[0].count >= result[1].count).toBe(true);
    });

    test('$project after $bucket', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 10, 100],
            default: 'Other',
            output: {
              count: { $sum: 1 },
              totalPrice: { $sum: '$price' }
            }
          }
        },
        {
          $project: {
            _id: 1,
            count: 1,
            avgPrice: { $divide: ['$totalPrice', '$count'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Each bucket should have _id, count, and avgPrice
      for (const bucket of result) {
        expect(bucket).toHaveProperty('_id');
        expect(bucket).toHaveProperty('count');
        expect(bucket).toHaveProperty('avgPrice');
      }
    });

    test('$limit after $bucket', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$price',
            boundaries: [0, 10, 20, 50, 100],
            default: 'Other'
          }
        },
        { $limit: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
    });
  });

  describe('Boundary validation', () => {
    test('throws error for less than 2 boundaries', async () => {
      const docs: Document[] = [{ _id: '1', value: 5 }];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0]
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket requires at least 2 boundary values/
      );
    });

    test('throws error for empty boundaries array', async () => {
      const docs: Document[] = [{ _id: '1', value: 5 }];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: []
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket requires at least 2 boundary values/
      );
    });

    test('throws error for non-ascending boundaries', async () => {
      const docs: Document[] = [{ _id: '1', value: 5 }];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 20, 10]
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket boundaries must be in ascending order/
      );
    });

    test('throws error for duplicate boundaries', async () => {
      const docs: Document[] = [{ _id: '1', value: 5 }];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10, 10, 20]
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucket boundaries must be in ascending order/
      );
    });
  });

  describe('Edge cases', () => {
    test('value exactly at lower boundary is included in bucket', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10, 20]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Value 10 should be in bucket [10, 20), not [0, 10)
      expect(result[0]._id).toBe(0);
      expect(result[0].count).toBe(0);

      expect(result[1]._id).toBe(10);
      expect(result[1].count).toBe(1);
    });

    test('value at upper boundary is excluded from bucket', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 10],
            default: 'overflow'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Value 10 should be in default bucket, not [0, 10)
      const bucket0 = result.find(b => b._id === 0);
      const bucketOverflow = result.find(b => b._id === 'overflow');

      expect(bucket0?.count).toBe(0);
      expect(bucketOverflow?.count).toBe(1);
    });

    test('handles negative boundaries', async () => {
      const docs: Document[] = [
        { _id: '1', value: -15 },
        { _id: '2', value: -5 },
        { _id: '3', value: 5 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [-20, -10, 0, 10]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]._id).toBe(-20);
      expect(result[0].count).toBe(1); // -15

      expect(result[1]._id).toBe(-10);
      expect(result[1].count).toBe(1); // -5

      expect(result[2]._id).toBe(0);
      expect(result[2].count).toBe(1); // 5
    });

    test('handles floating point boundaries', async () => {
      const docs: Document[] = [
        { _id: '1', value: 0.5 },
        { _id: '2', value: 1.5 },
        { _id: '3', value: 2.5 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$value',
            boundaries: [0, 1, 2, 3]
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0]._id).toBe(0);
      expect(result[0].count).toBe(1); // 0.5

      expect(result[1]._id).toBe(1);
      expect(result[1].count).toBe(1); // 1.5

      expect(result[2]._id).toBe(2);
      expect(result[2].count).toBe(1); // 2.5
    });

    test('handles string boundaries', async () => {
      const docs: Document[] = [
        { _id: '1', category: 'apple' },
        { _id: '2', category: 'banana' },
        { _id: '3', category: 'cherry' },
        { _id: '4', category: 'date' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucket: {
            groupBy: '$category',
            boundaries: ['a', 'c', 'e'],
            default: 'other'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const bucketA = result.find(b => b._id === 'a');
      expect(bucketA?.count).toBe(2); // apple, banana

      const bucketC = result.find(b => b._id === 'c');
      expect(bucketC?.count).toBe(2); // cherry, date
    });
  });
});
