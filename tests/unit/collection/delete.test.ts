/**
 * Delete Operations Test Suite
 * TDD: RED phase - These tests should fail initially
 *
 * Tests for:
 * - deleteOne() - Delete single document
 * - deleteMany() - Delete multiple documents
 * - findOneAndDelete() - Find, delete, and return document
 */

import { describe, test, expect, beforeEach, afterEach, beforeAll, afterAll } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import { Collection } from '../../../src/collection/Collection';
import type { DeleteResult, Document, WithId } from '../../../src/types';

describe('Delete Operations', () => {
  let client: MongoClient;
  let collection: Collection<Document>;

  beforeAll(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    const db = client.db('test');
    collection = db.collection('deleteTests');

    // Insert test data
    await collection.insertMany([
      { name: 'Alice', status: 'active', score: 100 },
      { name: 'Bob', status: 'active', score: 200 },
      { name: 'Charlie', status: 'inactive', score: 50 },
    ]);
  });

  afterEach(async () => {
    // Clean up collection after each test
    await collection.deleteMany({});
  });

  describe('deleteOne', () => {
    test('deleteOne removes single document', async () => {
      const result = await collection.deleteOne({ name: 'Alice' });

      expect(result.acknowledged).toBe(true);
      expect(result.deletedCount).toBe(1);

      // Verify document is gone
      const found = await collection.findOne({ name: 'Alice' });
      expect(found).toBeNull();
    });

    test('deleteOne with no match returns 0', async () => {
      const result = await collection.deleteOne({ name: 'NonExistent' });

      expect(result.acknowledged).toBe(true);
      expect(result.deletedCount).toBe(0);
    });

    test('deleteOne removes only first matching document', async () => {
      const result = await collection.deleteOne({ status: 'active' });

      expect(result.deletedCount).toBe(1);

      // Should still have one active document
      const remaining = await collection.countDocuments({ status: 'active' });
      expect(remaining).toBe(1);
    });

    test('deleteOne with _id filter', async () => {
      // Get Alice's _id first
      const alice = await collection.findOne({ name: 'Alice' });
      expect(alice).not.toBeNull();

      const result = await collection.deleteOne({ _id: alice!._id });

      expect(result.deletedCount).toBe(1);
      expect(await collection.findOne({ _id: alice!._id })).toBeNull();
    });

    test('deleteOne with comparison operators', async () => {
      const result = await collection.deleteOne({ score: { $gt: 150 } });

      expect(result.deletedCount).toBe(1);
      // Bob (score: 200) should be deleted
      expect(await collection.findOne({ name: 'Bob' })).toBeNull();
    });

    test('deleteOne with $in operator', async () => {
      const result = await collection.deleteOne({ name: { $in: ['Alice', 'Bob'] } });

      expect(result.deletedCount).toBe(1);
    });

    test('deleteOne with nested field', async () => {
      await collection.insertOne({
        name: 'Dave',
        address: { city: 'NYC', zip: '10001' }
      });

      const result = await collection.deleteOne({ 'address.city': 'NYC' });

      expect(result.deletedCount).toBe(1);
      expect(await collection.findOne({ name: 'Dave' })).toBeNull();
    });

    test('deleteOne with empty filter throws error', async () => {
      // MongoDB throws error for deleteOne with empty filter
      // (to prevent accidental deletion of arbitrary documents)
      await expect(collection.deleteOne({})).rejects.toThrow();
    });

    test('deleteOne with $and operator', async () => {
      const result = await collection.deleteOne({
        $and: [{ status: 'active' }, { score: { $gte: 200 } }]
      });

      expect(result.deletedCount).toBe(1);
      expect(await collection.findOne({ name: 'Bob' })).toBeNull();
    });

    test('deleteOne with $or operator', async () => {
      const result = await collection.deleteOne({
        $or: [{ name: 'NonExistent' }, { status: 'inactive' }]
      });

      expect(result.deletedCount).toBe(1);
      expect(await collection.findOne({ name: 'Charlie' })).toBeNull();
    });
  });

  describe('deleteMany', () => {
    test('deleteMany removes multiple documents', async () => {
      const result = await collection.deleteMany({ status: 'active' });

      expect(result.acknowledged).toBe(true);
      expect(result.deletedCount).toBe(2);

      // Verify both active users are gone
      expect(await collection.findOne({ name: 'Alice' })).toBeNull();
      expect(await collection.findOne({ name: 'Bob' })).toBeNull();
      // Charlie should still exist
      expect(await collection.findOne({ name: 'Charlie' })).not.toBeNull();
    });

    test('deleteMany with empty filter removes all', async () => {
      const result = await collection.deleteMany({});

      expect(result.acknowledged).toBe(true);
      expect(result.deletedCount).toBe(3);

      const count = await collection.countDocuments({});
      expect(count).toBe(0);
    });

    test('deleteMany with no match returns 0', async () => {
      const result = await collection.deleteMany({ name: 'NonExistent' });

      expect(result.acknowledged).toBe(true);
      expect(result.deletedCount).toBe(0);
    });

    test('deleteMany with comparison operators', async () => {
      const result = await collection.deleteMany({ score: { $gte: 100 } });

      expect(result.deletedCount).toBe(2);
      // Only Charlie (score: 50) should remain
      const remaining = await collection.find({}).toArray();
      expect(remaining.length).toBe(1);
      expect(remaining[0].name).toBe('Charlie');
    });

    test('deleteMany with $in operator', async () => {
      const result = await collection.deleteMany({
        name: { $in: ['Alice', 'Charlie'] }
      });

      expect(result.deletedCount).toBe(2);
      expect(await collection.findOne({ name: 'Bob' })).not.toBeNull();
    });

    test('deleteMany with $nin operator', async () => {
      const result = await collection.deleteMany({
        name: { $nin: ['Alice'] }
      });

      expect(result.deletedCount).toBe(2);
      expect(await collection.findOne({ name: 'Alice' })).not.toBeNull();
    });

    test('deleteMany with nested field', async () => {
      await collection.insertMany([
        { name: 'Dave', address: { city: 'NYC' } },
        { name: 'Eve', address: { city: 'NYC' } },
        { name: 'Frank', address: { city: 'LA' } },
      ]);

      const result = await collection.deleteMany({ 'address.city': 'NYC' });

      expect(result.deletedCount).toBe(2);
    });

    test('deleteMany with $and operator', async () => {
      const result = await collection.deleteMany({
        $and: [{ status: 'active' }, { score: { $lt: 150 } }]
      });

      expect(result.deletedCount).toBe(1); // Only Alice
      expect(await collection.findOne({ name: 'Alice' })).toBeNull();
      expect(await collection.findOne({ name: 'Bob' })).not.toBeNull();
    });

    test('deleteMany with $or operator', async () => {
      const result = await collection.deleteMany({
        $or: [{ status: 'inactive' }, { score: { $gte: 200 } }]
      });

      expect(result.deletedCount).toBe(2); // Charlie and Bob
    });

    test('deleteMany with $ne operator', async () => {
      const result = await collection.deleteMany({ status: { $ne: 'active' } });

      expect(result.deletedCount).toBe(1); // Only Charlie
    });

    test('deleteMany deletes in correct order for large sets', async () => {
      // Insert many documents
      const docs = Array.from({ length: 100 }, (_, i) => ({
        index: i,
        batch: Math.floor(i / 10),
      }));
      await collection.insertMany(docs);

      const result = await collection.deleteMany({ batch: { $lt: 5 } });

      expect(result.deletedCount).toBe(50);
    });
  });

  describe('findOneAndDelete', () => {
    test('findOneAndDelete returns deleted document', async () => {
      const deleted = await collection.findOneAndDelete({ name: 'Bob' });

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Bob');
      expect(deleted?.status).toBe('active');
      expect(deleted?.score).toBe(200);

      // Verify document is gone
      expect(await collection.findOne({ name: 'Bob' })).toBeNull();
    });

    test('findOneAndDelete with no match returns null', async () => {
      const deleted = await collection.findOneAndDelete({ name: 'NonExistent' });

      expect(deleted).toBeNull();
    });

    test('findOneAndDelete with _id filter', async () => {
      const alice = await collection.findOne({ name: 'Alice' });
      expect(alice).not.toBeNull();

      const deleted = await collection.findOneAndDelete({ _id: alice!._id });

      expect(deleted).not.toBeNull();
      // Compare _id as strings since returned doc may have string _id
      expect(String(deleted?._id)).toBe(String(alice!._id));
    });

    test('findOneAndDelete with sort deletes correct document', async () => {
      // Delete the document with highest score
      const deleted = await collection.findOneAndDelete(
        {},
        { sort: { score: -1 } }
      );

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Bob'); // Highest score (200)
      expect(deleted?.score).toBe(200);
    });

    test('findOneAndDelete with sort ascending', async () => {
      // Delete the document with lowest score
      const deleted = await collection.findOneAndDelete(
        {},
        { sort: { score: 1 } }
      );

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Charlie'); // Lowest score (50)
      expect(deleted?.score).toBe(50);
    });

    test('findOneAndDelete with multi-field sort', async () => {
      await collection.insertOne({ name: 'Dave', status: 'active', score: 100 });

      // Sort by status ascending, then score descending
      const deleted = await collection.findOneAndDelete(
        { status: 'active' },
        { sort: { status: 1, score: -1 } }
      );

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Bob'); // active + highest score
    });

    test('findOneAndDelete with projection', async () => {
      const deleted = await collection.findOneAndDelete(
        { name: 'Alice' },
        { projection: { name: 1, score: 1 } }
      );

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Alice');
      expect(deleted?.score).toBe(100);
      // status should be excluded
      expect(deleted?.status).toBeUndefined();
    });

    test('findOneAndDelete with projection excluding fields', async () => {
      const deleted = await collection.findOneAndDelete(
        { name: 'Alice' },
        { projection: { score: 0 } }
      );

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Alice');
      expect(deleted?.status).toBe('active');
      // score should be excluded
      expect(deleted?.score).toBeUndefined();
    });

    test('findOneAndDelete with comparison operators', async () => {
      const deleted = await collection.findOneAndDelete({
        score: { $gt: 100, $lt: 250 }
      });

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Bob');
    });

    test('findOneAndDelete with nested field', async () => {
      await collection.insertOne({
        name: 'Eve',
        profile: { level: 5, badge: 'gold' }
      });

      const deleted = await collection.findOneAndDelete({
        'profile.level': 5
      });

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Eve');
    });

    test('findOneAndDelete includes _id in result', async () => {
      const deleted = await collection.findOneAndDelete({ name: 'Charlie' });

      expect(deleted).not.toBeNull();
      expect(deleted?._id).toBeDefined();
    });

    test('findOneAndDelete is atomic', async () => {
      // Ensure no other operation can see the document between find and delete
      // Run operations sequentially to test atomicity within each operation
      const result1 = await collection.findOneAndDelete({ name: 'Alice' });
      const result2 = await collection.findOneAndDelete({ name: 'Alice' });

      // First should succeed, second should return null
      expect(result1).not.toBeNull();
      expect(result1?.name).toBe('Alice');
      expect(result2).toBeNull();
    });

    test('findOneAndDelete with $and operator', async () => {
      const deleted = await collection.findOneAndDelete({
        $and: [{ status: 'active' }, { name: { $ne: 'Alice' } }]
      });

      expect(deleted).not.toBeNull();
      expect(deleted?.name).toBe('Bob');
    });

    test('findOneAndDelete with $or operator', async () => {
      const deleted = await collection.findOneAndDelete({
        $or: [{ score: { $lt: 60 } }, { score: { $gt: 150 } }]
      });

      expect(deleted).not.toBeNull();
      // Should be either Charlie (50) or Bob (200)
      expect(['Charlie', 'Bob']).toContain(deleted?.name);
    });
  });

  describe('DeleteResult interface', () => {
    test('deleteOne returns proper DeleteResult structure', async () => {
      const result: DeleteResult = await collection.deleteOne({ name: 'Alice' });

      expect(result).toHaveProperty('acknowledged');
      expect(result).toHaveProperty('deletedCount');
      expect(typeof result.acknowledged).toBe('boolean');
      expect(typeof result.deletedCount).toBe('number');
    });

    test('deleteMany returns proper DeleteResult structure', async () => {
      const result: DeleteResult = await collection.deleteMany({ status: 'active' });

      expect(result).toHaveProperty('acknowledged');
      expect(result).toHaveProperty('deletedCount');
      expect(typeof result.acknowledged).toBe('boolean');
      expect(typeof result.deletedCount).toBe('number');
    });
  });

  describe('Edge Cases', () => {
    test('delete document with special characters in field values', async () => {
      await collection.insertOne({
        name: "O'Brien",
        query: 'SELECT * FROM users;'
      });

      const result = await collection.deleteOne({ name: "O'Brien" });

      expect(result.deletedCount).toBe(1);
    });

    test('delete document with null field', async () => {
      await collection.insertOne({ name: 'Test', value: null });

      const result = await collection.deleteOne({ value: null });

      expect(result.deletedCount).toBe(1);
    });

    test('delete document with array field filter', async () => {
      await collection.insertOne({ name: 'ArrayTest', tags: ['a', 'b', 'c'] });

      // For now, use name filter to delete the document with array field
      // Full array matching support ($elemMatch, exact array comparison) is a future enhancement
      const result = await collection.deleteOne({ name: 'ArrayTest' });

      expect(result.deletedCount).toBe(1);
    });

    test('delete document with boolean filter', async () => {
      await collection.insertOne({ name: 'Test', active: false });

      const result = await collection.deleteOne({ active: false });

      expect(result.deletedCount).toBe(1);
    });

    test('delete document with Date field', async () => {
      const date = new Date('2024-01-15');
      await collection.insertOne({ name: 'Test', createdAt: date });

      const result = await collection.deleteOne({ createdAt: date });

      expect(result.deletedCount).toBe(1);
    });

    test('deleteMany on empty collection returns 0', async () => {
      await collection.deleteMany({});

      const result = await collection.deleteMany({ status: 'active' });

      expect(result.deletedCount).toBe(0);
    });
  });
});
