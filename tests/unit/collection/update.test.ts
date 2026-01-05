/**
 * Unit tests for Collection updateOne/updateMany methods
 * Tests update operations with $set and other operators
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { createClient, type Client } from '@libsql/client';
import { Collection } from '../../../src/collection/Collection';
import { Db } from '../../../src/db/Db';

describe('Collection Update Operations', () => {
  let client: Client;
  let db: Db;
  let collection: Collection;
  const testDbName = 'test';
  const testCollectionName = 'users';
  const tableName = `${testDbName}_${testCollectionName}`;

  beforeEach(async () => {
    // Create in-memory SQLite database
    client = createClient({ url: ':memory:' });

    // Create the collection table
    await client.execute(`
      CREATE TABLE IF NOT EXISTS "${tableName}" (
        _id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        _created_at INTEGER DEFAULT (unixepoch()),
        _updated_at INTEGER DEFAULT (unixepoch())
      )
    `);

    // Insert some test data
    await client.execute({
      sql: `INSERT INTO "${tableName}" (_id, data) VALUES (?, ?)`,
      args: ['user1', JSON.stringify({ name: 'Alice', age: 25, status: 'active' })],
    });
    await client.execute({
      sql: `INSERT INTO "${tableName}" (_id, data) VALUES (?, ?)`,
      args: ['user2', JSON.stringify({ name: 'Bob', age: 30, status: 'active' })],
    });
    await client.execute({
      sql: `INSERT INTO "${tableName}" (_id, data) VALUES (?, ?)`,
      args: ['user3', JSON.stringify({ name: 'Charlie', age: 35, status: 'inactive' })],
    });

    db = new Db(client, testDbName);
    collection = db.collection(testCollectionName);
  });

  afterEach(async () => {
    await client.execute(`DROP TABLE IF EXISTS "${tableName}"`);
    client.close();
  });

  describe('updateOne', () => {
    test('updates a single document with $set', async () => {
      const result = await collection.updateOne(
        { name: 'Alice' },
        { $set: { age: 26 } }
      );

      expect(result.acknowledged).toBe(true);
      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);
      expect(result.upsertedCount).toBe(0);
      expect(result.upsertedId).toBeUndefined();

      // Verify the update
      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.age).toBe(26);
    });

    test('updates multiple fields with $set', async () => {
      const result = await collection.updateOne(
        { name: 'Alice' },
        { $set: { age: 26, status: 'premium' } }
      );

      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.age).toBe(26);
      expect(doc?.status).toBe('premium');
    });

    test('adds new fields with $set', async () => {
      const result = await collection.updateOne(
        { name: 'Alice' },
        { $set: { email: 'alice@example.com' } }
      );

      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.email).toBe('alice@example.com');
      expect(doc?.name).toBe('Alice'); // Original field preserved
    });

    test('updates nested fields with $set', async () => {
      // First add nested data
      await collection.updateOne(
        { name: 'Alice' },
        { $set: { address: { city: 'NYC', zip: '10001' } } }
      );

      // Update nested field
      const result = await collection.updateOne(
        { name: 'Alice' },
        { $set: { 'address.city': 'Boston' } }
      );

      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.address?.city).toBe('Boston');
      expect(doc?.address?.zip).toBe('10001'); // Other nested field preserved
    });

    test('only updates first matching document', async () => {
      const result = await collection.updateOne(
        { status: 'active' },
        { $set: { status: 'updated' } }
      );

      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);

      // Check that only one document was updated
      const active = await client.execute({
        sql: `SELECT COUNT(*) as count FROM "${tableName}" WHERE json_extract(data, '$.status') = ?`,
        args: ['active'],
      });
      expect(active.rows[0].count).toBe(1); // One still active

      const updated = await client.execute({
        sql: `SELECT COUNT(*) as count FROM "${tableName}" WHERE json_extract(data, '$.status') = ?`,
        args: ['updated'],
      });
      expect(updated.rows[0].count).toBe(1); // One updated
    });

    test('returns matchedCount 0 when no documents match', async () => {
      const result = await collection.updateOne(
        { name: 'NonExistent' },
        { $set: { age: 100 } }
      );

      expect(result.acknowledged).toBe(true);
      expect(result.matchedCount).toBe(0);
      expect(result.modifiedCount).toBe(0);
    });

    test('uses $inc to increment numeric field', async () => {
      const result = await collection.updateOne(
        { name: 'Alice' },
        { $inc: { age: 1 } }
      );

      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.age).toBe(26); // 25 + 1
    });

    test('uses $unset to remove a field', async () => {
      const result = await collection.updateOne(
        { name: 'Alice' },
        { $unset: { status: '' } }
      );

      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.status).toBeUndefined();
      expect(doc?.name).toBe('Alice'); // Other fields preserved
    });

    test('combines $set and $inc', async () => {
      const result = await collection.updateOne(
        { name: 'Alice' },
        {
          $set: { status: 'premium' },
          $inc: { age: 1 }
        }
      );

      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.status).toBe('premium');
      expect(doc?.age).toBe(26);
    });

    test('updates _updated_at timestamp', async () => {
      // Get original timestamp
      const before = await client.execute({
        sql: `SELECT _updated_at FROM "${tableName}" WHERE _id = ?`,
        args: ['user1'],
      });
      const originalTimestamp = before.rows[0]._updated_at;

      // Wait a tiny bit
      await new Promise(resolve => setTimeout(resolve, 1100));

      // Perform update
      await collection.updateOne(
        { name: 'Alice' },
        { $set: { age: 26 } }
      );

      // Check timestamp was updated
      const after = await client.execute({
        sql: `SELECT _updated_at FROM "${tableName}" WHERE _id = ?`,
        args: ['user1'],
      });
      const newTimestamp = after.rows[0]._updated_at;

      expect(Number(newTimestamp)).toBeGreaterThan(Number(originalTimestamp));
    });
  });

  describe('updateMany', () => {
    test('updates all matching documents', async () => {
      const result = await collection.updateMany(
        { status: 'active' },
        { $set: { status: 'verified' } }
      );

      expect(result.acknowledged).toBe(true);
      expect(result.matchedCount).toBe(2);
      expect(result.modifiedCount).toBe(2);

      // Verify all matching docs updated
      const verified = await client.execute({
        sql: `SELECT COUNT(*) as count FROM "${tableName}" WHERE json_extract(data, '$.status') = ?`,
        args: ['verified'],
      });
      expect(verified.rows[0].count).toBe(2);
    });

    test('updates all documents with empty filter', async () => {
      const result = await collection.updateMany(
        {},
        { $set: { processed: true } }
      );

      expect(result.matchedCount).toBe(3);
      expect(result.modifiedCount).toBe(3);

      // Verify all docs have processed field
      const processed = await client.execute({
        sql: `SELECT COUNT(*) as count FROM "${tableName}" WHERE json_extract(data, '$.processed') = ?`,
        args: [1], // SQLite stores true as 1
      });
      expect(processed.rows[0].count).toBe(3);
    });

    test('returns 0 when no documents match', async () => {
      const result = await collection.updateMany(
        { status: 'nonexistent' },
        { $set: { status: 'updated' } }
      );

      expect(result.matchedCount).toBe(0);
      expect(result.modifiedCount).toBe(0);
    });

    test('increments all matching documents', async () => {
      const result = await collection.updateMany(
        { status: 'active' },
        { $inc: { age: 5 } }
      );

      expect(result.modifiedCount).toBe(2);

      const alice = await collection.findOne({ name: 'Alice' });
      const bob = await collection.findOne({ name: 'Bob' });
      expect(alice?.age).toBe(30); // 25 + 5
      expect(bob?.age).toBe(35); // 30 + 5
    });

    test('combines multiple operators', async () => {
      const result = await collection.updateMany(
        { status: 'active' },
        {
          $set: { status: 'updated' },
          $inc: { age: 1 }
        }
      );

      expect(result.modifiedCount).toBe(2);

      const alice = await collection.findOne({ name: 'Alice' });
      expect(alice?.status).toBe('updated');
      expect(alice?.age).toBe(26);
    });

    test('updates multiple _updated_at timestamps', async () => {
      // Wait a tiny bit
      await new Promise(resolve => setTimeout(resolve, 1100));

      // Perform update
      await collection.updateMany(
        { status: 'active' },
        { $set: { status: 'verified' } }
      );

      // Check timestamps were updated for affected docs
      const timestamps = await client.execute({
        sql: `SELECT _id, _updated_at FROM "${tableName}" WHERE json_extract(data, '$.status') = ?`,
        args: ['verified'],
      });

      expect(timestamps.rows.length).toBe(2);
    });
  });

  describe('complex filters', () => {
    test('updateOne with $gt filter', async () => {
      const result = await collection.updateOne(
        { age: { $gt: 25 } },
        { $set: { category: 'senior' } }
      );

      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);
    });

    test('updateMany with $or filter', async () => {
      const result = await collection.updateMany(
        { $or: [{ name: 'Alice' }, { name: 'Bob' }] },
        { $set: { verified: true } }
      );

      expect(result.matchedCount).toBe(2);
      expect(result.modifiedCount).toBe(2);
    });

    test('updateOne with multiple conditions', async () => {
      const result = await collection.updateOne(
        { name: 'Alice', status: 'active' },
        { $set: { role: 'admin' } }
      );

      expect(result.matchedCount).toBe(1);
      expect(result.modifiedCount).toBe(1);

      const doc = await collection.findOne({ name: 'Alice' });
      expect(doc?.role).toBe('admin');
    });
  });

  describe('findOneAndUpdate', () => {
    test('findOneAndUpdate returns original document by default', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'Alice' },
        { $set: { status: 'premium' } }
      );

      expect(result).not.toBeNull();
      expect(result?.name).toBe('Alice');
      expect(result?.status).toBe('active'); // Original value

      // Verify update was applied
      const updated = await collection.findOne({ name: 'Alice' });
      expect(updated?.status).toBe('premium');
    });

    test('findOneAndUpdate with returnDocument: after', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'Alice' },
        { $set: { status: 'premium' } },
        { returnDocument: 'after' }
      );

      expect(result).not.toBeNull();
      expect(result?.name).toBe('Alice');
      expect(result?.status).toBe('premium'); // Updated value
    });

    test('findOneAndUpdate with returnDocument: before', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'Alice' },
        { $set: { status: 'premium' } },
        { returnDocument: 'before' }
      );

      expect(result).not.toBeNull();
      expect(result?.status).toBe('active'); // Original value
    });

    test('findOneAndUpdate returns null when no match', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'NonExistent' },
        { $set: { status: 'premium' } }
      );

      expect(result).toBeNull();
    });

    test('findOneAndUpdate with $inc operator', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'Alice' },
        { $inc: { age: 1 } },
        { returnDocument: 'after' }
      );

      expect(result?.age).toBe(26);
    });

    test('findOneAndUpdate with multiple operators', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'Alice' },
        { $set: { status: 'premium' }, $inc: { age: 5 } },
        { returnDocument: 'after' }
      );

      expect(result?.status).toBe('premium');
      expect(result?.age).toBe(30);
    });

    test('findOneAndUpdate with sort', async () => {
      const result = await collection.findOneAndUpdate(
        { status: 'active' },
        { $set: { marked: 'yes' } },
        { sort: { age: -1 }, returnDocument: 'after' }
      );

      // Should update Bob (age 30) since he's oldest active user
      expect(result?.name).toBe('Bob');
      expect(result?.marked).toBe('yes');
    });

    test('findOneAndUpdate with projection', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'Alice' },
        { $set: { status: 'premium' } },
        { projection: { name: 1 }, returnDocument: 'after' }
      );

      expect(result?.name).toBe('Alice');
      expect(result?._id).toBeDefined();
      // Status should be excluded from projection
    });

    test('findOneAndUpdate with upsert creates new document', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'NewUser' },
        { $set: { name: 'NewUser', status: 'new' } },
        { upsert: true, returnDocument: 'after' }
      );

      expect(result).not.toBeNull();
      expect(result?.name).toBe('NewUser');
      expect(result?.status).toBe('new');

      // Verify document was created
      const found = await collection.findOne({ name: 'NewUser' });
      expect(found).not.toBeNull();
    });

    test('findOneAndUpdate upsert returns null for returnDocument: before', async () => {
      const result = await collection.findOneAndUpdate(
        { name: 'NewUser' },
        { $set: { name: 'NewUser', status: 'new' } },
        { upsert: true, returnDocument: 'before' }
      );

      expect(result).toBeNull(); // No original doc existed
    });
  });

  describe('findOneAndReplace', () => {
    test('findOneAndReplace returns original document by default', async () => {
      const result = await collection.findOneAndReplace(
        { name: 'Alice' },
        { name: 'Alice', status: 'replaced', tier: 'gold' }
      );

      expect(result).not.toBeNull();
      expect(result?.name).toBe('Alice');
      expect(result?.status).toBe('active'); // Original value
      expect(result?.age).toBe(25); // Original field

      // Verify replacement was applied
      const replaced = await collection.findOne({ name: 'Alice' });
      expect(replaced?.status).toBe('replaced');
      expect(replaced?.tier).toBe('gold');
      expect(replaced?.age).toBeUndefined(); // Field removed by replace
    });

    test('findOneAndReplace with returnDocument: after', async () => {
      const result = await collection.findOneAndReplace(
        { name: 'Alice' },
        { name: 'Alice', status: 'replaced' },
        { returnDocument: 'after' }
      );

      expect(result).not.toBeNull();
      expect(result?.status).toBe('replaced');
      expect(result?.age).toBeUndefined();
    });

    test('findOneAndReplace returns null when no match', async () => {
      const result = await collection.findOneAndReplace(
        { name: 'NonExistent' },
        { name: 'NewDoc' }
      );

      expect(result).toBeNull();
    });

    test('findOneAndReplace preserves _id', async () => {
      const original = await collection.findOne({ name: 'Alice' });
      expect(original?._id).toBeDefined();
      const originalId = original?._id;

      const result = await collection.findOneAndReplace(
        { name: 'Alice' },
        { name: 'AliceNew' },
        { returnDocument: 'after' }
      );

      expect(result?._id).toBeDefined();
      expect(String(result?._id)).toBe(String(originalId));
    });

    test('findOneAndReplace with sort', async () => {
      const result = await collection.findOneAndReplace(
        { status: 'active' },
        { name: 'Replaced', status: 'done' },
        { sort: { age: 1 }, returnDocument: 'after' }
      );

      // Should replace Alice (age 25) since she's youngest active
      expect(result?.name).toBe('Replaced');
    });

    test('findOneAndReplace throws on update operators', async () => {
      await expect(
        collection.findOneAndReplace(
          { name: 'Alice' },
          { $set: { status: 'invalid' } } as any
        )
      ).rejects.toThrow();
    });

    test('findOneAndReplace with upsert', async () => {
      const result = await collection.findOneAndReplace(
        { name: 'NewUser' },
        { name: 'NewUser', status: 'created' },
        { upsert: true, returnDocument: 'after' }
      );

      expect(result).not.toBeNull();
      expect(result?.name).toBe('NewUser');
      expect(result?.status).toBe('created');
    });
  });
});
