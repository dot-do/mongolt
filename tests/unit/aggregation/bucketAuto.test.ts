/**
 * $bucketAuto Stage Tests
 * Tests for $bucketAuto aggregation stage in aggregation pipeline
 *
 * The $bucketAuto stage automatically determines bucket boundaries to evenly
 * distribute documents into a specified number of buckets. Unlike $bucket,
 * boundaries are computed automatically based on the data distribution.
 *
 * Output format:
 * { _id: { min: <minValue>, max: <maxValue> }, count: <number>, ... }
 *
 * Syntax:
 * {
 *   $bucketAuto: {
 *     groupBy: <expression>,           // Expression to group by
 *     buckets: <number>,               // Number of buckets to create
 *     output: {                        // Optional: output fields (default: just count)
 *       <field1>: { <accumulator> },
 *       ...
 *     },
 *     granularity: <string>            // Optional: preferred number series (not implemented)
 *   }
 * }
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $bucketAuto Stage', () => {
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

  describe('Basic auto-bucketing with numeric values', () => {
    test('distributes documents into requested number of buckets', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 5
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have 5 buckets for 10 documents (2 per bucket)
      expect(result.length).toBe(5);

      // Each bucket should have _id with min and max
      for (const bucket of result) {
        expect(bucket._id).toHaveProperty('min');
        expect(bucket._id).toHaveProperty('max');
        expect(bucket).toHaveProperty('count');
      }

      // Total count should equal total documents
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(10);
    });

    test('creates buckets with correct min/max boundaries', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
        { _id: '2', value: 20 },
        { _id: '3', value: 30 },
        { _id: '4', value: 40 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // First bucket should contain 10, 20
      expect(result[0]._id.min).toBe(10);
      expect(result[0].count).toBe(2);

      // Second bucket should contain 30, 40
      expect(result[1]._id.min).toBe(30);
      expect(result[1]._id.max).toBe(40);
      expect(result[1].count).toBe(2);
    });

    test('evenly distributes documents across buckets', async () => {
      const docs: Document[] = Array.from({ length: 12 }, (_, i) => ({
        _id: String(i + 1),
        value: i + 1
      }));
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 4
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(4);

      // Each bucket should have approximately 3 documents
      for (const bucket of result) {
        expect(bucket.count).toBe(3);
      }
    });
  });

  describe('Fewer documents than requested buckets', () => {
    test('creates buckets equal to number of documents when fewer docs than buckets', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
        { _id: '2', value: 20 },
        { _id: '3', value: 30 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 10  // Request more buckets than documents
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have 3 buckets (one per document)
      expect(result.length).toBe(3);

      // Each bucket should have 1 document
      for (const bucket of result) {
        expect(bucket.count).toBe(1);
      }
    });

    test('handles single document', async () => {
      const docs: Document[] = [
        { _id: '1', value: 42 }
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 5
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id.min).toBe(42);
      expect(result[0]._id.max).toBe(42);
      expect(result[0].count).toBe(1);
    });
  });

  describe('Empty collection', () => {
    test('returns empty array for empty collection', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 5
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result).toEqual([]);
    });
  });

  describe('Custom output with accumulators', () => {
    test('uses $sum accumulator in output', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 2,
            output: {
              count: { $sum: 1 },
              totalPrice: { $sum: '$price' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // Each bucket should have count and totalPrice
      for (const bucket of result) {
        expect(bucket).toHaveProperty('count');
        expect(bucket).toHaveProperty('totalPrice');
        expect(typeof bucket.totalPrice).toBe('number');
      }

      // Total sum of prices across all buckets
      const totalPrice = result.reduce((sum, b) => sum + b.totalPrice, 0);
      const expectedTotal = productDocs.reduce((sum, d) => sum + d.price, 0);
      expect(totalPrice).toBe(expectedTotal);
    });

    test('uses $avg accumulator in output', async () => {
      const docs: Document[] = [
        { _id: '1', grade: 70 },
        { _id: '2', grade: 75 },
        { _id: '3', grade: 85 },
        { _id: '4', grade: 90 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$grade',
            buckets: 2,
            output: {
              count: { $sum: 1 },
              avgGrade: { $avg: '$grade' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // First bucket: 70, 75 -> avg = 72.5
      expect(result[0].avgGrade).toBe(72.5);

      // Second bucket: 85, 90 -> avg = 87.5
      expect(result[1].avgGrade).toBe(87.5);
    });

    test('uses $min and $max accumulators in output', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 2,
            output: {
              count: { $sum: 1 },
              minPrice: { $min: '$price' },
              maxPrice: { $max: '$price' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // Each bucket's minPrice should be <= maxPrice
      for (const bucket of result) {
        expect(bucket.minPrice).toBeLessThanOrEqual(bucket.maxPrice);
      }

      // First bucket min should be the smallest price
      expect(result[0].minPrice).toBe(1);

      // Last bucket max should be the largest price
      expect(result[1].maxPrice).toBe(100);
    });

    test('uses $push accumulator in output', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10, name: 'a' },
        { _id: '2', value: 20, name: 'b' },
        { _id: '3', value: 30, name: 'c' },
        { _id: '4', value: 40, name: 'd' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2,
            output: {
              names: { $push: '$name' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // First bucket should have names ['a', 'b']
      expect(result[0].names).toContain('a');
      expect(result[0].names).toContain('b');
      expect(result[0].names.length).toBe(2);

      // Second bucket should have names ['c', 'd']
      expect(result[1].names).toContain('c');
      expect(result[1].names).toContain('d');
      expect(result[1].names.length).toBe(2);
    });

    test('uses $first and $last accumulators in output', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10, name: 'first' },
        { _id: '2', value: 20, name: 'second' },
        { _id: '3', value: 30, name: 'third' },
        { _id: '4', value: 40, name: 'fourth' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2,
            output: {
              firstItem: { $first: '$name' },
              lastItem: { $last: '$name' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].firstItem).toBe('first');
      expect(result[0].lastItem).toBe('second');
      expect(result[1].firstItem).toBe('third');
      expect(result[1].lastItem).toBe('fourth');
    });

    test('uses $addToSet accumulator in output', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10, category: 'A' },
        { _id: '2', value: 20, category: 'A' },
        { _id: '3', value: 30, category: 'B' },
        { _id: '4', value: 40, category: 'B' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2,
            output: {
              uniqueCategories: { $addToSet: '$category' }
            }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // First bucket has all 'A' values
      expect(result[0].uniqueCategories).toEqual(['A']);

      // Second bucket has all 'B' values
      expect(result[1].uniqueCategories).toEqual(['B']);
    });
  });

  describe('Null/missing values handling', () => {
    test('handles documents with null values', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
        { _id: '2', value: null },
        { _id: '3', value: 20 },
        { _id: '4', value: 30 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have 2 buckets
      expect(result.length).toBe(2);

      // Total count should include the null document
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(4);

      // First bucket should include the null value (has min: null)
      expect(result[0]._id.min).toBe(null);
    });

    test('handles documents with missing field', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
        { _id: '2' }, // missing value field
        { _id: '3', value: 20 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Total count should include document with missing field
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(3);
    });

    test('handles all null/missing values', async () => {
      const docs: Document[] = [
        { _id: '1', value: null },
        { _id: '2' }, // missing
        { _id: '3', value: null },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 3
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have 1 bucket with all null values
      expect(result.length).toBe(1);
      expect(result[0]._id.min).toBe(null);
      expect(result[0]._id.max).toBe(null);
      expect(result[0].count).toBe(3);
    });
  });

  describe('Combined with other stages', () => {
    test('$bucketAuto after $match', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { category: 'fruit' } },
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Only 3 fruits, requesting 2 buckets
      // Total should be 3
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(3);
    });

    test('$sort after $bucketAuto', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 3,
            output: {
              count: { $sum: 1 },
              avgPrice: { $avg: '$price' }
            }
          }
        },
        { $sort: { avgPrice: -1 } }
      ];

      const result = await executor.execute(pipeline);

      // Results should be sorted by avgPrice descending
      for (let i = 1; i < result.length; i++) {
        expect(result[i - 1].avgPrice).toBeGreaterThanOrEqual(result[i].avgPrice);
      }
    });

    test('$project after $bucketAuto', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 2,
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

      // Each result should have _id, count, and avgPrice
      for (const bucket of result) {
        expect(bucket).toHaveProperty('_id');
        expect(bucket).toHaveProperty('count');
        expect(bucket).toHaveProperty('avgPrice');
        expect(typeof bucket.avgPrice).toBe('number');
      }
    });

    test('$limit after $bucketAuto', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 5
          }
        },
        { $limit: 2 }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
    });

    test('$bucketAuto after $addFields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $addFields: {
            priceGroup: { $multiply: ['$price', 10] }
          }
        },
        {
          $bucketAuto: {
            groupBy: '$priceGroup',
            buckets: 3
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);

      // Total count should match original
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(10);
    });
  });

  describe('Nested field as groupBy', () => {
    test('groups by nested field path', async () => {
      const docs: Document[] = [
        { _id: '1', product: { price: 10 } },
        { _id: '2', product: { price: 20 } },
        { _id: '3', product: { price: 30 } },
        { _id: '4', product: { price: 40 } },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$product.price',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id.min).toBe(10);
      expect(result[1]._id.max).toBe(40);
    });

    test('groups by deeply nested field', async () => {
      const docs: Document[] = [
        { _id: '1', a: { b: { c: 5 } } },
        { _id: '2', a: { b: { c: 15 } } },
        { _id: '3', a: { b: { c: 25 } } },
        { _id: '4', a: { b: { c: 35 } } },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$a.b.c',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id.min).toBe(5);
    });
  });

  describe('Validation', () => {
    test('throws error for invalid bucket count (zero)', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: 0
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucketAuto requires buckets to be a positive integer/
      );
    });

    test('throws error for invalid bucket count (negative)', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$price',
            buckets: -1
          }
        }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        /\$bucketAuto requires buckets to be a positive integer/
      );
    });
  });

  describe('Edge cases', () => {
    test('handles duplicate values', async () => {
      const docs: Document[] = [
        { _id: '1', value: 10 },
        { _id: '2', value: 10 },
        { _id: '3', value: 10 },
        { _id: '4', value: 20 },
        { _id: '5', value: 20 },
        { _id: '6', value: 20 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // Total should be 6
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(6);
    });

    test('handles floating point values', async () => {
      const docs: Document[] = [
        { _id: '1', value: 1.1 },
        { _id: '2', value: 2.2 },
        { _id: '3', value: 3.3 },
        { _id: '4', value: 4.4 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id.min).toBe(1.1);
      expect(result[1]._id.max).toBe(4.4);
    });

    test('handles negative values', async () => {
      const docs: Document[] = [
        { _id: '1', value: -30 },
        { _id: '2', value: -20 },
        { _id: '3', value: -10 },
        { _id: '4', value: 0 },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id.min).toBe(-30);
      expect(result[1]._id.max).toBe(0);
    });

    test('handles string values', async () => {
      const docs: Document[] = [
        { _id: '1', category: 'apple' },
        { _id: '2', category: 'banana' },
        { _id: '3', category: 'cherry' },
        { _id: '4', category: 'date' },
      ];
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$category',
            buckets: 2
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);

      // Total should be 4
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(4);
    });

    test('handles large number of buckets request', async () => {
      const docs: Document[] = Array.from({ length: 100 }, (_, i) => ({
        _id: String(i + 1),
        value: i + 1
      }));
      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $bucketAuto: {
            groupBy: '$value',
            buckets: 10
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(10);

      // Each bucket should have approximately 10 documents
      for (const bucket of result) {
        expect(bucket.count).toBe(10);
      }

      // Total should be 100
      const totalCount = result.reduce((sum, b) => sum + b.count, 0);
      expect(totalCount).toBe(100);
    });
  });
});
