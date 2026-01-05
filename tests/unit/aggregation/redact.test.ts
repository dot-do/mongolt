/**
 * $redact Stage Tests
 * Tests for $redact in aggregation pipeline
 *
 * The $redact stage restricts document content based on information stored
 * in the documents themselves. It processes each document at every level
 * (document, embedded documents, arrays).
 *
 * System variables:
 * - $$DESCEND: Keep this level, continue checking nested documents
 * - $$PRUNE: Remove this level entirely
 * - $$KEEP: Keep this level and all nested without further checking
 */

import { describe, test, expect } from 'bun:test';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('Aggregation Pipeline - $redact Stage', () => {
  // Create executor with test documents
  function createExecutor(docs: Document[]): PipelineExecutor {
    return new PipelineExecutor(docs);
  }

  describe('Basic $cond with $$PRUNE/$$DESCEND', () => {
    test('filters documents based on level field', async () => {
      const docs: Document[] = [
        { _id: '1', level: 'public', title: 'Public Document' },
        { _id: '2', level: 'restricted', title: 'Restricted Document' },
        { _id: '3', level: 'public', title: 'Another Public Document' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe('1');
      expect(result[1]._id).toBe('3');
    });

    test('prunes all documents when condition is never met', async () => {
      const docs: Document[] = [
        { _id: '1', status: 'draft' },
        { _id: '2', status: 'draft' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$status', 'published'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('keeps all documents with $$DESCEND when condition is always met', async () => {
      const docs: Document[] = [
        { _id: '1', active: true },
        { _id: '2', active: true },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$active', true] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
    });
  });

  describe('$$KEEP to preserve nested without checking', () => {
    test('$$KEEP preserves entire document without checking nested levels', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level: 'admin',
          data: {
            level: 'restricted', // Would be pruned if checked
            secret: 'sensitive info',
          },
        },
        {
          _id: '2',
          level: 'user',
          data: {
            level: 'public',
            info: 'public info',
          },
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'admin'] },
              then: '$$KEEP', // Keep everything including nested
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('1');
      // Nested data should be preserved even though its level is 'restricted'
      expect(result[0].data.level).toBe('restricted');
      expect(result[0].data.secret).toBe('sensitive info');
    });
  });

  describe('Nested document redaction', () => {
    test('redacts nested documents based on their level', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level: 'public',
          title: 'Document 1',
          subsection: {
            level: 'restricted',
            content: 'Secret content',
          },
          anotherSection: {
            level: 'public',
            content: 'Public content',
          },
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('1');
      expect(result[0].title).toBe('Document 1');
      // subsection should be pruned (level: 'restricted')
      expect(result[0].subsection).toBeUndefined();
      // anotherSection should be kept (level: 'public')
      expect(result[0].anotherSection).toBeDefined();
      expect(result[0].anotherSection.content).toBe('Public content');
    });

    test('preserves deeply nested public content', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level: 'public',
          nested1: {
            level: 'public',
            nested2: {
              level: 'public',
              value: 'deep value',
            },
          },
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].nested1.nested2.value).toBe('deep value');
    });
  });

  describe('Array element redaction', () => {
    test('redacts array elements based on their level', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level: 'public',
          items: [
            { level: 'public', name: 'Item 1' },
            { level: 'restricted', name: 'Item 2' },
            { level: 'public', name: 'Item 3' },
          ],
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].items.length).toBe(2);
      expect(result[0].items[0].name).toBe('Item 1');
      expect(result[0].items[1].name).toBe('Item 3');
    });

    test('preserves primitive array elements', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level: 'public',
          tags: ['tag1', 'tag2', 'tag3'],
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].tags).toEqual(['tag1', 'tag2', 'tag3']);
    });

    test('handles nested arrays with objects', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          level: 'public',
          matrix: [
            [
              { level: 'public', value: 1 },
              { level: 'restricted', value: 2 },
            ],
            [
              { level: 'public', value: 3 },
            ],
          ],
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].matrix[0].length).toBe(1);
      expect(result[0].matrix[0][0].value).toBe(1);
      expect(result[0].matrix[1].length).toBe(1);
      expect(result[0].matrix[1][0].value).toBe(3);
    });
  });

  describe('Access control pattern', () => {
    test('implements user access level pattern using $in', async () => {
      const userRoles = ['public', 'internal'];

      const docs: Document[] = [
        {
          _id: '1',
          title: 'Company Document',
          level: 'public',
          sections: [
            { level: 'public', content: 'Public intro' },
            { level: 'confidential', content: 'Confidential details' },
            { level: 'internal', content: 'Internal info' },
          ],
        },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $in: ['$level', userRoles] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].sections.length).toBe(2);
      expect(result[0].sections[0].content).toBe('Public intro');
      expect(result[0].sections[1].content).toBe('Internal info');
    });

    test('filters by numeric access level', async () => {
      const docs: Document[] = [
        {
          _id: '1',
          accessLevel: 1,
          title: 'Document with nested',
          nested: {
            accessLevel: 3,
            secret: 'high level secret',
          },
          another: {
            accessLevel: 2,
            info: 'mid level info',
          },
        },
      ];

      const userLevel = 2;

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $lte: ['$accessLevel', userLevel] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0].title).toBe('Document with nested');
      // nested (accessLevel: 3) should be pruned
      expect(result[0].nested).toBeUndefined();
      // another (accessLevel: 2) should be kept
      expect(result[0].another.info).toBe('mid level info');
    });
  });

  describe('Combined with other stages', () => {
    test('$redact after $match', async () => {
      const docs: Document[] = [
        { _id: '1', category: 'A', level: 'public', value: 10 },
        { _id: '2', category: 'B', level: 'restricted', value: 20 },
        { _id: '3', category: 'A', level: 'restricted', value: 30 },
        { _id: '4', category: 'A', level: 'public', value: 40 },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $match: { category: 'A' } },
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe('1');
      expect(result[1]._id).toBe('4');
    });

    test('$project after $redact', async () => {
      const docs: Document[] = [
        { _id: '1', level: 'public', name: 'Test', secret: 'hidden' },
        { _id: '2', level: 'restricted', name: 'Secret', secret: 'very hidden' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
        { $project: { name: 1, _id: 0 } },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]).toEqual({ name: 'Test' });
    });

    test('$sort after $redact', async () => {
      const docs: Document[] = [
        { _id: '3', level: 'public', order: 3 },
        { _id: '1', level: 'public', order: 1 },
        { _id: '2', level: 'restricted', order: 2 },
        { _id: '4', level: 'public', order: 4 },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
        { $sort: { order: 1 } },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(3);
      expect(result[0]._id).toBe('1');
      expect(result[1]._id).toBe('3');
      expect(result[2]._id).toBe('4');
    });
  });

  describe('$cond array form', () => {
    test('supports array form of $cond', async () => {
      const docs: Document[] = [
        { _id: '1', visible: true, content: 'Visible content' },
        { _id: '2', visible: false, content: 'Hidden content' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: ['$visible', '$$DESCEND', '$$PRUNE'],
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('1');
    });
  });

  describe('Logical operators in conditions', () => {
    test('$and condition', async () => {
      const docs: Document[] = [
        { _id: '1', level: 'public', status: 'active' },
        { _id: '2', level: 'public', status: 'inactive' },
        { _id: '3', level: 'restricted', status: 'active' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: {
                $and: [
                  { $eq: ['$level', 'public'] },
                  { $eq: ['$status', 'active'] },
                ],
              },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('1');
    });

    test('$or condition', async () => {
      const docs: Document[] = [
        { _id: '1', level: 'public', role: 'user' },
        { _id: '2', level: 'restricted', role: 'admin' },
        { _id: '3', level: 'restricted', role: 'user' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: {
                $or: [
                  { $eq: ['$level', 'public'] },
                  { $eq: ['$role', 'admin'] },
                ],
              },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe('1');
      expect(result[1]._id).toBe('2');
    });

    test('$not condition', async () => {
      const docs: Document[] = [
        { _id: '1', restricted: false },
        { _id: '2', restricted: true },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $not: { $eq: ['$restricted', true] } },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('1');
    });
  });

  describe('$in operator', () => {
    test('uses $in for role-based access', async () => {
      const allowedRoles = ['admin', 'editor'];

      const docs: Document[] = [
        { _id: '1', role: 'admin', content: 'Admin content' },
        { _id: '2', role: 'viewer', content: 'Viewer content' },
        { _id: '3', role: 'editor', content: 'Editor content' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $in: ['$role', allowedRoles] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]._id).toBe('1');
      expect(result[1]._id).toBe('3');
    });
  });

  describe('Edge cases', () => {
    test('handles empty documents array', async () => {
      const executor = createExecutor([]);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('handles documents without level field', async () => {
      const docs: Document[] = [
        { _id: '1', name: 'No level field' },
        { _id: '2', level: 'public', name: 'Has level field' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      // First document doesn't have level='public', so it's pruned
      expect(result.length).toBe(1);
      expect(result[0]._id).toBe('2');
    });

    test('handles null values in documents', async () => {
      const docs: Document[] = [
        { _id: '1', level: 'public', data: null },
        { _id: '2', level: 'public', data: { level: 'public', value: 'test' } },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $eq: ['$level', 'public'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0].data).toBeNull();
      expect(result[1].data.value).toBe('test');
    });

    test('throws error for invalid redact result', async () => {
      const docs: Document[] = [
        { _id: '1', action: 'invalid' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: '$action', // Returns 'invalid' which is not a valid system variable
        },
      ];

      await expect(executor.execute(pipeline)).rejects.toThrow();
    });

    test('direct $$DESCEND returns all documents with nested', async () => {
      const docs: Document[] = [
        { _id: '1', nested: { value: 1 } },
        { _id: '2', nested: { value: 2 } },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $redact: '$$DESCEND' },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0].nested.value).toBe(1);
      expect(result[1].nested.value).toBe(2);
    });

    test('direct $$PRUNE removes all documents', async () => {
      const docs: Document[] = [
        { _id: '1', value: 1 },
        { _id: '2', value: 2 },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $redact: '$$PRUNE' },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(0);
    });

    test('direct $$KEEP preserves all documents', async () => {
      const docs: Document[] = [
        { _id: '1', value: 1 },
        { _id: '2', value: 2 },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        { $redact: '$$KEEP' },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
    });
  });

  describe('Comparison operators', () => {
    test('$gt comparison', async () => {
      const docs: Document[] = [
        { _id: '1', score: 100 },
        { _id: '2', score: 50 },
        { _id: '3', score: 75 },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $gt: ['$score', 60] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0].score).toBe(100);
      expect(result[1].score).toBe(75);
    });

    test('$ne comparison', async () => {
      const docs: Document[] = [
        { _id: '1', status: 'deleted' },
        { _id: '2', status: 'active' },
        { _id: '3', status: 'pending' },
      ];

      const executor = createExecutor(docs);
      const pipeline: AggregationStage[] = [
        {
          $redact: {
            $cond: {
              if: { $ne: ['$status', 'deleted'] },
              then: '$$DESCEND',
              else: '$$PRUNE',
            },
          },
        },
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.every(d => d.status !== 'deleted')).toBe(true);
    });
  });
});
