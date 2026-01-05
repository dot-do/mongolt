/**
 * $expr Query Operator Tests
 *
 * The $expr operator allows using aggregation expressions within a query filter.
 * It enables comparing two fields, using arithmetic expressions, and more.
 */

import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import { PipelineExecutor } from '../../../src/aggregation/PipelineExecutor';
import type { Document, AggregationStage } from '../../../src/types';

describe('$expr Query Operator', () => {
  let client: MongoClient;

  beforeEach(async () => {
    client = new MongoClient('mongolt:memory:');
    await client.connect();
  });

  afterEach(async () => {
    await client.close();
  });

  describe('Basic field comparisons', () => {
    test('$expr with $gt to compare two fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('inventory');

      await collection.insertMany([
        { item: 'a', qty: 100, minQty: 50 },
        { item: 'b', qty: 30, minQty: 50 },
        { item: 'c', qty: 75, minQty: 50 },
        { item: 'd', qty: 50, minQty: 50 },
      ]);

      // Find items where qty > minQty
      const docs = await collection.find({
        $expr: { $gt: ['$qty', '$minQty'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.item === 'a')).toBe(true); // 100 > 50
      expect(docs.some(d => d.item === 'c')).toBe(true); // 75 > 50
    });

    test('$expr with $lt to compare two fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('inventory');

      await collection.insertMany([
        { item: 'a', price: 10, budget: 15 },
        { item: 'b', price: 20, budget: 15 },
        { item: 'c', price: 15, budget: 15 },
        { item: 'd', price: 8, budget: 15 },
      ]);

      // Find items where price < budget
      const docs = await collection.find({
        $expr: { $lt: ['$price', '$budget'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.item === 'a')).toBe(true); // 10 < 15
      expect(docs.some(d => d.item === 'd')).toBe(true); // 8 < 15
    });

    test('$expr with $eq to compare two fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('products');

      await collection.insertMany([
        { name: 'a', status: 'active', expectedStatus: 'active' },
        { name: 'b', status: 'pending', expectedStatus: 'active' },
        { name: 'c', status: 'active', expectedStatus: 'inactive' },
        { name: 'd', status: 'complete', expectedStatus: 'complete' },
      ]);

      // Find items where status equals expectedStatus
      const docs = await collection.find({
        $expr: { $eq: ['$status', '$expectedStatus'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'd')).toBe(true);
    });

    test('$expr with $ne to compare two fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', actual: 10, expected: 10 },
        { name: 'b', actual: 15, expected: 10 },
        { name: 'c', actual: 10, expected: 15 },
      ]);

      // Find items where actual != expected
      const docs = await collection.find({
        $expr: { $ne: ['$actual', '$expected'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'b')).toBe(true);
      expect(docs.some(d => d.name === 'c')).toBe(true);
    });

    test('$expr with $gte to compare two fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('orders');

      await collection.insertMany([
        { order: 1, quantity: 10, minOrder: 10 },
        { order: 2, quantity: 5, minOrder: 10 },
        { order: 3, quantity: 15, minOrder: 10 },
      ]);

      // Find orders where quantity >= minOrder
      const docs = await collection.find({
        $expr: { $gte: ['$quantity', '$minOrder'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.order === 1)).toBe(true); // 10 >= 10
      expect(docs.some(d => d.order === 3)).toBe(true); // 15 >= 10
    });

    test('$expr with $lte to compare two fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('scores');

      await collection.insertMany([
        { student: 'a', score: 85, passing: 70 },
        { student: 'b', score: 60, passing: 70 },
        { student: 'c', score: 70, passing: 70 },
      ]);

      // Find students where score <= passing
      const docs = await collection.find({
        $expr: { $lte: ['$score', '$passing'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.student === 'b')).toBe(true); // 60 <= 70
      expect(docs.some(d => d.student === 'c')).toBe(true); // 70 <= 70
    });
  });

  describe('Field vs literal value', () => {
    test('$expr comparing field to literal number', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', value: 5 },
        { name: 'b', value: 10 },
        { name: 'c', value: 15 },
      ]);

      // Find items where value > 8
      const docs = await collection.find({
        $expr: { $gt: ['$value', 8] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'b')).toBe(true);
      expect(docs.some(d => d.name === 'c')).toBe(true);
    });

    test('$expr comparing literal to field', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', threshold: 5 },
        { name: 'b', threshold: 10 },
        { name: 'c', threshold: 15 },
      ]);

      // Find items where 12 > threshold
      const docs = await collection.find({
        $expr: { $gt: [12, '$threshold'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 12 > 5
      expect(docs.some(d => d.name === 'b')).toBe(true); // 12 > 10
    });

    test('$expr comparing field to literal string', async () => {
      const db = client.db('testdb');
      const collection = db.collection('users');

      await collection.insertMany([
        { name: 'alice', role: 'admin' },
        { name: 'bob', role: 'user' },
        { name: 'charlie', role: 'admin' },
      ]);

      // Find users where role equals 'admin'
      const docs = await collection.find({
        $expr: { $eq: ['$role', 'admin'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'alice')).toBe(true);
      expect(docs.some(d => d.name === 'charlie')).toBe(true);
    });
  });

  describe('Arithmetic expressions', () => {
    test('$expr with $multiply', async () => {
      const db = client.db('testdb');
      const collection = db.collection('products');

      await collection.insertMany([
        { item: 'a', price: 10, cost: 5 },
        { item: 'b', price: 20, cost: 15 },
        { item: 'c', price: 30, cost: 10 },
      ]);

      // Find items where price < cost * 2
      const docs = await collection.find({
        $expr: { $lt: ['$price', { $multiply: ['$cost', 2] }] }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.item).toBe('b'); // 20 < 15 * 2 = 30
    });

    test('$expr with $add', async () => {
      const db = client.db('testdb');
      const collection = db.collection('orders');

      await collection.insertMany([
        { order: 1, subtotal: 80, shipping: 10, budget: 100 },
        { order: 2, subtotal: 90, shipping: 15, budget: 100 },
        { order: 3, subtotal: 70, shipping: 20, budget: 100 },
      ]);

      // Find orders where subtotal + shipping <= budget
      const docs = await collection.find({
        $expr: { $lte: [{ $add: ['$subtotal', '$shipping'] }, '$budget'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.order === 1)).toBe(true); // 80 + 10 = 90 <= 100
      expect(docs.some(d => d.order === 3)).toBe(true); // 70 + 20 = 90 <= 100
    });

    test('$expr with $subtract', async () => {
      const db = client.db('testdb');
      const collection = db.collection('accounts');

      await collection.insertMany([
        { account: 'a', balance: 1000, pending: 200 },
        { account: 'b', balance: 500, pending: 600 },
        { account: 'c', balance: 800, pending: 300 },
      ]);

      // Find accounts where balance - pending > 400
      const docs = await collection.find({
        $expr: { $gt: [{ $subtract: ['$balance', '$pending'] }, 400] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.account === 'a')).toBe(true); // 1000 - 200 = 800 > 400
      expect(docs.some(d => d.account === 'c')).toBe(true); // 800 - 300 = 500 > 400
    });

    test('$expr with $divide', async () => {
      const db = client.db('testdb');
      const collection = db.collection('stats');

      await collection.insertMany([
        { name: 'a', total: 100, count: 4 },
        { name: 'b', total: 50, count: 5 },
        { name: 'c', total: 90, count: 3 },
      ]);

      // Find items where total / count > 20
      const docs = await collection.find({
        $expr: { $gt: [{ $divide: ['$total', '$count'] }, 20] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 100 / 4 = 25 > 20
      expect(docs.some(d => d.name === 'c')).toBe(true); // 90 / 3 = 30 > 20
    });

    test('$expr with nested arithmetic', async () => {
      const db = client.db('testdb');
      const collection = db.collection('products');

      await collection.insertMany([
        { item: 'a', cost: 10, markup: 2, tax: 5, maxPrice: 30 },
        { item: 'b', cost: 20, markup: 1.5, tax: 3, maxPrice: 35 },
        { item: 'c', cost: 15, markup: 2, tax: 5, maxPrice: 30 },
      ]);

      // Find items where (cost * markup) + tax < maxPrice
      const docs = await collection.find({
        $expr: {
          $lt: [
            { $add: [{ $multiply: ['$cost', '$markup'] }, '$tax'] },
            '$maxPrice'
          ]
        }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.item === 'a')).toBe(true); // (10 * 2) + 5 = 25 < 30
      expect(docs.some(d => d.item === 'b')).toBe(true); // (20 * 1.5) + 3 = 33 < 35
    });
  });

  describe('Nested field comparisons', () => {
    test('$expr comparing nested fields', async () => {
      const db = client.db('testdb');
      const collection = db.collection('records');

      await collection.insertMany([
        { id: 1, current: { value: 100 }, previous: { value: 80 } },
        { id: 2, current: { value: 50 }, previous: { value: 80 } },
        { id: 3, current: { value: 90 }, previous: { value: 90 } },
      ]);

      // Find records where current.value > previous.value
      const docs = await collection.find({
        $expr: { $gt: ['$current.value', '$previous.value'] }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.id).toBe(1);
    });
  });

  describe('Combined with regular query operators', () => {
    test('$expr combined with field equality', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', status: 'active', qty: 100, minQty: 50 },
        { name: 'b', status: 'inactive', qty: 100, minQty: 50 },
        { name: 'c', status: 'active', qty: 30, minQty: 50 },
        { name: 'd', status: 'active', qty: 75, minQty: 50 },
      ]);

      // Find active items where qty > minQty
      const docs = await collection.find({
        status: 'active',
        $expr: { $gt: ['$qty', '$minQty'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true);
      expect(docs.some(d => d.name === 'd')).toBe(true);
    });

    test('$expr combined with $gt operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('products');

      await collection.insertMany([
        { name: 'a', price: 100, cost: 50, minPrice: 80 },
        { name: 'b', price: 75, cost: 50, minPrice: 80 },
        { name: 'c', price: 120, cost: 100, minPrice: 80 },
        { name: 'd', price: 90, cost: 40, minPrice: 80 },
      ]);

      // Find items where price > minPrice AND price > cost * 1.5
      const docs = await collection.find({
        price: { $gt: 80 },
        $expr: { $gt: ['$price', { $multiply: ['$cost', 1.5] }] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 100 > 80, 100 > 75
      expect(docs.some(d => d.name === 'd')).toBe(true); // 90 > 80, 90 > 60
    });

    test('$expr combined with $and logical operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 10, y: 5, status: 'active' },
        { name: 'b', x: 3, y: 5, status: 'active' },
        { name: 'c', x: 10, y: 5, status: 'inactive' },
      ]);

      // Find items where status is active AND x > y
      const docs = await collection.find({
        $and: [
          { status: 'active' },
          { $expr: { $gt: ['$x', '$y'] } }
        ]
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });

    test('$expr combined with $or logical operator', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 10, y: 5, type: 'premium' },
        { name: 'b', x: 3, y: 5, type: 'basic' },
        { name: 'c', x: 8, y: 10, type: 'premium' },
        { name: 'd', x: 2, y: 1, type: 'basic' },
      ]);

      // Find items where type is premium OR x > y
      const docs = await collection.find({
        $or: [
          { type: 'premium' },
          { $expr: { $gt: ['$x', '$y'] } }
        ]
      }).toArray();

      expect(docs.length).toBe(3);
      expect(docs.some(d => d.name === 'a')).toBe(true); // premium AND x > y
      expect(docs.some(d => d.name === 'c')).toBe(true); // premium
      expect(docs.some(d => d.name === 'd')).toBe(true); // x > y
    });
  });

  describe('In aggregation $match stage', () => {
    test('$expr in $match stage', async () => {
      const testDocs: Document[] = [
        { _id: '1', item: 'a', qty: 100, minQty: 50 },
        { _id: '2', item: 'b', qty: 30, minQty: 50 },
        { _id: '3', item: 'c', qty: 75, minQty: 50 },
        { _id: '4', item: 'd', qty: 50, minQty: 50 },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { $expr: { $gt: ['$qty', '$minQty'] } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.some((d: Document) => d.item === 'a')).toBe(true);
      expect(result.some((d: Document) => d.item === 'c')).toBe(true);
    });

    test('$expr with arithmetic in $match stage', async () => {
      const testDocs: Document[] = [
        { _id: '1', item: 'a', price: 10, cost: 5 },
        { _id: '2', item: 'b', price: 20, cost: 15 },
        { _id: '3', item: 'c', price: 30, cost: 10 },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { $expr: { $lt: ['$price', { $multiply: ['$cost', 2] }] } } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(1);
      expect(result[0]!.item).toBe('b');
    });

    test('$expr combined with other conditions in $match', async () => {
      const testDocs: Document[] = [
        { _id: '1', item: 'a', qty: 100, minQty: 50, status: 'active' },
        { _id: '2', item: 'b', qty: 30, minQty: 50, status: 'active' },
        { _id: '3', item: 'c', qty: 75, minQty: 50, status: 'inactive' },
        { _id: '4', item: 'd', qty: 60, minQty: 50, status: 'active' },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        {
          $match: {
            status: 'active',
            $expr: { $gt: ['$qty', '$minQty'] }
          }
        }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result.some((d: Document) => d.item === 'a')).toBe(true);
      expect(result.some((d: Document) => d.item === 'd')).toBe(true);
    });

    test('$match stage followed by other stages', async () => {
      const testDocs: Document[] = [
        { _id: '1', item: 'a', qty: 100, minQty: 50 },
        { _id: '2', item: 'b', qty: 30, minQty: 50 },
        { _id: '3', item: 'c', qty: 75, minQty: 50 },
        { _id: '4', item: 'd', qty: 50, minQty: 50 },
      ];

      const executor = new PipelineExecutor(testDocs);
      const pipeline: AggregationStage[] = [
        { $match: { $expr: { $gt: ['$qty', '$minQty'] } } },
        { $sort: { qty: -1 } },
        { $project: { item: 1, qty: 1 } }
      ];

      const result = await executor.execute(pipeline);

      expect(result.length).toBe(2);
      expect(result[0]!.item).toBe('a'); // Highest qty
      expect(result[1]!.item).toBe('c');
    });
  });

  describe('Edge cases', () => {
    test('$expr returns no results when no matches', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 1, y: 10 },
        { name: 'b', x: 2, y: 20 },
      ]);

      // No items where x > y
      const docs = await collection.find({
        $expr: { $gt: ['$x', '$y'] }
      }).toArray();

      expect(docs.length).toBe(0);
    });

    test('$expr with all documents matching', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 10, y: 1 },
        { name: 'b', x: 20, y: 2 },
      ]);

      // All items where x > y
      const docs = await collection.find({
        $expr: { $gt: ['$x', '$y'] }
      }).toArray();

      expect(docs.length).toBe(2);
    });

    test('$expr with equal values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 10, y: 10 },
        { name: 'b', x: 5, y: 10 },
        { name: 'c', x: 15, y: 10 },
      ]);

      // Find where x equals y
      const docs = await collection.find({
        $expr: { $eq: ['$x', '$y'] }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });

    test('$expr with zero values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: 0, y: 0 },
        { name: 'b', x: 0, y: 1 },
        { name: 'c', x: 1, y: 0 },
      ]);

      // Find where x >= y
      const docs = await collection.find({
        $expr: { $gte: ['$x', '$y'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // 0 >= 0
      expect(docs.some(d => d.name === 'c')).toBe(true); // 1 >= 0
    });

    test('$expr with negative values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', x: -5, y: -10 },
        { name: 'b', x: -10, y: -5 },
        { name: 'c', x: 5, y: -5 },
      ]);

      // Find where x > y
      const docs = await collection.find({
        $expr: { $gt: ['$x', '$y'] }
      }).toArray();

      expect(docs.length).toBe(2);
      expect(docs.some(d => d.name === 'a')).toBe(true); // -5 > -10
      expect(docs.some(d => d.name === 'c')).toBe(true); // 5 > -5
    });

    test('$expr with decimal values', async () => {
      const db = client.db('testdb');
      const collection = db.collection('items');

      await collection.insertMany([
        { name: 'a', price: 10.5, cost: 10.4 },
        { name: 'b', price: 10.5, cost: 10.6 },
        { name: 'c', price: 10.5, cost: 10.5 },
      ]);

      // Find where price > cost
      const docs = await collection.find({
        $expr: { $gt: ['$price', '$cost'] }
      }).toArray();

      expect(docs.length).toBe(1);
      expect(docs[0]!.name).toBe('a');
    });
  });
});
