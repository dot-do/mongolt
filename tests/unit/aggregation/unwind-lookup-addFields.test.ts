/**
 * $unwind, $lookup, $addFields/$set Stage Tests
 * Tests for advanced aggregation pipeline stages
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $unwind Stage', () => {
  const testDocs: Document[] = [
    { _id: '1', name: 'Alice', tags: ['frontend', 'react', 'typescript'] },
    { _id: '2', name: 'Bob', tags: ['backend', 'python'] },
    { _id: '3', name: 'Charlie', tags: [] },
    { _id: '4', name: 'Diana', tags: null },
    { _id: '5', name: 'Eve' }, // Missing tags field
  ];

  function createExecutor(docs: Document[] = testDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('basic unwind', () => {
    test('unwinds array field with string path', async () => {
      const executor = createExecutor([testDocs[0], testDocs[1]]);
      const pipeline: AggregationStage[] = [
        { $unwind: '$tags' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(5); // 3 + 2 tags
      expect(result.filter(d => d.name === 'Alice').length).toBe(3);
      expect(result.filter(d => d.name === 'Bob').length).toBe(2);
      expect(result[0].tags).toBe('frontend');
      expect(result[1].tags).toBe('react');
    });

    test('unwinds with object path notation', async () => {
      const executor = createExecutor([testDocs[0]]);
      const pipeline: AggregationStage[] = [
        { $unwind: { path: '$tags' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
    });

    test('excludes documents with empty arrays by default', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $unwind: '$tags' }
      ];

      const result = await executor.execute(pipeline);

      // Alice (3) + Bob (2) = 5, Charlie/Diana/Eve excluded
      expect(result.length).toBe(5);
      expect(result.some(d => d.name === 'Charlie')).toBe(false);
      expect(result.some(d => d.name === 'Diana')).toBe(false);
      expect(result.some(d => d.name === 'Eve')).toBe(false);
    });

    test('excludes documents with null field by default', async () => {
      const executor = createExecutor([testDocs[3]]); // Diana with null tags
      const pipeline: AggregationStage[] = [
        { $unwind: '$tags' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });
  });

  describe('preserveNullAndEmptyArrays', () => {
    test('preserves documents with empty arrays', async () => {
      const executor = createExecutor([testDocs[2]]); // Charlie with empty tags
      const pipeline: AggregationStage[] = [
        { $unwind: { path: '$tags', preserveNullAndEmptyArrays: true } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].name).toBe('Charlie');
      expect(result[0].tags).toBe(null);
    });

    test('preserves documents with null field', async () => {
      const executor = createExecutor([testDocs[3]]); // Diana with null tags
      const pipeline: AggregationStage[] = [
        { $unwind: { path: '$tags', preserveNullAndEmptyArrays: true } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].name).toBe('Diana');
    });

    test('preserves documents with missing field', async () => {
      const executor = createExecutor([testDocs[4]]); // Eve without tags
      const pipeline: AggregationStage[] = [
        { $unwind: { path: '$tags', preserveNullAndEmptyArrays: true } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].name).toBe('Eve');
    });
  });

  describe('includeArrayIndex', () => {
    test('includes array index in output', async () => {
      const executor = createExecutor([testDocs[0]]);
      const pipeline: AggregationStage[] = [
        { $unwind: { path: '$tags', includeArrayIndex: 'tagIndex' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].tagIndex).toBe(0);
      expect(result[1].tagIndex).toBe(1);
      expect(result[2].tagIndex).toBe(2);
    });
  });

  describe('nested arrays', () => {
    test('unwinds nested array field', async () => {
      const nestedDocs: Document[] = [
        { _id: '1', user: { skills: ['js', 'ts'] } }
      ];
      const executor = createExecutor(nestedDocs);
      const pipeline: AggregationStage[] = [
        { $unwind: '$user.skills' }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0].user.skills).toBe('js');
      expect(result[1].user.skills).toBe('ts');
    });
  });
});

describe('Aggregation Pipeline - $addFields/$set Stage', () => {
  const testDocs: Document[] = [
    { _id: '1', name: 'Alice', price: 100, quantity: 5 },
    { _id: '2', name: 'Bob', price: 200, quantity: 3 },
    { _id: '3', name: 'Charlie', price: 150, quantity: 7 },
  ];

  function createExecutor(docs: Document[] = testDocs): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('$addFields', () => {
    test('adds literal value field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: { category: 'product' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].category).toBe('product');
      expect(result[1].category).toBe('product');
    });

    test('adds computed field with $multiply', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: { total: { $multiply: ['$price', '$quantity'] } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].total).toBe(500);  // 100 * 5
      expect(result[1].total).toBe(600);  // 200 * 3
      expect(result[2].total).toBe(1050); // 150 * 7
    });

    test('adds field from another field reference', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: { productName: '$name' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].productName).toBe('Alice');
      expect(result[0].name).toBe('Alice'); // Original still exists
    });

    test('overwrites existing field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: { name: 'Updated' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].name).toBe('Updated');
      expect(result[1].name).toBe('Updated');
    });

    test('adds multiple fields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: {
          total: { $multiply: ['$price', '$quantity'] },
          category: 'item'
        } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].total).toBe(500);
      expect(result[0].category).toBe('item');
    });

    test('adds nested field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $addFields: { 'meta.createdBy': 'system' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].meta.createdBy).toBe('system');
    });
  });

  describe('$set (alias for $addFields)', () => {
    test('$set works same as $addFields', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $set: { status: 'active' } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].status).toBe('active');
    });

    test('$set with computed field', async () => {
      const executor = createExecutor();
      const pipeline: AggregationStage[] = [
        { $set: { doubled: { $multiply: ['$quantity', 2] } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].doubled).toBe(10);
      expect(result[1].doubled).toBe(6);
    });
  });
});

describe('Aggregation Pipeline - $lookup Stage', () => {
  const orders: Document[] = [
    { _id: 'o1', customerId: 'c1', amount: 100 },
    { _id: 'o2', customerId: 'c1', amount: 200 },
    { _id: 'o3', customerId: 'c2', amount: 150 },
  ];

  const customers: Document[] = [
    { _id: 'c1', name: 'Alice' },
    { _id: 'c2', name: 'Bob' },
  ];

  describe('basic lookup', () => {
    test('joins documents from foreign collection', async () => {
      const executor = new PipelineExecutor(orders);
      const pipeline: AggregationStage[] = [
        {
          $lookup: {
            from: 'customers',
            localField: 'customerId',
            foreignField: '_id',
            as: 'customer',
            _foreignDocs: customers // For testing
          } as any
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0].customer).toBeDefined();
      expect(result[0].customer.length).toBe(1);
      expect(result[0].customer[0].name).toBe('Alice');
    });

    test('returns empty array when no match', async () => {
      const ordersWithNoMatch: Document[] = [
        { _id: 'o1', customerId: 'c99', amount: 100 },
      ];
      const executor = new PipelineExecutor(ordersWithNoMatch);
      const pipeline: AggregationStage[] = [
        {
          $lookup: {
            from: 'customers',
            localField: 'customerId',
            foreignField: '_id',
            as: 'customer',
            _foreignDocs: customers
          } as any
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].customer).toEqual([]);
    });

    test('returns multiple matches', async () => {
      const items: Document[] = [
        { _id: 'i1', category: 'A' },
        { _id: 'i2', category: 'A' },
        { _id: 'i3', category: 'B' },
      ];
      const categories: Document[] = [
        { _id: '1', code: 'A', name: 'Category A' },
      ];

      const categoryDocs: Document[] = [{ code: 'A' }];
      const executor = new PipelineExecutor(categoryDocs);
      const pipeline: AggregationStage[] = [
        {
          $lookup: {
            from: 'items',
            localField: 'code',
            foreignField: 'category',
            as: 'items',
            _foreignDocs: items
          } as any
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].items.length).toBe(2);
    });
  });

  describe('lookup without foreign docs (default behavior)', () => {
    test('returns empty array when _foreignDocs not provided', async () => {
      const executor = new PipelineExecutor(orders);
      const pipeline: AggregationStage[] = [
        {
          $lookup: {
            from: 'customers',
            localField: 'customerId',
            foreignField: '_id',
            as: 'customer'
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result[0].customer).toEqual([]);
    });
  });
});

describe('Combined Advanced Stages', () => {
  test('$addFields followed by $unwind', async () => {
    const docs: Document[] = [
      { _id: '1', items: [{ name: 'a', price: 10 }, { name: 'b', price: 20 }] }
    ];
    const executor = new PipelineExecutor(docs);
    const pipeline: AggregationStage[] = [
      { $addFields: { itemCount: 2 } },
      { $unwind: '$items' }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(2);
    expect(result[0].itemCount).toBe(2);
    expect(result[0].items.name).toBe('a');
  });

  test('$unwind followed by $match', async () => {
    const docs: Document[] = [
      { _id: '1', tags: ['frontend', 'backend', 'devops'] }
    ];
    const executor = new PipelineExecutor(docs);
    const pipeline: AggregationStage[] = [
      { $unwind: '$tags' },
      { $match: { tags: 'frontend' } }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].tags).toBe('frontend');
  });
});
