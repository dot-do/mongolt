/**
 * Tests for Collection insert operations (insertOne, insertMany)
 *
 * TDD RED Phase: These tests should FAIL until implementations are complete
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import { ObjectId } from '../../../src/bson/ObjectId';
import type { InsertOneResult, InsertManyResult } from '../../../src/types';

describe('Collection Insert Operations', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  // ==========================================================================
  // insertOne Tests
  // ==========================================================================
  describe('insertOne', () => {
    test('should insert a document and return InsertOneResult', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({ name: 'John', age: 30 });

      expect(result).toBeDefined();
      expect(result.acknowledged).toBe(true);
      expect(result.insertedId).toBeDefined();
    });

    test('should auto-generate ObjectId for _id if not provided', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({ name: 'Jane', age: 25 });

      expect(result.insertedId).toBeDefined();
      expect(ObjectId.isValid(result.insertedId)).toBe(true);
    });

    test('should use provided _id when supplied', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const customId = new ObjectId();

      const result = await collection.insertOne({ _id: customId, name: 'Bob', age: 35 });

      expect(result.insertedId).toBeDefined();
      expect(result.insertedId.toString()).toBe(customId.toString());
    });

    test('should accept string _id', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({ _id: 'custom-string-id', name: 'Alice', age: 28 });

      expect(result.insertedId).toBe('custom-string-id');
    });

    test('should insert document with nested objects', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({
        name: 'Test User',
        address: {
          street: '123 Main St',
          city: 'Testville',
          zip: '12345',
        },
      });

      expect(result.acknowledged).toBe(true);
      expect(result.insertedId).toBeDefined();
    });

    test('should insert document with arrays', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({
        name: 'Test User',
        tags: ['developer', 'nodejs', 'typescript'],
        scores: [85, 90, 78],
      });

      expect(result.acknowledged).toBe(true);
      expect(result.insertedId).toBeDefined();
    });

    test('should insert document with Date values', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const now = new Date();

      const result = await collection.insertOne({
        name: 'Test User',
        createdAt: now,
      });

      expect(result.acknowledged).toBe(true);
      expect(result.insertedId).toBeDefined();
    });

    test('should insert document with null values', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({
        name: 'Test User',
        middleName: null,
      });

      expect(result.acknowledged).toBe(true);
      expect(result.insertedId).toBeDefined();
    });

    test('should throw on duplicate _id', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const id = new ObjectId();

      await collection.insertOne({ _id: id, name: 'First' });

      expect(
        collection.insertOne({ _id: id, name: 'Second' })
      ).rejects.toThrow();
    });

    test('should handle empty document', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertOne({});

      expect(result.acknowledged).toBe(true);
      expect(result.insertedId).toBeDefined();
    });
  });

  // ==========================================================================
  // insertMany Tests
  // ==========================================================================
  describe('insertMany', () => {
    test('should insert multiple documents and return InsertManyResult', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertMany([
        { name: 'John', age: 30 },
        { name: 'Jane', age: 25 },
        { name: 'Bob', age: 35 },
      ]);

      expect(result).toBeDefined();
      expect(result.acknowledged).toBe(true);
      expect(result.insertedCount).toBe(3);
      expect(Object.keys(result.insertedIds).length).toBe(3);
    });

    test('should auto-generate ObjectIds for documents without _id', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertMany([
        { name: 'John' },
        { name: 'Jane' },
      ]);

      expect(result.insertedCount).toBe(2);
      expect(ObjectId.isValid(result.insertedIds[0])).toBe(true);
      expect(ObjectId.isValid(result.insertedIds[1])).toBe(true);
      expect(result.insertedIds[0].toString()).not.toBe(result.insertedIds[1].toString());
    });

    test('should preserve provided _ids', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const id1 = new ObjectId();
      const id2 = new ObjectId();

      const result = await collection.insertMany([
        { _id: id1, name: 'John' },
        { _id: id2, name: 'Jane' },
      ]);

      expect(result.insertedCount).toBe(2);
      expect(result.insertedIds[0].toString()).toBe(id1.toString());
      expect(result.insertedIds[1].toString()).toBe(id2.toString());
    });

    test('should handle mixed _id types', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const objectId = new ObjectId();

      const result = await collection.insertMany([
        { _id: objectId, name: 'ObjectId' },
        { _id: 'string-id', name: 'String' },
        { name: 'Auto-generated' },
      ]);

      expect(result.insertedCount).toBe(3);
      expect(result.insertedIds[0].toString()).toBe(objectId.toString());
      expect(result.insertedIds[1]).toBe('string-id');
      expect(ObjectId.isValid(result.insertedIds[2])).toBe(true);
    });

    test('should handle empty array', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const result = await collection.insertMany([]);

      expect(result.acknowledged).toBe(true);
      expect(result.insertedCount).toBe(0);
      expect(Object.keys(result.insertedIds).length).toBe(0);
    });

    test('should insert documents with complex nested data', async () => {
      const db = client.db('test');
      const collection = db.collection('orders');

      const result = await collection.insertMany([
        {
          customer: 'John',
          items: [
            { product: 'Widget', qty: 2, price: 10.00 },
            { product: 'Gadget', qty: 1, price: 25.00 },
          ],
          shipping: {
            address: { street: '123 Main', city: 'NYC' },
            method: 'express',
          },
        },
        {
          customer: 'Jane',
          items: [{ product: 'Widget', qty: 5, price: 10.00 }],
          shipping: {
            address: { street: '456 Oak', city: 'LA' },
            method: 'standard',
          },
        },
      ]);

      expect(result.acknowledged).toBe(true);
      expect(result.insertedCount).toBe(2);
    });

    test('should throw on duplicate _id in batch', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const duplicateId = new ObjectId();

      expect(
        collection.insertMany([
          { _id: duplicateId, name: 'First' },
          { _id: duplicateId, name: 'Duplicate' },
        ])
      ).rejects.toThrow();
    });

    test('should throw on duplicate _id with existing document', async () => {
      const db = client.db('test');
      const collection = db.collection('users');
      const existingId = new ObjectId();

      await collection.insertOne({ _id: existingId, name: 'Existing' });

      expect(
        collection.insertMany([
          { name: 'New1' },
          { _id: existingId, name: 'Duplicate' },
        ])
      ).rejects.toThrow();
    });
  });

  // ==========================================================================
  // Data Integrity Tests
  // ==========================================================================
  describe('Data Integrity', () => {
    test('inserted documents should be retrievable via findOne', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const doc = { name: 'Test User', age: 30, email: 'test@example.com' };
      const insertResult = await collection.insertOne(doc);

      const found = await collection.findOne({ _id: insertResult.insertedId });

      expect(found).toBeDefined();
      expect(found?.name).toBe('Test User');
      expect(found?.age).toBe(30);
      expect(found?.email).toBe('test@example.com');
    });

    test('multiple inserted documents should all be retrievable', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const docs = [
        { name: 'User1', role: 'admin' },
        { name: 'User2', role: 'user' },
        { name: 'User3', role: 'user' },
      ];

      await collection.insertMany(docs);

      const cursor = collection.find({});
      const results = await cursor.toArray();

      expect(results.length).toBe(3);
    });

    test('nested objects should be preserved after insert', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const doc = {
        name: 'Test',
        profile: {
          bio: 'Hello world',
          social: {
            twitter: '@test',
            github: 'test',
          },
        },
      };

      const result = await collection.insertOne(doc);
      const found = await collection.findOne({ _id: result.insertedId });

      expect(found?.profile.bio).toBe('Hello world');
      expect(found?.profile.social.twitter).toBe('@test');
      expect(found?.profile.social.github).toBe('test');
    });

    test('arrays should be preserved after insert', async () => {
      const db = client.db('test');
      const collection = db.collection('users');

      const doc = {
        name: 'Test',
        tags: ['a', 'b', 'c'],
        numbers: [1, 2, 3],
      };

      const result = await collection.insertOne(doc);
      const found = await collection.findOne({ _id: result.insertedId });

      expect(found?.tags).toEqual(['a', 'b', 'c']);
      expect(found?.numbers).toEqual([1, 2, 3]);
    });
  });
});
