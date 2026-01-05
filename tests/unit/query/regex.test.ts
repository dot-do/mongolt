/**
 * Regex Query Operator Tests ($regex, $options)
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import { QueryTranslator } from '../../../src/query/QueryTranslator';

describe('Regex Query Operator', () => {
  describe('QueryTranslator - SQL translation', () => {
    const translator = new QueryTranslator();

    describe('Basic regex patterns', () => {
      test('$regex with start anchor (^)', () => {
        const result = translator.translate({ name: { $regex: '^A' } });
        expect(result.sql).toBe("json_extract(data, '$.name') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['A%']);
      });

      test('$regex with end anchor ($)', () => {
        const result = translator.translate({ email: { $regex: '@gmail.com$' } });
        expect(result.sql).toBe("json_extract(data, '$.email') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['%@gmail.com']);
      });

      test('$regex with both anchors (exact match)', () => {
        const result = translator.translate({ status: { $regex: '^active$' } });
        expect(result.sql).toBe("json_extract(data, '$.status') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['active']);
      });

      test('$regex without anchors (contains)', () => {
        const result = translator.translate({ name: { $regex: 'alice' } });
        expect(result.sql).toBe("json_extract(data, '$.name') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['%alice%']);
      });
    });

    describe('Case insensitive matching', () => {
      test('$regex with $options: "i"', () => {
        const result = translator.translate({ name: { $regex: 'alice', $options: 'i' } });
        expect(result.sql).toBe("LOWER(json_extract(data, '$.name')) LIKE LOWER(?) ESCAPE '\\'");
        expect(result.params).toEqual(['%alice%']);
      });

      test('$regex with start anchor and case insensitive', () => {
        const result = translator.translate({ name: { $regex: '^A', $options: 'i' } });
        expect(result.sql).toBe("LOWER(json_extract(data, '$.name')) LIKE LOWER(?) ESCAPE '\\'");
        expect(result.params).toEqual(['A%']);
      });

      test('$regex with RegExp object containing i flag', () => {
        const result = translator.translate({ name: { $regex: /alice/i } });
        expect(result.sql).toBe("LOWER(json_extract(data, '$.name')) LIKE LOWER(?) ESCAPE '\\'");
        expect(result.params).toEqual(['%alice%']);
      });
    });

    describe('Complex patterns', () => {
      test('$regex with .* pattern', () => {
        const result = translator.translate({ name: { $regex: '.*test.*' } });
        expect(result.sql).toBe("json_extract(data, '$.name') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['%test%']);
      });

      test('$regex with start anchor and .*', () => {
        const result = translator.translate({ name: { $regex: '^prefix.*' } });
        expect(result.sql).toBe("json_extract(data, '$.name') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['prefix%']);
      });
    });

    describe('Special characters', () => {
      test('$regex with literal percent sign', () => {
        const result = translator.translate({ code: { $regex: '50%' } });
        expect(result.sql).toBe("json_extract(data, '$.code') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['%50\\%%']);
      });

      test('$regex with literal underscore', () => {
        const result = translator.translate({ name: { $regex: 'test_user' } });
        expect(result.sql).toBe("json_extract(data, '$.name') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['%test\\_user%']);
      });
    });

    describe('Nested fields', () => {
      test('$regex on nested field', () => {
        const result = translator.translate({ 'address.city': { $regex: '^New' } });
        expect(result.sql).toBe("json_extract(data, '$.address.city') LIKE ? ESCAPE '\\'");
        expect(result.params).toEqual(['New%']);
      });
    });

    describe('Combined with other operators', () => {
      test('$regex combined with $exists', () => {
        const result = translator.translate({
          name: { $regex: '^A', $exists: true }
        });
        expect(result.sql).toContain("LIKE ? ESCAPE '\\'");
        expect(result.sql).toContain("json_type(data, '$.name') IS NOT NULL");
      });
    });
  });

  describe('Collection - Integration tests', () => {
    let client: MongoClient;

    beforeEach(async () => {
      client = new MongoClient('mongolt:memory:');
      await client.connect();
    });

    afterEach(async () => {
      await client.close();
    });

    describe('Basic regex matching', () => {
      test('finds documents matching start anchor pattern', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice', email: 'alice@test.com' },
          { name: 'Bob', email: 'bob@test.com' },
          { name: 'Anna', email: 'anna@test.com' },
          { name: 'Charlie', email: 'charlie@test.com' },
        ]);

        const docs = await collection.find({ name: { $regex: '^A' } }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'Anna')).toBe(true);
      });

      test('finds documents matching end anchor pattern', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice', email: 'alice@gmail.com' },
          { name: 'Bob', email: 'bob@yahoo.com' },
          { name: 'Charlie', email: 'charlie@gmail.com' },
        ]);

        const docs = await collection.find({ email: { $regex: '@gmail.com$' } }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'Charlie')).toBe(true);
      });

      test('finds documents matching contains pattern', async () => {
        const db = client.db('testdb');
        const collection = db.collection('products');

        await collection.insertMany([
          { name: 'Blue Widget', price: 10 },
          { name: 'Red Widget', price: 15 },
          { name: 'Blue Gadget', price: 20 },
          { name: 'Green Thing', price: 25 },
        ]);

        const docs = await collection.find({ name: { $regex: 'Widget' } }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Blue Widget')).toBe(true);
        expect(docs.some(d => d.name === 'Red Widget')).toBe(true);
      });
    });

    describe('Case insensitive matching', () => {
      test('finds documents with case insensitive pattern', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice', email: 'alice@test.com' },
          { name: 'ALICE', email: 'ALICE@test.com' },
          { name: 'alice', email: 'alice2@test.com' },
          { name: 'Bob', email: 'bob@test.com' },
        ]);

        const docs = await collection.find({ name: { $regex: 'alice', $options: 'i' } }).toArray();

        expect(docs.length).toBe(3);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'ALICE')).toBe(true);
        expect(docs.some(d => d.name === 'alice')).toBe(true);
      });

      test('case insensitive with start anchor', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice' },
          { name: 'ANNA' },
          { name: 'albert' },
          { name: 'Bob' },
        ]);

        const docs = await collection.find({ name: { $regex: '^a', $options: 'i' } }).toArray();

        expect(docs.length).toBe(3);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'ANNA')).toBe(true);
        expect(docs.some(d => d.name === 'albert')).toBe(true);
      });
    });

    describe('Regex with RegExp objects', () => {
      test('finds documents using RegExp object', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice' },
          { name: 'Bob' },
          { name: 'Anna' },
        ]);

        const docs = await collection.find({ name: { $regex: /^A/ } }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'Anna')).toBe(true);
      });

      test('finds documents using RegExp with i flag', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice' },
          { name: 'ALICE' },
          { name: 'Bob' },
        ]);

        const docs = await collection.find({ name: { $regex: /alice/i } }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'ALICE')).toBe(true);
      });
    });

    describe('Complex queries with regex', () => {
      test('regex combined with other conditions', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice', age: 25, active: true },
          { name: 'Anna', age: 30, active: false },
          { name: 'Albert', age: 35, active: true },
          { name: 'Bob', age: 40, active: true },
        ]);

        const docs = await collection.find({
          name: { $regex: '^A' },
          active: true
        }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'Albert')).toBe(true);
      });

      test('regex in $or query', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice', email: 'alice@test.com' },
          { name: 'Bob', email: 'bob@gmail.com' },
          { name: 'Charlie', email: 'charlie@test.com' },
        ]);

        const docs = await collection.find({
          $or: [
            { name: { $regex: '^A' } },
            { email: { $regex: '@gmail.com$' } }
          ]
        }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'Bob')).toBe(true);
      });
    });

    describe('Edge cases', () => {
      test('regex with no matches returns empty array', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice' },
          { name: 'Bob' },
        ]);

        const docs = await collection.find({ name: { $regex: '^Z' } }).toArray();

        expect(docs.length).toBe(0);
      });

      test('regex on nested field', async () => {
        const db = client.db('testdb');
        const collection = db.collection('users');

        await collection.insertMany([
          { name: 'Alice', address: { city: 'New York' } },
          { name: 'Bob', address: { city: 'Los Angeles' } },
          { name: 'Charlie', address: { city: 'New Orleans' } },
        ]);

        const docs = await collection.find({ 'address.city': { $regex: '^New' } }).toArray();

        expect(docs.length).toBe(2);
        expect(docs.some(d => d.name === 'Alice')).toBe(true);
        expect(docs.some(d => d.name === 'Charlie')).toBe(true);
      });
    });
  });
});
