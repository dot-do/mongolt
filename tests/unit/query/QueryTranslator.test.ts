/**
 * QueryTranslator Tests
 * TDD: RED phase - These tests should fail initially
 */

import { describe, test, expect } from 'bun:test';
import { QueryTranslator } from '../../../src/query/QueryTranslator';

describe('QueryTranslator', () => {
  const translator = new QueryTranslator();

  describe('Comparison Operators', () => {
    describe('$eq - equality', () => {
      test('implicit $eq with string value', () => {
        const result = translator.translate({ name: 'John' });
        expect(result.sql).toBe("json_extract(data, '$.name') = ?");
        expect(result.params).toEqual(['John']);
      });

      test('implicit $eq with number value', () => {
        const result = translator.translate({ age: 25 });
        expect(result.sql).toBe("json_extract(data, '$.age') = ?");
        expect(result.params).toEqual([25]);
      });

      test('implicit $eq with boolean value', () => {
        const result = translator.translate({ active: true });
        expect(result.sql).toBe("json_extract(data, '$.active') = ?");
        expect(result.params).toEqual([true]);
      });

      test('implicit $eq with null value', () => {
        const result = translator.translate({ deleted: null });
        expect(result.sql).toBe("json_extract(data, '$.deleted') IS NULL");
        expect(result.params).toEqual([]);
      });

      test('explicit $eq operator', () => {
        const result = translator.translate({ age: { $eq: 25 } });
        expect(result.sql).toBe("json_extract(data, '$.age') = ?");
        expect(result.params).toEqual([25]);
      });

      test('explicit $eq with null', () => {
        const result = translator.translate({ status: { $eq: null } });
        expect(result.sql).toBe("json_extract(data, '$.status') IS NULL");
        expect(result.params).toEqual([]);
      });
    });

    describe('$ne - not equal', () => {
      test('$ne with string value', () => {
        const result = translator.translate({ status: { $ne: 'deleted' } });
        expect(result.sql).toBe("json_extract(data, '$.status') != ?");
        expect(result.params).toEqual(['deleted']);
      });

      test('$ne with number value', () => {
        const result = translator.translate({ count: { $ne: 0 } });
        expect(result.sql).toBe("json_extract(data, '$.count') != ?");
        expect(result.params).toEqual([0]);
      });

      test('$ne with null', () => {
        const result = translator.translate({ email: { $ne: null } });
        expect(result.sql).toBe("json_extract(data, '$.email') IS NOT NULL");
        expect(result.params).toEqual([]);
      });
    });

    describe('$gt - greater than', () => {
      test('$gt with number', () => {
        const result = translator.translate({ age: { $gt: 18 } });
        expect(result.sql).toBe("json_extract(data, '$.age') > ?");
        expect(result.params).toEqual([18]);
      });

      test('$gt with string (lexicographic comparison)', () => {
        const result = translator.translate({ name: { $gt: 'A' } });
        expect(result.sql).toBe("json_extract(data, '$.name') > ?");
        expect(result.params).toEqual(['A']);
      });
    });

    describe('$gte - greater than or equal', () => {
      test('$gte with number', () => {
        const result = translator.translate({ age: { $gte: 18 } });
        expect(result.sql).toBe("json_extract(data, '$.age') >= ?");
        expect(result.params).toEqual([18]);
      });

      test('$gte with zero', () => {
        const result = translator.translate({ balance: { $gte: 0 } });
        expect(result.sql).toBe("json_extract(data, '$.balance') >= ?");
        expect(result.params).toEqual([0]);
      });
    });

    describe('$lt - less than', () => {
      test('$lt with number', () => {
        const result = translator.translate({ age: { $lt: 65 } });
        expect(result.sql).toBe("json_extract(data, '$.age') < ?");
        expect(result.params).toEqual([65]);
      });

      test('$lt with negative number', () => {
        const result = translator.translate({ temperature: { $lt: -10 } });
        expect(result.sql).toBe("json_extract(data, '$.temperature') < ?");
        expect(result.params).toEqual([-10]);
      });
    });

    describe('$lte - less than or equal', () => {
      test('$lte with number', () => {
        const result = translator.translate({ age: { $lte: 65 } });
        expect(result.sql).toBe("json_extract(data, '$.age') <= ?");
        expect(result.params).toEqual([65]);
      });

      test('$lte with decimal', () => {
        const result = translator.translate({ price: { $lte: 99.99 } });
        expect(result.sql).toBe("json_extract(data, '$.price') <= ?");
        expect(result.params).toEqual([99.99]);
      });
    });

    describe('$in - value in array', () => {
      test('$in with string array', () => {
        const result = translator.translate({ status: { $in: ['active', 'pending'] } });
        expect(result.sql).toBe("json_extract(data, '$.status') IN (?, ?)");
        expect(result.params).toEqual(['active', 'pending']);
      });

      test('$in with number array', () => {
        const result = translator.translate({ priority: { $in: [1, 2, 3] } });
        expect(result.sql).toBe("json_extract(data, '$.priority') IN (?, ?, ?)");
        expect(result.params).toEqual([1, 2, 3]);
      });

      test('$in with single value', () => {
        const result = translator.translate({ type: { $in: ['admin'] } });
        expect(result.sql).toBe("json_extract(data, '$.type') IN (?)");
        expect(result.params).toEqual(['admin']);
      });

      test('$in with empty array returns no match', () => {
        const result = translator.translate({ status: { $in: [] } });
        expect(result.sql).toBe('1 = 0');
        expect(result.params).toEqual([]);
      });

      test('$in with mixed types', () => {
        const result = translator.translate({ value: { $in: ['test', 123, true] } });
        expect(result.sql).toBe("json_extract(data, '$.value') IN (?, ?, ?)");
        expect(result.params).toEqual(['test', 123, true]);
      });
    });

    describe('$nin - value not in array', () => {
      test('$nin with string array', () => {
        const result = translator.translate({ status: { $nin: ['deleted', 'archived'] } });
        expect(result.sql).toBe("json_extract(data, '$.status') NOT IN (?, ?)");
        expect(result.params).toEqual(['deleted', 'archived']);
      });

      test('$nin with single value', () => {
        const result = translator.translate({ role: { $nin: ['banned'] } });
        expect(result.sql).toBe("json_extract(data, '$.role') NOT IN (?)");
        expect(result.params).toEqual(['banned']);
      });

      test('$nin with empty array matches all', () => {
        const result = translator.translate({ status: { $nin: [] } });
        expect(result.sql).toBe('1 = 1');
        expect(result.params).toEqual([]);
      });
    });

    describe('Nested fields', () => {
      test('single level nesting', () => {
        const result = translator.translate({ 'address.city': 'NYC' });
        expect(result.sql).toBe("json_extract(data, '$.address.city') = ?");
        expect(result.params).toEqual(['NYC']);
      });

      test('deep nesting', () => {
        const result = translator.translate({ 'user.profile.settings.theme': 'dark' });
        expect(result.sql).toBe("json_extract(data, '$.user.profile.settings.theme') = ?");
        expect(result.params).toEqual(['dark']);
      });

      test('nested field with comparison operator', () => {
        const result = translator.translate({ 'stats.views': { $gt: 100 } });
        expect(result.sql).toBe("json_extract(data, '$.stats.views') > ?");
        expect(result.params).toEqual([100]);
      });

      test('nested field with $in operator', () => {
        const result = translator.translate({ 'metadata.tags': { $in: ['featured', 'popular'] } });
        expect(result.sql).toBe("json_extract(data, '$.metadata.tags') IN (?, ?)");
        expect(result.params).toEqual(['featured', 'popular']);
      });
    });

    describe('Multiple fields (implicit $and)', () => {
      test('two fields', () => {
        const result = translator.translate({ name: 'John', age: 25 });
        expect(result.sql).toBe("json_extract(data, '$.name') = ? AND json_extract(data, '$.age') = ?");
        expect(result.params).toEqual(['John', 25]);
      });

      test('three fields with mixed operators', () => {
        const result = translator.translate({
          status: 'active',
          age: { $gte: 18 },
          role: { $in: ['user', 'admin'] }
        });
        expect(result.sql).toBe(
          "json_extract(data, '$.status') = ? AND json_extract(data, '$.age') >= ? AND json_extract(data, '$.role') IN (?, ?)"
        );
        expect(result.params).toEqual(['active', 18, 'user', 'admin']);
      });
    });

    describe('Empty filter', () => {
      test('empty object matches all', () => {
        const result = translator.translate({});
        expect(result.sql).toBe('1 = 1');
        expect(result.params).toEqual([]);
      });
    });

    describe('_id field handling', () => {
      test('_id uses _id column directly', () => {
        const result = translator.translate({ _id: 'abc123' });
        expect(result.sql).toBe('_id = ?');
        expect(result.params).toEqual(['abc123']);
      });

      test('_id with $eq operator', () => {
        const result = translator.translate({ _id: { $eq: 'abc123' } });
        expect(result.sql).toBe('_id = ?');
        expect(result.params).toEqual(['abc123']);
      });

      test('_id with $in operator', () => {
        const result = translator.translate({ _id: { $in: ['id1', 'id2', 'id3'] } });
        expect(result.sql).toBe('_id IN (?, ?, ?)');
        expect(result.params).toEqual(['id1', 'id2', 'id3']);
      });

      test('_id with $ne operator', () => {
        const result = translator.translate({ _id: { $ne: 'abc123' } });
        expect(result.sql).toBe('_id != ?');
        expect(result.params).toEqual(['abc123']);
      });
    });

    describe('Combined operators on same field', () => {
      test('range query with $gt and $lt', () => {
        const result = translator.translate({ age: { $gt: 18, $lt: 65 } });
        expect(result.sql).toBe("json_extract(data, '$.age') > ? AND json_extract(data, '$.age') < ?");
        expect(result.params).toEqual([18, 65]);
      });

      test('range query with $gte and $lte', () => {
        const result = translator.translate({ price: { $gte: 10, $lte: 100 } });
        expect(result.sql).toBe("json_extract(data, '$.price') >= ? AND json_extract(data, '$.price') <= ?");
        expect(result.params).toEqual([10, 100]);
      });

      test('$ne combined with $gt', () => {
        const result = translator.translate({ score: { $ne: 0, $gt: -10 } });
        expect(result.sql).toBe("json_extract(data, '$.score') != ? AND json_extract(data, '$.score') > ?");
        expect(result.params).toEqual([0, -10]);
      });
    });
  });

  describe('Logical Operators', () => {
    describe('$and - explicit AND', () => {
      test('$and with two conditions', () => {
        const result = translator.translate({
          $and: [{ age: { $gt: 18 } }, { age: { $lt: 65 } }]
        });
        expect(result.sql).toBe("(json_extract(data, '$.age') > ? AND json_extract(data, '$.age') < ?)");
        expect(result.params).toEqual([18, 65]);
      });

      test('$and with three conditions', () => {
        const result = translator.translate({
          $and: [
            { status: 'active' },
            { role: 'admin' },
            { verified: true }
          ]
        });
        expect(result.sql).toBe(
          "(json_extract(data, '$.status') = ? AND json_extract(data, '$.role') = ? AND json_extract(data, '$.verified') = ?)"
        );
        expect(result.params).toEqual(['active', 'admin', true]);
      });

      test('$and with single condition', () => {
        const result = translator.translate({
          $and: [{ name: 'John' }]
        });
        expect(result.sql).toBe("(json_extract(data, '$.name') = ?)");
        expect(result.params).toEqual(['John']);
      });

      test('$and with empty array', () => {
        const result = translator.translate({ $and: [] });
        expect(result.sql).toBe('1 = 1');
        expect(result.params).toEqual([]);
      });
    });

    describe('$or - logical OR', () => {
      test('$or with two conditions', () => {
        const result = translator.translate({
          $or: [{ status: 'active' }, { role: 'admin' }]
        });
        expect(result.sql).toBe("(json_extract(data, '$.status') = ? OR json_extract(data, '$.role') = ?)");
        expect(result.params).toEqual(['active', 'admin']);
      });

      test('$or with three conditions', () => {
        const result = translator.translate({
          $or: [
            { priority: 'high' },
            { urgent: true },
            { deadline: { $lt: '2024-01-01' } }
          ]
        });
        expect(result.sql).toBe(
          "(json_extract(data, '$.priority') = ? OR json_extract(data, '$.urgent') = ? OR json_extract(data, '$.deadline') < ?)"
        );
        expect(result.params).toEqual(['high', true, '2024-01-01']);
      });

      test('$or with comparison operators', () => {
        const result = translator.translate({
          $or: [{ age: { $lt: 18 } }, { age: { $gt: 65 } }]
        });
        expect(result.sql).toBe("(json_extract(data, '$.age') < ? OR json_extract(data, '$.age') > ?)");
        expect(result.params).toEqual([18, 65]);
      });

      test('$or with single condition', () => {
        const result = translator.translate({
          $or: [{ active: true }]
        });
        expect(result.sql).toBe("(json_extract(data, '$.active') = ?)");
        expect(result.params).toEqual([true]);
      });

      test('$or with empty array', () => {
        const result = translator.translate({ $or: [] });
        expect(result.sql).toBe('1 = 0');
        expect(result.params).toEqual([]);
      });
    });

    describe('$nor - NOT OR (none match)', () => {
      test('$nor with single condition', () => {
        const result = translator.translate({
          $nor: [{ deleted: true }]
        });
        expect(result.sql).toBe("NOT (json_extract(data, '$.deleted') = ?)");
        expect(result.params).toEqual([true]);
      });

      test('$nor with two conditions', () => {
        const result = translator.translate({
          $nor: [{ status: 'deleted' }, { status: 'archived' }]
        });
        expect(result.sql).toBe(
          "NOT (json_extract(data, '$.status') = ? OR json_extract(data, '$.status') = ?)"
        );
        expect(result.params).toEqual(['deleted', 'archived']);
      });

      test('$nor with empty array', () => {
        const result = translator.translate({ $nor: [] });
        expect(result.sql).toBe('1 = 1');
        expect(result.params).toEqual([]);
      });
    });

    describe('$not - negation', () => {
      test('$not with $gt', () => {
        const result = translator.translate({ age: { $not: { $gt: 18 } } });
        expect(result.sql).toBe("NOT (json_extract(data, '$.age') > ?)");
        expect(result.params).toEqual([18]);
      });

      test('$not with $eq', () => {
        const result = translator.translate({ status: { $not: { $eq: 'active' } } });
        expect(result.sql).toBe("NOT (json_extract(data, '$.status') = ?)");
        expect(result.params).toEqual(['active']);
      });

      test('$not with $in', () => {
        const result = translator.translate({ role: { $not: { $in: ['admin', 'superuser'] } } });
        expect(result.sql).toBe("NOT (json_extract(data, '$.role') IN (?, ?))");
        expect(result.params).toEqual(['admin', 'superuser']);
      });

      test('$not with range', () => {
        const result = translator.translate({ price: { $not: { $gte: 100, $lte: 200 } } });
        expect(result.sql).toBe("NOT (json_extract(data, '$.price') >= ? AND json_extract(data, '$.price') <= ?)");
        expect(result.params).toEqual([100, 200]);
      });
    });

    describe('Nested logical operators', () => {
      test('$and inside $or', () => {
        const result = translator.translate({
          $or: [
            { $and: [{ age: { $gte: 18 } }, { age: { $lte: 30 } }] },
            { role: 'admin' }
          ]
        });
        expect(result.sql).toBe(
          "((json_extract(data, '$.age') >= ? AND json_extract(data, '$.age') <= ?) OR json_extract(data, '$.role') = ?)"
        );
        expect(result.params).toEqual([18, 30, 'admin']);
      });

      test('$or inside $and', () => {
        const result = translator.translate({
          $and: [
            { status: 'active' },
            { $or: [{ role: 'admin' }, { role: 'moderator' }] }
          ]
        });
        expect(result.sql).toBe(
          "(json_extract(data, '$.status') = ? AND (json_extract(data, '$.role') = ? OR json_extract(data, '$.role') = ?))"
        );
        expect(result.params).toEqual(['active', 'admin', 'moderator']);
      });

      test('deeply nested logical operators', () => {
        const result = translator.translate({
          $and: [
            { type: 'user' },
            {
              $or: [
                { $and: [{ verified: true }, { age: { $gte: 18 } }] },
                { role: 'admin' }
              ]
            }
          ]
        });
        expect(result.sql).toBe(
          "(json_extract(data, '$.type') = ? AND ((json_extract(data, '$.verified') = ? AND json_extract(data, '$.age') >= ?) OR json_extract(data, '$.role') = ?))"
        );
        expect(result.params).toEqual(['user', true, 18, 'admin']);
      });
    });

    describe('Logical operators combined with field conditions', () => {
      test('top-level field with $or', () => {
        const result = translator.translate({
          active: true,
          $or: [{ role: 'admin' }, { role: 'moderator' }]
        });
        expect(result.sql).toBe(
          "json_extract(data, '$.active') = ? AND (json_extract(data, '$.role') = ? OR json_extract(data, '$.role') = ?)"
        );
        expect(result.params).toEqual([true, 'admin', 'moderator']);
      });

      test('multiple fields with $and', () => {
        const result = translator.translate({
          status: 'active',
          $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }]
        });
        expect(result.sql).toBe(
          "json_extract(data, '$.status') = ? AND (json_extract(data, '$.age') >= ? AND json_extract(data, '$.age') <= ?)"
        );
        expect(result.params).toEqual(['active', 18, 65]);
      });
    });
  });

  describe('Element Operators', () => {
    describe('$exists', () => {
      test('$exists: true - field must exist', () => {
        const result = translator.translate({ email: { $exists: true } });
        expect(result.sql).toBe("json_type(data, '$.email') IS NOT NULL");
        expect(result.params).toEqual([]);
      });

      test('$exists: false - field must not exist', () => {
        const result = translator.translate({ deletedAt: { $exists: false } });
        expect(result.sql).toBe("json_type(data, '$.deletedAt') IS NULL");
        expect(result.params).toEqual([]);
      });

      test('$exists on _id field', () => {
        const result = translator.translate({ _id: { $exists: true } });
        expect(result.sql).toBe('_id IS NOT NULL');
        expect(result.params).toEqual([]);
      });

      test('$exists combined with other operators', () => {
        const result = translator.translate({
          age: { $exists: true, $gte: 18 }
        });
        expect(result.sql).toBe(
          "json_extract(data, '$.age') >= ? AND json_type(data, '$.age') IS NOT NULL"
        );
        expect(result.params).toEqual([18]);
      });

      test('$exists with nested field', () => {
        const result = translator.translate({ 'address.city': { $exists: true } });
        expect(result.sql).toBe("json_type(data, '$.address.city') IS NOT NULL");
        expect(result.params).toEqual([]);
      });
    });

    describe('$type', () => {
      test('$type: "string"', () => {
        const result = translator.translate({ name: { $type: 'string' } });
        expect(result.sql).toBe("json_type(data, '$.name') = 'text'");
        expect(result.params).toEqual([]);
      });

      test('$type: "number" - matches integer or real', () => {
        const result = translator.translate({ age: { $type: 'number' } });
        expect(result.sql).toBe(
          "(json_type(data, '$.age') = 'integer' OR json_type(data, '$.age') = 'real')"
        );
        expect(result.params).toEqual([]);
      });

      test('$type: "int"', () => {
        const result = translator.translate({ count: { $type: 'int' } });
        expect(result.sql).toBe("json_type(data, '$.count') = 'integer'");
        expect(result.params).toEqual([]);
      });

      test('$type: "double"', () => {
        const result = translator.translate({ price: { $type: 'double' } });
        expect(result.sql).toBe("json_type(data, '$.price') = 'real'");
        expect(result.params).toEqual([]);
      });

      test('$type: "bool"', () => {
        const result = translator.translate({ active: { $type: 'bool' } });
        expect(result.sql).toBe(
          "(json_type(data, '$.active') = 'true' OR json_type(data, '$.active') = 'false')"
        );
        expect(result.params).toEqual([]);
      });

      test('$type: "object"', () => {
        const result = translator.translate({ metadata: { $type: 'object' } });
        expect(result.sql).toBe("json_type(data, '$.metadata') = 'object'");
        expect(result.params).toEqual([]);
      });

      test('$type: "array"', () => {
        const result = translator.translate({ tags: { $type: 'array' } });
        expect(result.sql).toBe("json_type(data, '$.tags') = 'array'");
        expect(result.params).toEqual([]);
      });

      test('$type: "null"', () => {
        const result = translator.translate({ deleted: { $type: 'null' } });
        expect(result.sql).toBe("json_type(data, '$.deleted') = 'null'");
        expect(result.params).toEqual([]);
      });

      test('$type with numeric code (2 = string)', () => {
        const result = translator.translate({ name: { $type: 2 } });
        expect(result.sql).toBe("json_type(data, '$.name') = 'text'");
        expect(result.params).toEqual([]);
      });

      test('$type with numeric code (16 = int)', () => {
        const result = translator.translate({ count: { $type: 16 } });
        expect(result.sql).toBe("json_type(data, '$.count') = 'integer'");
        expect(result.params).toEqual([]);
      });

      test('$type on _id field (objectId)', () => {
        const result = translator.translate({ _id: { $type: 'objectId' } });
        expect(result.sql).toBe('_id IS NOT NULL');
        expect(result.params).toEqual([]);
      });

      test('$type with unknown type returns no match', () => {
        const result = translator.translate({ field: { $type: 'unknownType' } });
        expect(result.sql).toBe('1 = 0');
        expect(result.params).toEqual([]);
      });
    });

    describe('Element operators combined', () => {
      test('$exists and $type together', () => {
        const result = translator.translate({
          name: { $exists: true, $type: 'string' }
        });
        expect(result.sql).toBe(
          "json_type(data, '$.name') IS NOT NULL AND json_type(data, '$.name') = 'text'"
        );
        expect(result.params).toEqual([]);
      });

      test('element and comparison operators together', () => {
        const result = translator.translate({
          score: { $exists: true, $type: 'number', $gte: 0 }
        });
        expect(result.sql).toContain("json_extract(data, '$.score') >= ?");
        expect(result.sql).toContain("json_type(data, '$.score') IS NOT NULL");
        expect(result.params).toEqual([0]);
      });
    });
  });
});
