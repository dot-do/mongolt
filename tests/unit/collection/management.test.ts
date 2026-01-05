/**
 * Tests for Collection management methods (drop, rename)
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';

describe('Collection - drop', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  test('drops existing collection and returns true', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    // Create collection by inserting data
    await collection.insertOne({ name: 'test' });

    // Verify collection exists
    const countBefore = await collection.countDocuments();
    expect(countBefore).toBe(1);

    // Drop the collection
    const result = await collection.drop();

    expect(result).toBe(true);

    // Verify collection is gone (re-creating will have 0 docs)
    const newCollection = db.collection('items');
    const countAfter = await newCollection.countDocuments();
    expect(countAfter).toBe(0);
  });

  test('returns false for non-existent collection', async () => {
    const db = client.db('testdb');
    const collection = db.collection('nonexistent');

    // Don't create any documents, so table doesn't exist
    const result = await collection.drop();

    expect(result).toBe(false);
  });

  test('drop removes all documents', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertMany([
      { name: 'a' },
      { name: 'b' },
      { name: 'c' },
    ]);

    await collection.drop();

    // Getting a new reference to the collection
    const newCollection = db.collection('items');
    const count = await newCollection.countDocuments();
    expect(count).toBe(0);
  });

  test('can recreate collection after drop', async () => {
    const db = client.db('testdb');
    const collection = db.collection('items');

    await collection.insertOne({ name: 'original' });
    await collection.drop();

    // Recreate with new data
    const newCollection = db.collection('items');
    await newCollection.insertOne({ name: 'new' });

    const docs = await newCollection.find().toArray();
    expect(docs.length).toBe(1);
    expect(docs[0].name).toBe('new');
  });
});

describe('Collection - rename', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  test('renames collection and returns new collection', async () => {
    const db = client.db('testdb');
    const collection = db.collection('oldname');

    await collection.insertMany([
      { name: 'a' },
      { name: 'b' },
    ]);

    const newCollection = await collection.rename('newname');

    expect(newCollection.collectionName).toBe('newname');

    // Old collection should be empty
    const oldColl = db.collection('oldname');
    const oldCount = await oldColl.countDocuments();
    expect(oldCount).toBe(0);

    // New collection should have the data
    const newCount = await newCollection.countDocuments();
    expect(newCount).toBe(2);
  });

  test('preserves documents when renaming', async () => {
    const db = client.db('testdb');
    const collection = db.collection('original');

    await collection.insertMany([
      { name: 'doc1', value: 100 },
      { name: 'doc2', value: 200 },
    ]);

    const newCollection = await collection.rename('renamed');

    const docs = await newCollection.find().toArray();
    expect(docs.length).toBe(2);
    expect(docs.some(d => d.name === 'doc1' && d.value === 100)).toBe(true);
    expect(docs.some(d => d.name === 'doc2' && d.value === 200)).toBe(true);
  });

  test('rename with dropTarget replaces existing collection', async () => {
    const db = client.db('testdb');

    // Create source collection
    const source = db.collection('source');
    await source.insertOne({ type: 'source' });

    // Create target collection
    const target = db.collection('target');
    await target.insertOne({ type: 'target' });

    // Rename with dropTarget
    const newCollection = await source.rename('target', { dropTarget: true });

    const docs = await newCollection.find().toArray();
    expect(docs.length).toBe(1);
    expect(docs[0].type).toBe('source');
  });

  test('rename throws error if target exists and dropTarget is false', async () => {
    const db = client.db('testdb');

    // Create source collection
    const source = db.collection('source');
    await source.insertOne({ type: 'source' });

    // Create target collection
    const target = db.collection('target');
    await target.insertOne({ type: 'target' });

    // Should throw
    await expect(source.rename('target')).rejects.toThrow();
  });
});
