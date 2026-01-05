/**
 * $replaceRoot and $replaceWith Stage Tests
 * Tests for replacing document roots in aggregation pipelines
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $replaceRoot Stage', () => {
  describe('basic replaceRoot with embedded document', () => {
    test('replaces root with embedded document field', async () => {
      const docs: Document[] = [
        { _id: '1', name: 'John', address: { city: 'NYC', zip: '10001' } },
        { _id: '2', name: 'Jane', address: { city: 'LA', zip: '90001' } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: '$address' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ city: 'NYC', zip: '10001' });
      expect(result[1]).toEqual({ city: 'LA', zip: '90001' });
      // Original fields should not be present
      expect(result[0]._id).toBeUndefined();
      expect(result[0].name).toBeUndefined();
    });

    test('replaces root with nested embedded document', async () => {
      const docs: Document[] = [
        { _id: '1', user: { profile: { name: 'John', age: 30 } } },
        { _id: '2', user: { profile: { name: 'Jane', age: 25 } } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: '$user.profile' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ name: 'John', age: 30 });
      expect(result[1]).toEqual({ name: 'Jane', age: 25 });
    });
  });

  describe('replaceRoot with computed document', () => {
    test('replaces root with computed document using field references', async () => {
      const docs: Document[] = [
        { _id: '1', firstName: 'John', lastName: 'Doe', age: 30 },
        { _id: '2', firstName: 'Jane', lastName: 'Smith', age: 25 },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: { fullName: { $concat: ['$firstName', ' ', '$lastName'] }, years: '$age' } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ fullName: 'John Doe', years: 30 });
      expect(result[1]).toEqual({ fullName: 'Jane Smith', years: 25 });
    });

    test('replaces root preserving _id in computed document', async () => {
      const docs: Document[] = [
        { _id: '1', a: 10, b: 20 },
        { _id: '2', a: 30, b: 40 },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: { id: '$_id', x: '$a', y: '$b' } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ id: '1', x: 10, y: 20 });
      expect(result[1]).toEqual({ id: '2', x: 30, y: 40 });
    });
  });

  describe('handling missing/null fields', () => {
    test('filters out documents where newRoot is null', async () => {
      const docs: Document[] = [
        { _id: '1', name: 'John', address: { city: 'NYC' } },
        { _id: '2', name: 'Jane', address: null },
        { _id: '3', name: 'Bob', address: { city: 'LA' } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: '$address' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ city: 'NYC' });
      expect(result[1]).toEqual({ city: 'LA' });
    });

    test('filters out documents where newRoot is missing', async () => {
      const docs: Document[] = [
        { _id: '1', name: 'John', address: { city: 'NYC' } },
        { _id: '2', name: 'Jane' }, // missing address
        { _id: '3', name: 'Bob', address: { city: 'LA' } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: '$address' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ city: 'NYC' });
      expect(result[1]).toEqual({ city: 'LA' });
    });
  });

  describe('error handling', () => {
    test('throws error when newRoot evaluates to non-object (string)', async () => {
      const docs: Document[] = [
        { _id: '1', name: 'John' },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: '$name' } }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        '$replaceRoot/$replaceWith requires the new root to be an object'
      );
    });

    test('throws error when newRoot evaluates to array', async () => {
      const docs: Document[] = [
        { _id: '1', items: ['a', 'b', 'c'] },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceRoot: { newRoot: '$items' } }
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow(
        '$replaceRoot/$replaceWith requires the new root to be an object'
      );
    });
  });
});

describe('Aggregation Pipeline - $replaceWith Stage', () => {
  describe('basic replaceWith (shorthand)', () => {
    test('replaces root with embedded document field', async () => {
      const docs: Document[] = [
        { _id: '1', name: 'John', address: { city: 'NYC', zip: '10001' } },
        { _id: '2', name: 'Jane', address: { city: 'LA', zip: '90001' } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceWith: '$address' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ city: 'NYC', zip: '10001' });
      expect(result[1]).toEqual({ city: 'LA', zip: '90001' });
    });

    test('replaces root with computed document', async () => {
      const docs: Document[] = [
        { _id: '1', a: 1, b: 2 },
        { _id: '2', a: 3, b: 4 },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceWith: { x: '$a', y: '$b' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ x: 1, y: 2 });
      expect(result[1]).toEqual({ x: 3, y: 4 });
    });
  });

  describe('handling missing/null fields', () => {
    test('filters out documents where expression is null', async () => {
      const docs: Document[] = [
        { _id: '1', data: { value: 10 } },
        { _id: '2', data: null },
        { _id: '3', data: { value: 30 } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $replaceWith: '$data' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ value: 10 });
      expect(result[1]).toEqual({ value: 30 });
    });
  });
});

describe('Combined Stages with $replaceRoot/$replaceWith', () => {
  describe('$unwind followed by $replaceRoot', () => {
    test('flattens array and replaces root with each element', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          name: 'Order 1',
          items: [
            { product: 'A', quantity: 2 },
            { product: 'B', quantity: 3 },
          ]
        }
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $unwind: '$items' },
        { $replaceRoot: { newRoot: '$items' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ product: 'A', quantity: 2 });
      expect(result[1]).toEqual({ product: 'B', quantity: 3 });
    });

    test('$unwind then $replaceWith to flatten nested array', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          category: 'Electronics',
          products: [
            { name: 'Phone', price: 500 },
            { name: 'Laptop', price: 1000 },
          ]
        },
        {
          _id: '2',
          category: 'Clothing',
          products: [
            { name: 'Shirt', price: 30 },
          ]
        }
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $unwind: '$products' },
        { $replaceWith: '$products' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]).toEqual({ name: 'Phone', price: 500 });
      expect(result[1]).toEqual({ name: 'Laptop', price: 1000 });
      expect(result[2]).toEqual({ name: 'Shirt', price: 30 });
    });
  });

  describe('$match followed by $replaceRoot', () => {
    test('filters then replaces root', async () => {
      const docs: Document[] = [
        { _id: '1', type: 'A', details: { score: 100 } },
        { _id: '2', type: 'B', details: { score: 200 } },
        { _id: '3', type: 'A', details: { score: 150 } },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $match: { type: 'A' } },
        { $replaceRoot: { newRoot: '$details' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ score: 100 });
      expect(result[1]).toEqual({ score: 150 });
    });
  });

  describe('$addFields followed by $replaceWith', () => {
    test('adds field then replaces root with computed document', async () => {
      const docs: Document[] = [
        { _id: '1', price: 100, quantity: 5 },
        { _id: '2', price: 200, quantity: 3 },
      ];
      const executor = new PipelineExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $addFields: { total: { $multiply: ['$price', '$quantity'] } } },
        { $replaceWith: { orderId: '$_id', total: '$total' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]).toEqual({ orderId: '1', total: 500 });
      expect(result[1]).toEqual({ orderId: '2', total: 600 });
    });
  });
});

describe('$mergeObjects with $replaceRoot', () => {
  test('merges embedded document with additional fields', async () => {
    const docs: Document[] = [
      { _id: '1', name: 'John', details: { age: 30, city: 'NYC' } },
      { _id: '2', name: 'Jane', details: { age: 25, city: 'LA' } },
    ];
    const executor = new PipelineExecutor(docs);
    const pipeline: AggregationStage[] = [
      { $replaceRoot: { newRoot: { $mergeObjects: ['$details', { name: '$name' }] } } }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(2);
    expect(result[0]).toEqual({ age: 30, city: 'NYC', name: 'John' });
    expect(result[1]).toEqual({ age: 25, city: 'LA', name: 'Jane' });
  });

  test('merges multiple documents with $mergeObjects', async () => {
    const docs: Document[] = [
      {
        _id: '1',
        base: { a: 1, b: 2 },
        override: { b: 20, c: 30 }
      }
    ];
    const executor = new PipelineExecutor(docs);
    const pipeline: AggregationStage[] = [
      { $replaceRoot: { newRoot: { $mergeObjects: ['$base', '$override'] } } }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    // Later values should override earlier ones
    expect(result[0]).toEqual({ a: 1, b: 20, c: 30 });
  });

  test('merges with literal object in $mergeObjects', async () => {
    const docs: Document[] = [
      { _id: '1', data: { x: 10 } },
    ];
    const executor = new PipelineExecutor(docs);
    const pipeline: AggregationStage[] = [
      { $replaceRoot: { newRoot: { $mergeObjects: ['$data', { y: 20, z: 30 }] } } }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0]).toEqual({ x: 10, y: 20, z: 30 });
  });
});
