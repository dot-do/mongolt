/**
 * MongoClient Test Suite
 *
 * Tests for:
 * - Connection string parsing (all formats)
 * - connect() method
 * - close() method
 * - db() method
 * - startSession() stub
 */

import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from 'bun:test';
import { MongoClient } from '../../../src/client/MongoClient';
import type { MongoClientOptions } from '../../../src/client/types';
import { MongoDriverError, MongoInvalidArgumentError } from '../../../src/errors/MongoError';
import { existsSync, unlinkSync } from 'fs';

describe('MongoClient', () => {
  // Cleanup helper for file-based tests
  const testDbPath = '/tmp/mongolt-test.db';
  const cleanupTestDb = () => {
    if (existsSync(testDbPath)) {
      unlinkSync(testDbPath);
    }
  };

  describe('constructor', () => {
    test('should create instance with in-memory URI', () => {
      const client = new MongoClient('mongolt:memory:');
      expect(client).toBeInstanceOf(MongoClient);
    });

    test('should create instance with file URI using mongolt:file: format', () => {
      const client = new MongoClient('mongolt:file:./test.db');
      expect(client).toBeInstanceOf(MongoClient);
    });

    test('should create instance with file URI using mongolt:// format', () => {
      const client = new MongoClient('mongolt:///path/to/file.db');
      expect(client).toBeInstanceOf(MongoClient);
    });

    test('should create instance with libsql:// remote URI', () => {
      const client = new MongoClient('libsql://my-db.turso.io');
      expect(client).toBeInstanceOf(MongoClient);
    });

    test('should accept options object', () => {
      const options: MongoClientOptions = {
        authToken: 'test-token',
        encryptionKey: 'secret-key',
      };
      const client = new MongoClient('mongolt:memory:', options);
      expect(client).toBeInstanceOf(MongoClient);
    });

    test('should throw error for invalid URI', () => {
      expect(() => new MongoClient('')).toThrow(MongoInvalidArgumentError);
    });

    test('should throw error for unsupported protocol', () => {
      expect(() => new MongoClient('mongodb://localhost:27017')).toThrow(MongoInvalidArgumentError);
    });

    test('should throw error for null/undefined URI', () => {
      // @ts-expect-error - testing runtime behavior
      expect(() => new MongoClient(null)).toThrow(MongoInvalidArgumentError);
      // @ts-expect-error - testing runtime behavior
      expect(() => new MongoClient(undefined)).toThrow(MongoInvalidArgumentError);
    });
  });

  describe('connection string parsing', () => {
    describe('mongolt:memory: format', () => {
      test('should parse basic in-memory URI', () => {
        const client = new MongoClient('mongolt:memory:');
        // Internal check - the client should be able to connect
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should handle mongolt:memory: with trailing characters', () => {
        const client = new MongoClient('mongolt:memory:test');
        expect(client).toBeInstanceOf(MongoClient);
      });
    });

    describe('mongolt:file: format', () => {
      test('should parse relative file path', () => {
        const client = new MongoClient('mongolt:file:./data/test.db');
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should parse absolute file path', () => {
        const client = new MongoClient('mongolt:file:/tmp/test.db');
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should parse file path without leading dot', () => {
        const client = new MongoClient('mongolt:file:data/test.db');
        expect(client).toBeInstanceOf(MongoClient);
      });
    });

    describe('mongolt:// URL format', () => {
      test('should parse file URL with absolute path', () => {
        const client = new MongoClient('mongolt:///tmp/test.db');
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should parse file URL with relative path', () => {
        const client = new MongoClient('mongolt://./data/test.db');
        expect(client).toBeInstanceOf(MongoClient);
      });
    });

    describe('libsql:// format', () => {
      test('should parse libsql remote URL', () => {
        const client = new MongoClient('libsql://my-database.turso.io');
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should parse libsql URL with auth token in options', () => {
        const client = new MongoClient('libsql://my-database.turso.io', {
          authToken: 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9...',
        });
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should parse libsql URL with port', () => {
        const client = new MongoClient('libsql://localhost:8080');
        expect(client).toBeInstanceOf(MongoClient);
      });
    });

    describe('case sensitivity', () => {
      test('should handle uppercase protocol', () => {
        const client = new MongoClient('MONGOLT:MEMORY:');
        expect(client).toBeInstanceOf(MongoClient);
      });

      test('should handle mixed case protocol', () => {
        const client = new MongoClient('MongoLT:Memory:');
        expect(client).toBeInstanceOf(MongoClient);
      });
    });
  });

  describe('connect()', () => {
    let client: MongoClient;

    afterEach(async () => {
      if (client) {
        await client.close().catch(() => {});
      }
    });

    test('should connect to in-memory database', async () => {
      client = new MongoClient('mongolt:memory:');
      const result = await client.connect();
      expect(result).toBe(client); // Should return the client instance
    });

    test('should connect to file database', async () => {
      cleanupTestDb();
      client = new MongoClient(`mongolt:file:${testDbPath}`);
      const result = await client.connect();
      expect(result).toBe(client);
      cleanupTestDb();
    });

    test('should be idempotent - multiple connects should work', async () => {
      client = new MongoClient('mongolt:memory:');
      await client.connect();
      const result = await client.connect();
      expect(result).toBe(client);
    });

    test('should reject with error for invalid file path permissions', async () => {
      client = new MongoClient('mongolt:file:/root/restricted/test.db');
      // This should throw because we can't create the database file
      await expect(client.connect()).rejects.toThrow();
    });

    test('should create file if it does not exist', async () => {
      cleanupTestDb();
      client = new MongoClient(`mongolt:file:${testDbPath}`);
      await client.connect();
      expect(existsSync(testDbPath)).toBe(true);
      cleanupTestDb();
    });
  });

  describe('close()', () => {
    test('should close connection successfully', async () => {
      const client = new MongoClient('mongolt:memory:');
      await client.connect();
      await expect(client.close()).resolves.toBeUndefined();
    });

    test('should be idempotent - multiple closes should not throw', async () => {
      const client = new MongoClient('mongolt:memory:');
      await client.connect();
      await client.close();
      await expect(client.close()).resolves.toBeUndefined();
    });

    test('should close even if never connected', async () => {
      const client = new MongoClient('mongolt:memory:');
      await expect(client.close()).resolves.toBeUndefined();
    });

    test('should prevent further operations after close', async () => {
      const client = new MongoClient('mongolt:memory:');
      await client.connect();
      await client.close();
      // Attempting to get a db after close should throw
      expect(() => client.db('test')).toThrow(MongoDriverError);
    });
  });

  describe('db()', () => {
    let client: MongoClient;

    beforeEach(async () => {
      client = new MongoClient('mongolt:memory:');
      await client.connect();
    });

    afterEach(async () => {
      await client.close().catch(() => {});
    });

    test('should return Db instance with specified name', () => {
      const db = client.db('testdb');
      expect(db).toBeDefined();
      expect(db.databaseName).toBe('testdb');
    });

    test('should return Db instance with default name when not specified', () => {
      const db = client.db();
      expect(db).toBeDefined();
      expect(db.databaseName).toBe('test'); // Default MongoDB database name
    });

    test('should return same Db instance for same name', () => {
      const db1 = client.db('mydb');
      const db2 = client.db('mydb');
      expect(db1).toBe(db2); // Should be the same cached instance
    });

    test('should return different Db instances for different names', () => {
      const db1 = client.db('db1');
      const db2 = client.db('db2');
      expect(db1).not.toBe(db2);
      expect(db1.databaseName).toBe('db1');
      expect(db2.databaseName).toBe('db2');
    });

    test('should throw for invalid database name', () => {
      expect(() => client.db('')).toThrow(MongoInvalidArgumentError);
    });

    test('should throw for database name with invalid characters', () => {
      expect(() => client.db('test/db')).toThrow(MongoInvalidArgumentError);
      expect(() => client.db('test\\db')).toThrow(MongoInvalidArgumentError);
      expect(() => client.db('test.db')).toThrow(MongoInvalidArgumentError);
      expect(() => client.db('test"db')).toThrow(MongoInvalidArgumentError);
      expect(() => client.db('test$db')).toThrow(MongoInvalidArgumentError);
    });

    test('should throw when client is not connected', async () => {
      const unconnectedClient = new MongoClient('mongolt:memory:');
      expect(() => unconnectedClient.db('test')).toThrow(MongoDriverError);
    });
  });

  describe('startSession()', () => {
    let client: MongoClient;

    beforeEach(async () => {
      client = new MongoClient('mongolt:memory:');
      await client.connect();
    });

    afterEach(async () => {
      await client.close().catch(() => {});
    });

    test('should return a ClientSession object', () => {
      const session = client.startSession();
      expect(session).toBeDefined();
      expect(typeof session.startTransaction).toBe('function');
      expect(typeof session.commitTransaction).toBe('function');
      expect(typeof session.abortTransaction).toBe('function');
      expect(typeof session.endSession).toBe('function');
    });

    test('should return a new session each time', () => {
      const session1 = client.startSession();
      const session2 = client.startSession();
      expect(session1).not.toBe(session2);
    });

    test('should throw when client is not connected', () => {
      const unconnectedClient = new MongoClient('mongolt:memory:');
      expect(() => unconnectedClient.startSession()).toThrow(MongoDriverError);
    });
  });

  describe('options', () => {
    describe('authToken', () => {
      test('should accept authToken for libsql connections', () => {
        const client = new MongoClient('libsql://my-db.turso.io', {
          authToken: 'test-token',
        });
        expect(client).toBeInstanceOf(MongoClient);
      });
    });

    describe('encryptionKey', () => {
      test('should accept encryptionKey option', async () => {
        cleanupTestDb();
        const client = new MongoClient(`mongolt:file:${testDbPath}`, {
          encryptionKey: 'my-secret-key',
        });
        await client.connect();
        await client.close();
        cleanupTestDb();
      });
    });

    describe('syncUrl', () => {
      test('should accept syncUrl for embedded replica', () => {
        const client = new MongoClient('mongolt:memory:', {
          syncUrl: 'libsql://my-db.turso.io',
        });
        expect(client).toBeInstanceOf(MongoClient);
      });
    });

    describe('syncInterval', () => {
      test('should accept syncInterval option', () => {
        const client = new MongoClient('mongolt:memory:', {
          syncUrl: 'libsql://my-db.turso.io',
          syncInterval: 60,
        });
        expect(client).toBeInstanceOf(MongoClient);
      });
    });
  });

  describe('static methods', () => {
    test('should have static connect method for convenience', async () => {
      expect(typeof MongoClient.connect).toBe('function');
      const client = await MongoClient.connect('mongolt:memory:');
      expect(client).toBeInstanceOf(MongoClient);
      await client.close();
    });
  });

  describe('connection state', () => {
    test('should report isConnected as false before connect', () => {
      const client = new MongoClient('mongolt:memory:');
      expect(client.isConnected).toBe(false);
    });

    test('should report isConnected as true after connect', async () => {
      const client = new MongoClient('mongolt:memory:');
      await client.connect();
      expect(client.isConnected).toBe(true);
      await client.close();
    });

    test('should report isConnected as false after close', async () => {
      const client = new MongoClient('mongolt:memory:');
      await client.connect();
      await client.close();
      expect(client.isConnected).toBe(false);
    });
  });

  describe('error handling', () => {
    test('should throw MongoNetworkError for unreachable remote host', async () => {
      const client = new MongoClient('libsql://non-existent-host.invalid', {
        authToken: 'fake-token',
      });
      // Connection to non-existent host should fail
      await expect(client.connect()).rejects.toThrow();
    });

    test('should include meaningful error message for connection failures', async () => {
      const client = new MongoClient('libsql://non-existent-host.invalid', {
        authToken: 'fake-token',
      });
      try {
        await client.connect();
        // Should not reach here
        expect(true).toBe(false);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBeTruthy();
      }
    });
  });

  describe('Db reference behavior', () => {
    test('should allow db() calls to reference same underlying connection', async () => {
      const client = new MongoClient('mongolt:memory:');
      await client.connect();

      const db1 = client.db('app1');
      const db2 = client.db('app2');

      // Both databases should be usable (we'll test collection access later)
      expect(db1.databaseName).toBe('app1');
      expect(db2.databaseName).toBe('app2');

      await client.close();
    });
  });
});
