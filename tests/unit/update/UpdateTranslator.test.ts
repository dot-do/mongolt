/**
 * Unit tests for UpdateTranslator
 * Tests translation of MongoDB update operators to SQLite JSON operations
 */

import { describe, test, expect, beforeEach } from 'bun:test';
import { UpdateTranslator } from '../../../src/update/UpdateTranslator';

describe('UpdateTranslator', () => {
  let translator: UpdateTranslator;

  beforeEach(() => {
    translator = new UpdateTranslator();
  });

  describe('$set operator', () => {
    test('translates simple $set', () => {
      const result = translator.translate({ $set: { name: 'Jane' } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.name'");
      expect(result.params).toContain('Jane');
    });

    test('translates $set with multiple fields', () => {
      const result = translator.translate({
        $set: { name: 'Jane', age: 30 }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.name'");
      expect(result.sql).toContain("'$.age'");
      expect(result.params).toContain('Jane');
      expect(result.params).toContain(30);
    });

    test('translates $set with nested path', () => {
      const result = translator.translate({
        $set: { 'address.city': 'NYC' }
      });

      expect(result.sql).toContain("'$.address.city'");
      expect(result.params).toContain('NYC');
    });

    test('translates $set with deeply nested path', () => {
      const result = translator.translate({
        $set: { 'user.profile.settings.theme': 'dark' }
      });

      expect(result.sql).toContain("'$.user.profile.settings.theme'");
      expect(result.params).toContain('dark');
    });

    test('translates $set with null value', () => {
      const result = translator.translate({ $set: { deleted: null } });

      expect(result.sql).toContain("'$.deleted'");
      expect(result.params).toContain(null);
    });

    test('translates $set with boolean value', () => {
      const result = translator.translate({ $set: { active: true } });

      expect(result.sql).toContain("'$.active'");
      expect(result.params).toContain(true);
    });

    test('translates $set with object value', () => {
      const result = translator.translate({
        $set: { address: { city: 'NYC', zip: '10001' } }
      });

      expect(result.sql).toContain("'$.address'");
      // Object should be serialized to JSON
      expect(result.params).toEqual([JSON.stringify({ city: 'NYC', zip: '10001' })]);
    });

    test('translates $set with array value', () => {
      const result = translator.translate({
        $set: { tags: ['a', 'b', 'c'] }
      });

      expect(result.sql).toContain("'$.tags'");
      expect(result.params).toEqual([JSON.stringify(['a', 'b', 'c'])]);
    });
  });

  describe('$unset operator', () => {
    test('translates simple $unset', () => {
      const result = translator.translate({ $unset: { temporary: '' } });

      expect(result.sql).toContain('json_remove');
      expect(result.sql).toContain("'$.temporary'");
      expect(result.params).toEqual([]);
    });

    test('translates $unset with multiple fields', () => {
      const result = translator.translate({
        $unset: { temp1: '', temp2: 1 }
      });

      expect(result.sql).toContain('json_remove');
      expect(result.sql).toContain("'$.temp1'");
      expect(result.sql).toContain("'$.temp2'");
    });

    test('translates $unset with nested path', () => {
      const result = translator.translate({
        $unset: { 'address.zip': '' }
      });

      expect(result.sql).toContain("'$.address.zip'");
    });
  });

  describe('$inc operator', () => {
    test('translates simple $inc', () => {
      const result = translator.translate({ $inc: { count: 1 } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain('json_extract');
      expect(result.sql).toContain("'$.count'");
      expect(result.sql).toContain('COALESCE');
      expect(result.sql).toContain('+ ?');
      expect(result.params).toContain(1);
    });

    test('translates $inc with negative value', () => {
      const result = translator.translate({ $inc: { count: -5 } });

      expect(result.sql).toContain('+ ?');
      expect(result.params).toContain(-5);
    });

    test('translates $inc with multiple fields', () => {
      const result = translator.translate({
        $inc: { count: 1, 'stats.views': 5 }
      });

      expect(result.sql).toContain("'$.count'");
      expect(result.sql).toContain("'$.stats.views'");
      expect(result.params).toContain(1);
      expect(result.params).toContain(5);
    });

    test('translates $inc with floating point', () => {
      const result = translator.translate({ $inc: { rating: 0.5 } });

      expect(result.params).toContain(0.5);
    });
  });

  describe('$mul operator', () => {
    test('translates simple $mul', () => {
      const result = translator.translate({ $mul: { price: 1.1 } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain('json_extract');
      expect(result.sql).toContain("'$.price'");
      expect(result.sql).toContain('COALESCE');
      expect(result.sql).toContain('* ?');
      expect(result.params).toContain(1.1);
    });

    test('translates $mul with multiple fields', () => {
      const result = translator.translate({
        $mul: { price: 1.1, quantity: 2 }
      });

      expect(result.sql).toContain("'$.price'");
      expect(result.sql).toContain("'$.quantity'");
      expect(result.params).toContain(1.1);
      expect(result.params).toContain(2);
    });

    test('translates $mul with zero', () => {
      const result = translator.translate({ $mul: { score: 0 } });

      expect(result.params).toContain(0);
    });
  });

  describe('$min operator', () => {
    test('translates simple $min', () => {
      const result = translator.translate({ $min: { lowScore: 50 } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.lowScore'");
      expect(result.sql).toContain('MIN');
      expect(result.sql).toContain('COALESCE');
      expect(result.params).toContain(50);
    });

    test('translates $min with multiple fields', () => {
      const result = translator.translate({
        $min: { low: 10, 'stats.min': 5 }
      });

      expect(result.sql).toContain("'$.low'");
      expect(result.sql).toContain("'$.stats.min'");
    });
  });

  describe('$max operator', () => {
    test('translates simple $max', () => {
      const result = translator.translate({ $max: { highScore: 100 } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.highScore'");
      expect(result.sql).toContain('MAX');
      expect(result.sql).toContain('COALESCE');
      expect(result.params).toContain(100);
    });

    test('translates $max with multiple fields', () => {
      const result = translator.translate({
        $max: { high: 100, 'stats.max': 200 }
      });

      expect(result.sql).toContain("'$.high'");
      expect(result.sql).toContain("'$.stats.max'");
    });
  });

  describe('$rename operator', () => {
    test('translates simple $rename', () => {
      const result = translator.translate({ $rename: { oldName: 'newName' } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain('json_remove');
      expect(result.sql).toContain('json_extract');
      expect(result.sql).toContain("'$.oldName'");
      expect(result.sql).toContain("'$.newName'");
    });

    test('translates $rename with nested paths', () => {
      const result = translator.translate({
        $rename: { 'old.path': 'new.path' }
      });

      expect(result.sql).toContain("'$.old.path'");
      expect(result.sql).toContain("'$.new.path'");
    });

    test('translates $rename with multiple fields', () => {
      const result = translator.translate({
        $rename: { a: 'x', b: 'y' }
      });

      expect(result.sql).toContain("'$.a'");
      expect(result.sql).toContain("'$.x'");
      expect(result.sql).toContain("'$.b'");
      expect(result.sql).toContain("'$.y'");
    });
  });

  describe('$currentDate operator', () => {
    test('translates $currentDate with true', () => {
      const result = translator.translate({ $currentDate: { lastModified: true } });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.lastModified'");
      expect(result.sql).toContain("datetime('now')");
    });

    test('translates $currentDate with date type', () => {
      const result = translator.translate({
        $currentDate: { updatedAt: { $type: 'date' } }
      });

      expect(result.sql).toContain("'$.updatedAt'");
      expect(result.sql).toContain("datetime('now')");
    });

    test('translates $currentDate with timestamp type', () => {
      const result = translator.translate({
        $currentDate: { updatedAt: { $type: 'timestamp' } }
      });

      expect(result.sql).toContain("'$.updatedAt'");
      // For timestamp, use unixepoch
      expect(result.sql).toContain("unixepoch('now')");
    });

    test('translates $currentDate with multiple fields', () => {
      const result = translator.translate({
        $currentDate: {
          created: true,
          modified: { $type: 'date' }
        }
      });

      expect(result.sql).toContain("'$.created'");
      expect(result.sql).toContain("'$.modified'");
    });
  });

  describe('combined operators', () => {
    test('translates $set and $inc together', () => {
      const result = translator.translate({
        $set: { name: 'Jane' },
        $inc: { count: 1 }
      });

      expect(result.sql).toContain("'$.name'");
      expect(result.sql).toContain("'$.count'");
      expect(result.params).toContain('Jane');
      expect(result.params).toContain(1);
    });

    test('translates $set, $unset, and $inc together', () => {
      const result = translator.translate({
        $set: { status: 'active' },
        $unset: { temp: '' },
        $inc: { version: 1 }
      });

      expect(result.sql).toContain("'$.status'");
      expect(result.sql).toContain("'$.temp'");
      expect(result.sql).toContain("'$.version'");
    });

    test('translates all operators together', () => {
      const result = translator.translate({
        $set: { name: 'Jane' },
        $unset: { old: '' },
        $inc: { count: 1 },
        $mul: { price: 1.1 },
        $min: { low: 10 },
        $max: { high: 100 },
        $rename: { oldField: 'newField' },
        $currentDate: { updated: true }
      });

      // Should contain all the paths
      expect(result.sql).toContain("'$.name'");
      expect(result.sql).toContain("'$.old'");
      expect(result.sql).toContain("'$.count'");
      expect(result.sql).toContain("'$.price'");
      expect(result.sql).toContain("'$.low'");
      expect(result.sql).toContain("'$.high'");
      expect(result.sql).toContain("'$.oldField'");
      expect(result.sql).toContain("'$.newField'");
      expect(result.sql).toContain("'$.updated'");
    });
  });

  describe('edge cases', () => {
    test('returns empty SQL for empty update', () => {
      const result = translator.translate({});

      expect(result.sql).toBe('data');
      expect(result.params).toEqual([]);
    });

    test('handles field names with special characters', () => {
      const result = translator.translate({
        $set: { 'field-with-dash': 'value' }
      });

      expect(result.sql).toContain("'$.field-with-dash'");
    });

    test('handles numeric field names', () => {
      const result = translator.translate({
        $set: { '0': 'first', '1': 'second' }
      });

      expect(result.sql).toContain("'$.0'");
      expect(result.sql).toContain("'$.1'");
    });

    test('throws error for unknown operator', () => {
      expect(() => {
        translator.translate({ $unknown: { field: 'value' } } as any);
      }).toThrow();
    });

    test('handles Date values in $set', () => {
      const date = new Date('2024-01-15T12:00:00Z');
      const result = translator.translate({
        $set: { createdAt: date }
      });

      expect(result.params[0]).toBe(date.toISOString());
    });
  });

  describe('path conversion', () => {
    test('converts dot notation to JSON path', () => {
      const result = translator.translate({
        $set: { 'a.b.c.d': 'value' }
      });

      expect(result.sql).toContain("'$.a.b.c.d'");
    });

    test('converts array index notation', () => {
      const result = translator.translate({
        $set: { 'items.0.name': 'first' }
      });

      expect(result.sql).toContain("'$.items[0].name'");
    });

    test('converts multiple array indices', () => {
      const result = translator.translate({
        $set: { 'matrix.0.1.value': 42 }
      });

      expect(result.sql).toContain("'$.matrix[0][1].value'");
    });
  });

  describe('$push operator', () => {
    test('translates simple $push', () => {
      const result = translator.translate({
        $push: { tags: 'newTag' }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.tags'");
      expect(result.sql).toContain('json_array');
      expect(result.params).toContain('newTag');
    });

    test('translates $push with $each', () => {
      const result = translator.translate({
        $push: { tags: { $each: ['tag1', 'tag2', 'tag3'] } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.tags'");
      expect(result.params).toContain('tag1');
      expect(result.params).toContain('tag2');
      expect(result.params).toContain('tag3');
    });

    test('translates $push with $each and $position 0', () => {
      const result = translator.translate({
        $push: { items: { $each: ['first'], $position: 0 } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.items'");
      expect(result.params).toContain('first');
    });

    test('translates $push with object value', () => {
      const result = translator.translate({
        $push: { items: { name: 'item1', price: 10 } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.items'");
      expect(result.params.length).toBeGreaterThan(0);
    });

    test('translates $push with nested path', () => {
      const result = translator.translate({
        $push: { 'user.comments': 'new comment' }
      });

      expect(result.sql).toContain("'$.user.comments'");
      expect(result.params).toContain('new comment');
    });
  });

  describe('$pop operator', () => {
    test('translates $pop with 1 (remove last)', () => {
      const result = translator.translate({
        $pop: { items: 1 }
      });

      expect(result.sql).toContain('json_remove');
      expect(result.sql).toContain("'$.items[#-1]'");
    });

    test('translates $pop with -1 (remove first)', () => {
      const result = translator.translate({
        $pop: { items: -1 }
      });

      expect(result.sql).toContain('json_remove');
      expect(result.sql).toContain("'$.items[0]'");
    });

    test('translates $pop with nested path', () => {
      const result = translator.translate({
        $pop: { 'user.history': 1 }
      });

      expect(result.sql).toContain('json_remove');
      expect(result.sql).toContain("'$.user.history[#-1]'");
    });
  });

  describe('$pull operator', () => {
    test('translates $pull with simple value', () => {
      const result = translator.translate({
        $pull: { tags: 'old' }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.tags'");
      expect(result.sql).toContain('json_each');
      expect(result.sql).toContain('WHERE');
      expect(result.params).toContain('old');
    });

    test('translates $pull with $in', () => {
      const result = translator.translate({
        $pull: { tags: { $in: ['a', 'b', 'c'] } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain('NOT IN');
      expect(result.params).toContain('a');
      expect(result.params).toContain('b');
      expect(result.params).toContain('c');
    });

    test('translates $pull with object condition', () => {
      const result = translator.translate({
        $pull: { items: { status: 'inactive' } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.items'");
      expect(result.sql).toContain('json_each');
    });
  });

  describe('$addToSet operator', () => {
    test('translates $addToSet with simple value', () => {
      const result = translator.translate({
        $addToSet: { tags: 'unique' }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.tags'");
      expect(result.sql).toContain('CASE');
      expect(result.sql).toContain('WHEN EXISTS');
      expect(result.params).toContain('unique');
    });

    test('translates $addToSet with $each', () => {
      const result = translator.translate({
        $addToSet: { tags: { $each: ['a', 'b'] } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.tags'");
      expect(result.sql).toContain('CASE');
      expect(result.params).toContain('a');
      expect(result.params).toContain('b');
    });

    test('translates $addToSet with object value', () => {
      const result = translator.translate({
        $addToSet: { items: { id: 1, name: 'item' } }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.items'");
      expect(result.sql).toContain('json(value) = json(?)');
    });
  });

  describe('$pullAll operator', () => {
    test('translates $pullAll', () => {
      const result = translator.translate({
        $pullAll: { tags: ['a', 'b', 'c'] }
      });

      expect(result.sql).toContain('json_set');
      expect(result.sql).toContain("'$.tags'");
      expect(result.sql).toContain('NOT IN');
      expect(result.params).toContain('a');
      expect(result.params).toContain('b');
      expect(result.params).toContain('c');
    });

    test('translates $pullAll with empty array does nothing', () => {
      const result = translator.translate({
        $pullAll: { tags: [] }
      });

      // Empty array should not modify anything
      expect(result.sql).toBe('data');
    });
  });

  describe('array operators combined', () => {
    test('translates $push and $pull together', () => {
      const result = translator.translate({
        $push: { items: 'new' },
        $pull: { removed: 'old' }
      });

      expect(result.sql).toContain("'$.items'");
      expect(result.sql).toContain("'$.removed'");
      expect(result.params).toContain('new');
      expect(result.params).toContain('old');
    });

    test('translates field and array operators together', () => {
      const result = translator.translate({
        $set: { status: 'active' },
        $push: { logs: 'updated' },
        $inc: { updateCount: 1 }
      });

      expect(result.sql).toContain("'$.status'");
      expect(result.sql).toContain("'$.logs'");
      expect(result.sql).toContain("'$.updateCount'");
    });
  });
});
