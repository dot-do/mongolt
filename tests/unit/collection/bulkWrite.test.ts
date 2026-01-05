/**
 * bulkWrite and replaceOne Tests
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import type { Document } from '../../../src/types';

describe('Collection - bulkWrite', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  describe('insertOne operations', () => {
    test('inserts single document', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const result = await collection.bulkWrite([
        { insertOne: { document: { name: 'Alice', age: 25 } } },
      ]);

      expect(result.acknowledged).toBe(true);
      expect(result.insertedCount).toBe(1);
      expect(Object.keys(result.insertedIds).length).toBe(1);
      expect(result.insertedIds[0]).toBeDefined();

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.age).toBe(25);
    });

    test('inserts multiple documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const result = await collection.bulkWrite([
        { insertOne: { document: { name: 'Alice' } } },
        { insertOne: { document: { name: 'Bob' } } },
        { insertOne: { document: { name: 'Charlie' } } },
      ]);

      expect(result.insertedCount).toBe(3);
      expect(result.insertedIds[0]).toBeDefined();
      expect(result.insertedIds[1]).toBeDefined();
      expect(result.insertedIds[2]).toBeDefined();

      const count = await collection.countDocuments();
      expect(count).toBe(3);
    });
  });

  describe('updateOne operations', () => {
    test('updates single document', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'Alice', age: 25 },
        { name: 'Bob', age: 30 },
      ]);

      const result = await collection.bulkWrite([
        { updateOne: { filter: { name: 'Alice' }, update: { $set: { age: 26 } } } },
      ]);

      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.age).toBe(26);
    });

    test('updates with no match', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertOne({ name: 'Alice', age: 25 });

      const result = await collection.bulkWrite([
        { updateOne: { filter: { name: 'Bob' }, update: { $set: { age: 30 } } } },
      ]);

      expect(result.matchedCount).toBe(0);
      expect(result.modifiedCount).toBe(0);
    });
  });

  describe('updateMany operations', () => {
    test('updates multiple documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'A', value: 10 },
        { category: 'A', value: 20 },
        { category: 'B', value: 30 },
      ]);

      const result = await collection.bulkWrite([
        { updateMany: { filter: { category: 'A' }, update: { $inc: { value: 5 } } } },
      ]);

      expect(result.matchedCount).toBe(2);
      expect(result.modifiedCount).toBe(2);

      const docs = await collection.find({ category: 'A' }).toArray();
      expect(docs[0].value).toBe(15);
      expect(docs[1].value).toBe(25);
    });
  });

  describe('deleteOne operations', () => {
    test('deletes single document', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'Alice' },
        { name: 'Bob' },
      ]);

      const result = await collection.bulkWrite([
        { deleteOne: { filter: { name: 'Alice' } } },
      ]);

      expect(result.deletedCount).toBe(1);

      const count = await collection.countDocuments();
      expect(count).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc).toBeNull();
    });
  });

  describe('deleteMany operations', () => {
    test('deletes multiple documents', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { category: 'A', name: 'item1' },
        { category: 'A', name: 'item2' },
        { category: 'B', name: 'item3' },
      ]);

      const result = await collection.bulkWrite([
        { deleteMany: { filter: { category: 'A' } } },
      ]);

      expect(result.deletedCount).toBe(2);

      const count = await collection.countDocuments();
      expect(count).toBe(1);
    });
  });

  describe('replaceOne operations', () => {
    test('replaces single document', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertOne({ name: 'Alice', age: 25, city: 'NYC' });

      const result = await collection.bulkWrite([
        {
          replaceOne: {
            filter: { name: 'Alice' },
            replacement: { name: 'Alice', status: 'active' },
          },
        },
      ]);

      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.status).toBe('active');
      expect(doc?.age).toBeUndefined(); // Old field removed
      expect(doc?.city).toBeUndefined(); // Old field removed
    });

    test('replaces with upsert creates new document', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const result = await collection.bulkWrite([
        {
          replaceOne: {
            filter: { name: 'NewUser' },
            replacement: { name: 'NewUser', status: 'new' },
            upsert: true,
          },
        },
      ]);

      expect(result.matchedCount).toBe(0);
      expect(result.upsertedCount).toBe(1);
      expect(result.upsertedIds[0]).toBeDefined();

      const doc = await collection.findOne({ name: 'NewUser' });
      expect(doc?.status).toBe('new');
    });
  });

  describe('mixed operations', () => {
    test('executes multiple different operation types', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'existing1', value: 10 },
        { name: 'existing2', value: 20 },
        { name: 'toDelete', value: 30 },
      ]);

      const result = await collection.bulkWrite([
        { insertOne: { document: { name: 'new1', value: 100 } } },
        { updateOne: { filter: { name: 'existing1' }, update: { $set: { value: 15 } } } },
        { deleteOne: { filter: { name: 'toDelete' } } },
        { insertOne: { document: { name: 'new2', value: 200 } } },
      ]);

      expect(result.insertedCount).toBe(2);
      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);
      expect(result.deletedCount).toBe(1);

      const count = await collection.countDocuments();
      expect(count).toBe(4); // 3 - 1 + 2 = 4

      const updated = await collection.findOne({ name: 'existing1' });
      expect(updated?.value).toBe(15);
    });
  });

  describe('ordered execution', () => {
    test('stops on first error when ordered is true (default)', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertOne({ _id: 'dup', name: 'existing' });

      await expect(
        collection.bulkWrite([
          { insertOne: { document: { name: 'first' } } },
          { insertOne: { document: { _id: 'dup', name: 'duplicate' } } }, // Will fail
          { insertOne: { document: { name: 'third' } } }, // Should not execute
        ])
      ).rejects.toThrow();

      const count = await collection.countDocuments();
      expect(count).toBe(2); // Only original + first insert
    });

    test('continues on error when ordered is false', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertOne({ _id: 'dup', name: 'existing' });

      let error: any = null;
      try {
        await collection.bulkWrite(
          [
            { insertOne: { document: { name: 'first' } } },
            { insertOne: { document: { _id: 'dup', name: 'duplicate' } } }, // Will fail
            { insertOne: { document: { name: 'third' } } }, // Should still execute
          ],
          { ordered: false }
        );
      } catch (e) {
        error = e;
      }

      expect(error).toBeDefined();
      expect(error.writeErrors).toBeDefined();
      expect(error.writeErrors.length).toBe(1);
      expect(error.result.insertedCount).toBe(2); // first and third

      const count = await collection.countDocuments();
      expect(count).toBe(3); // original + first + third
    });
  });

  describe('empty operations', () => {
    test('handles empty operations array', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      const result = await collection.bulkWrite([]);

      expect(result.acknowledged).toBe(true);
      expect(result.insertedCount).toBe(0);
      expect(result.matchedCount).toBe(0);
      expect(result.modifiedCount).toBe(0);
      expect(result.deletedCount).toBe(0);
      expect(result.upsertedCount).toBe(0);
    });
  });
});

describe('Collection - replaceOne', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  test('replaces document completely', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertOne({ name: 'Alice', age: 25, city: 'NYC' });

    const result = await collection.replaceOne(
      { name: 'Alice' },
      { name: 'Alice', status: 'premium' } as Document
    );

    expect(result.acknowledged).toBe(true);
    expect(result.matchedCount).toBe(1);
    expect(result.modifiedCount).toBe(1);
    expect(result.upsertedCount).toBe(0);

    const doc = await collection.findOne({ name: 'Alice' });
    expect(doc?.status).toBe('premium');
    expect(doc?.age).toBeUndefined();
    expect(doc?.city).toBeUndefined();
  });

  test('returns 0 counts when no match', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertOne({ name: 'Alice' });

    const result = await collection.replaceOne(
      { name: 'Bob' },
      { name: 'Bob', status: 'new' } as Document
    );

    expect(result.matchedCount).toBe(0);
    expect(result.modifiedCount).toBe(0);
    expect(result.upsertedCount).toBe(0);
  });

  test('upserts when no match and upsert is true', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    const result = await collection.replaceOne(
      { name: 'NewUser' },
      { name: 'NewUser', status: 'created' } as Document,
      { upsert: true }
    );

    expect(result.matchedCount).toBe(0);
    expect(result.modifiedCount).toBe(0);
    expect(result.upsertedCount).toBe(1);
    expect(result.upsertedId).toBeDefined();

    const doc = await collection.findOne({ name: 'NewUser' });
    expect(doc?.status).toBe('created');
  });

  test('preserves _id when replacing', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    const inserted = await collection.insertOne({ name: 'Alice', age: 25 });
    const originalId = inserted.insertedId;

    await collection.replaceOne(
      { name: 'Alice' },
      { name: 'Alice', newField: 'value' } as Document
    );

    const doc = await collection.findOne({ name: 'Alice' });
    expect(doc?._id?.toString()).toBe(originalId.toString());
    expect(doc?.newField).toBe('value');
  });

  test('throws error when replacement contains update operators', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertOne({ name: 'Alice' });

    await expect(
      collection.replaceOne(
        { name: 'Alice' },
        { $set: { name: 'Bob' } } as any
      )
    ).rejects.toThrow('Replacement document must not contain update operators');
  });
});
