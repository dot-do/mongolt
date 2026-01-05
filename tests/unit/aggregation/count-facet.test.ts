/**
 * $count and $facet Stage Tests
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $count Stage', () => {
  const testDocs: Document[] = [
    { _id: '1', category: 'A', value: 10 },
    { _id: '2', category: 'B', value: 20 },
    { _id: '3', category: 'A', value: 30 },
    { _id: '4', category: 'C', value: 40 },
    { _id: '5', category: 'A', value: 50 },
  ];

  test('counts all documents', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      { $count: 'total' }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].total).toBe(5);
  });

  test('counts documents after $match', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      { $match: { category: 'A' } },
      { $count: 'categoryACount' }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].categoryACount).toBe(3);
  });

  test('returns 0 for empty result set', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      { $match: { category: 'Z' } },
      { $count: 'count' }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].count).toBe(0);
  });

  test('counts after $limit', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      { $limit: 3 },
      { $count: 'limitedCount' }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].limitedCount).toBe(3);
  });

  test('uses custom field name', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      { $count: 'myCustomCountField' }
    ];

    const result = await executor.execute(pipeline);

    expect(result[0].myCustomCountField).toBe(5);
    expect(result[0].total).toBeUndefined();
  });
});

describe('Aggregation Pipeline - $facet Stage', () => {
  const testDocs: Document[] = [
    { _id: '1', category: 'A', price: 100, inStock: true },
    { _id: '2', category: 'B', price: 200, inStock: false },
    { _id: '3', category: 'A', price: 150, inStock: true },
    { _id: '4', category: 'C', price: 300, inStock: true },
    { _id: '5', category: 'B', price: 250, inStock: false },
  ];

  test('runs multiple pipelines on same input', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      {
        $facet: {
          categoryCounts: [
            { $group: { _id: '$category', count: { $sum: 1 } } }
          ],
          total: [
            { $count: 'count' }
          ]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].categoryCounts).toBeDefined();
    expect(result[0].total).toBeDefined();
    expect(result[0].categoryCounts.length).toBe(3); // A, B, C
    expect(result[0].total[0].count).toBe(5);
  });

  test('each facet gets all input documents', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      {
        $facet: {
          categoryA: [
            { $match: { category: 'A' } },
            { $count: 'count' }
          ],
          categoryB: [
            { $match: { category: 'B' } },
            { $count: 'count' }
          ],
          all: [
            { $count: 'count' }
          ]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result[0].categoryA[0].count).toBe(2);
    expect(result[0].categoryB[0].count).toBe(2);
    expect(result[0].all[0].count).toBe(5);
  });

  test('supports complex pipelines in facets', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      {
        $facet: {
          priceStats: [
            { $group: {
              _id: null,
              avg: { $avg: '$price' },
              min: { $min: '$price' },
              max: { $max: '$price' }
            }}
          ],
          topExpensive: [
            { $sort: { price: -1 } },
            { $limit: 2 },
            { $project: { _id: 1, price: 1 } }
          ]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result[0].priceStats[0].avg).toBe(200);
    expect(result[0].priceStats[0].min).toBe(100);
    expect(result[0].priceStats[0].max).toBe(300);
    expect(result[0].topExpensive.length).toBe(2);
    expect(result[0].topExpensive[0].price).toBe(300);
    expect(result[0].topExpensive[1].price).toBe(250);
  });

  test('facet with $match before it', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      { $match: { inStock: true } },
      {
        $facet: {
          count: [{ $count: 'n' }],
          items: [{ $project: { _id: 1, category: 1 } }]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result[0].count[0].n).toBe(3); // Only 3 in stock
    expect(result[0].items.length).toBe(3);
  });

  test('empty facet result', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      {
        $facet: {
          noMatch: [
            { $match: { category: 'Z' } }
          ]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result[0].noMatch).toEqual([]);
  });

  test('single facet', async () => {
    const executor = new PipelineExecutor(testDocs);
    const pipeline: AggregationStage[] = [
      {
        $facet: {
          onlyFacet: [
            { $sort: { price: 1 } },
            { $limit: 1 }
          ]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result.length).toBe(1);
    expect(result[0].onlyFacet.length).toBe(1);
    expect(result[0].onlyFacet[0].price).toBe(100);
  });
});

describe('$count and $facet Combined', () => {
  const docs: Document[] = [
    { _id: '1', status: 'active', type: 'user' },
    { _id: '2', status: 'inactive', type: 'user' },
    { _id: '3', status: 'active', type: 'admin' },
    { _id: '4', status: 'active', type: 'user' },
    { _id: '5', status: 'pending', type: 'user' },
  ];

  test('pagination metadata pattern', async () => {
    const executor = new PipelineExecutor(docs);
    const pipeline: AggregationStage[] = [
      { $match: { type: 'user' } },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: 1 },
            { $limit: 2 }
          ]
        }
      }
    ];

    const result = await executor.execute(pipeline);

    expect(result[0].metadata[0].total).toBe(4); // 4 users
    expect(result[0].data.length).toBe(2); // Page of 2 items
  });
});
