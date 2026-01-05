/**
 * $group Stage Tests
 * TDD: RED phase - Tests for $group in aggregation pipeline
 *
 * The $group stage groups documents by a specified _id expression
 * and applies accumulator expressions to each group.
 *
 * Accumulators:
 * - $sum: Sum of values
 * - $avg: Average of values
 * - $min: Minimum value
 * - $max: Maximum value
 * - $count: Count of documents
 * - $first: First value in the group
 * - $last: Last value in the group
 * - $push: Array of all values
 * - $addToSet: Array of unique values
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $group Stage', () => {
  // Test data - sales records
  const salesDocs: Document[] = [
    { _id: '1', category: 'electronics', product: 'phone', price: 500, quantity: 2, region: 'east' },
    { _id: '2', category: 'electronics', product: 'laptop', price: 1000, quantity: 1, region: 'west' },
    { _id: '3', category: 'clothing', product: 'shirt', price: 30, quantity: 5, region: 'east' },
    { _id: '4', category: 'electronics', product: 'tablet', price: 400, quantity: 3, region: 'east' },
    { _id: '5', category: 'clothing', product: 'pants', price: 50, quantity: 4, region: 'west' },
    { _id: '6', category: 'food', product: 'apple', price: 2, quantity: 100, region: 'east' },
    { _id: '7', category: 'electronics', product: 'phone', price: 500, quantity: 1, region: 'west' },
    { _id: '8', category: 'clothing', product: 'shirt', price: 35, quantity: 3, region: 'west' },
  ];

  // Create executor with test documents
  function createExecutor(docs: Document[] = salesDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('$group with _id field', () => {
    test('groups documents by a field value', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $group: { _id: '$category' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3); // electronics, clothing, food
      const ids = result.map(d => d._id).sort();
      expect(ids).toEqual(['clothing', 'electronics', 'food']);
    });

    test('groups all documents with _id: null', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $group: { _id: null } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe(null);
    });

    test('groups by compound _id expression', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: { category: '$category', region: '$region' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // Should have: electronics-east, electronics-west, clothing-east, clothing-west, food-east
      expect(result.length).toBe(5);
    });

    test('groups by nested field', async () => {
      const docsWithNested: Document[] = [
        { _id: '1', user: { department: 'eng' }, value: 10 },
        { _id: '2', user: { department: 'eng' }, value: 20 },
        { _id: '3', user: { department: 'sales' }, value: 30 },
      ];
      const executor = createExecutor(docsWithNested);
      const pipeline: AggregationStage[] = [
        { $group: { _id: '$user.department' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      const ids = result.map(d => d._id).sort();
      expect(ids).toEqual(['eng', 'sales']);
    });
  });

  describe('$sum accumulator', () => {
    test('sums field values', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            totalQuantity: { $sum: '$quantity' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      const clothing = result.find(d => d._id === 'clothing');
      const food = result.find(d => d._id === 'food');

      expect(electronics?.totalQuantity).toBe(7); // 2 + 1 + 3 + 1
      expect(clothing?.totalQuantity).toBe(12); // 5 + 4 + 3
      expect(food?.totalQuantity).toBe(100);
    });

    test('sums with literal value 1 for counting', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.count).toBe(4);
    });

    test('sums all documents with _id: null', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: null,
            totalPrice: { $sum: '$price' },
            totalQuantity: { $sum: '$quantity' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].totalPrice).toBe(2517); // 500 + 1000 + 30 + 400 + 50 + 2 + 500 + 35
      expect(result[0].totalQuantity).toBe(119); // 2 + 1 + 5 + 3 + 4 + 100 + 1 + 3
    });

    test('handles missing fields in $sum', async () => {
      const docsWithMissing: Document[] = [
        { _id: '1', category: 'a', value: 10 },
        { _id: '2', category: 'a' }, // missing value
        { _id: '3', category: 'a', value: 20 },
      ];
      const executor = createExecutor(docsWithMissing);
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            total: { $sum: '$value' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].total).toBe(30); // Missing values are treated as 0
    });
  });

  describe('$avg accumulator', () => {
    test('calculates average of field values', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            avgPrice: { $avg: '$price' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.avgPrice).toBe(600); // (500 + 1000 + 400 + 500) / 4

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.avgPrice).toBeCloseTo(38.33, 1); // (30 + 50 + 35) / 3
    });

    test('handles single document groups', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            avgPrice: { $avg: '$price' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const food = result.find(d => d._id === 'food');
      expect(food?.avgPrice).toBe(2); // Only one document
    });
  });

  describe('$min accumulator', () => {
    test('finds minimum value', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            minPrice: { $min: '$price' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.minPrice).toBe(400); // tablet

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.minPrice).toBe(30); // shirt
    });
  });

  describe('$max accumulator', () => {
    test('finds maximum value', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            maxPrice: { $max: '$price' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.maxPrice).toBe(1000); // laptop

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.maxPrice).toBe(50); // pants
    });
  });

  describe('$count accumulator', () => {
    test('counts documents in each group', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            count: { $count: {} }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.count).toBe(4);

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.count).toBe(3);

      const food = result.find(d => d._id === 'food');
      expect(food?.count).toBe(1);
    });
  });

  describe('$first and $last accumulators', () => {
    test('$first returns first value in group', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            firstProduct: { $first: '$product' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.firstProduct).toBe('phone'); // First electronics doc
    });

    test('$last returns last value in group', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            lastProduct: { $last: '$product' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.lastProduct).toBe('phone'); // Last electronics doc (id: 7)
    });
  });

  describe('$push accumulator', () => {
    test('collects all values into array', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            products: { $push: '$product' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.products).toEqual(['phone', 'laptop', 'tablet', 'phone']);

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.products).toEqual(['shirt', 'pants', 'shirt']);
    });
  });

  describe('$addToSet accumulator', () => {
    test('collects unique values into array', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            uniqueProducts: { $addToSet: '$product' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.uniqueProducts.sort()).toEqual(['laptop', 'phone', 'tablet']);

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.uniqueProducts.sort()).toEqual(['pants', 'shirt']);
    });
  });

  describe('Multiple accumulators', () => {
    test('combines multiple accumulators in single $group', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            totalRevenue: { $sum: { $multiply: ['$price', '$quantity'] } },
            avgPrice: { $avg: '$price' },
            minPrice: { $min: '$price' },
            maxPrice: { $max: '$price' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.count).toBe(4);
      expect(electronics?.avgPrice).toBe(600);
      expect(electronics?.minPrice).toBe(400);
      expect(electronics?.maxPrice).toBe(1000);
    });
  });

  describe('$group with $match', () => {
    test('$group after $match', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $match: { region: 'east' } },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      const electronics = result.find(d => d._id === 'electronics');
      expect(electronics?.count).toBe(2); // phone and tablet in east

      const clothing = result.find(d => d._id === 'clothing');
      expect(clothing?.count).toBe(1); // shirt in east
    });

    test('$match after $group', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 }
          }
        },
        { $match: { count: { $gt: 2 } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2); // electronics (4) and clothing (3)
      const ids = result.map(d => d._id).sort();
      expect(ids).toEqual(['clothing', 'electronics']);
    });
  });

  describe('$group edge cases', () => {
    test('handles empty input', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('handles null/undefined group keys', async () => {
      const docsWithNull: Document[] = [
        { _id: '1', category: null, value: 10 },
        { _id: '2', category: null, value: 20 },
        { _id: '3', value: 30 }, // category undefined
      ];
      const executor = createExecutor(docsWithNull);
      const pipeline: AggregationStage[] = [
        {
          $group: {
            _id: '$category',
            total: { $sum: '$value' }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      // null and undefined should be treated differently
      expect(result.length).toBe(2);
    });
  });
});
