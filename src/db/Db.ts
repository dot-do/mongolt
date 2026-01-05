/**
 * Db class - represents a MongoDB-style database
 *
 * In SQLite/libsql, each "database" maps to a namespace/prefix
 * since SQLite typically has a single database file.
 *
 * Database "mydb" -> tables prefixed with "mydb_"
 * Collection "users" in "mydb" -> table "mydb_users"
 */

import type { Client as LibsqlClient } from '@libsql/client';
import type { Document } from '../types';
import type { MongoClient } from '../client/MongoClient';
import { Collection } from '../collection/Collection';
import { ListCollectionsCursor, type CollectionInfo, type ListCollectionsOptions } from '../cursor/ListCollectionsCursor';
import type { CreateCollectionOptions, DbStats, DropDatabaseResult, RenameCollectionOptions, Admin } from './types';
import { MongoDriverError, MongoInvalidArgumentError } from '../errors/MongoError';

/**
 * Collection name validation pattern (MongoDB rules)
 * Invalid names: start with "system.", contain "$" or null character, or empty
 */
const INVALID_COLLECTION_NAME_PATTERN = /^system\.|[\$\0]|^$/;

export class Db {
  private readonly _mongoClient: MongoClient;
  private readonly _client: LibsqlClient;
  private readonly _name: string;
  private readonly _collections: Map<string, Collection<any>> = new Map();

  constructor(mongoClient: MongoClient, name: string, libsqlClient: LibsqlClient);
  constructor(client: any, name: string, libsqlClient?: LibsqlClient);
  constructor(clientOrMongoClient: any, name: string, libsqlClient?: LibsqlClient) {
    // Support both old (client, name) and new (MongoClient, name, libsqlClient) signatures
    if (libsqlClient) {
      this._mongoClient = clientOrMongoClient;
      this._client = libsqlClient;
    } else {
      // Legacy: direct libsql client passed
      this._mongoClient = clientOrMongoClient;
      this._client = clientOrMongoClient;
    }
    this._name = name;
  }

  /**
   * The name of the database
   */
  get databaseName(): string {
    return this._name;
  }

  /**
   * Alias for databaseName
   */
  get name(): string {
    return this._name;
  }

  /**
   * Get the MongoClient instance
   */
  get client(): MongoClient {
    return this._mongoClient;
  }

  /**
   * Get the underlying libsql client
   * @internal
   */
  get _libsqlClient(): LibsqlClient {
    return this._client;
  }

  /**
   * Validate a collection name
   * @throws {MongoInvalidArgumentError} If the name is invalid
   */
  private _validateCollectionName(name: string): void {
    if (!name || typeof name !== 'string') {
      throw new MongoInvalidArgumentError('Collection name must be a non-empty string');
    }

    if (INVALID_COLLECTION_NAME_PATTERN.test(name)) {
      throw new MongoInvalidArgumentError(
        `Invalid collection name: "${name}". Collection names cannot start with "system.", contain "$" or null characters, or be empty.`
      );
    }
  }

  /**
   * Get a collection reference (lazy - doesn't create table)
   * @param name - Collection name
   */
  collection<TSchema extends Document = Document>(name: string): Collection<TSchema> {
    this._validateCollectionName(name);

    // Return cached collection if exists
    let col = this._collections.get(name);
    if (!col) {
      col = new Collection<TSchema>(this, name, this._client);
      this._collections.set(name, col);
    }
    return col as Collection<TSchema>;
  }

  /**
   * List all collections in this database
   * @param filter - Optional filter (e.g., { name: 'users' } or { name: /^user/ })
   * @param options - Cursor options
   */
  listCollections(
    filter?: { name?: string | RegExp },
    options?: ListCollectionsOptions
  ): ListCollectionsCursor {
    const executor = async (): Promise<CollectionInfo[]> => {
      const prefix = `${this._name}_`;
      const result = await this._client.execute({
        sql: `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE ? AND name NOT LIKE 'sqlite_%'`,
        args: [`${prefix}%`]
      });

      return result.rows.map((row) => ({
        name: (row.name as string).substring(prefix.length),
        type: 'collection' as const,
        options: {},
        info: { readOnly: false },
        idIndex: {
          v: 2,
          key: { _id: 1 },
          name: '_id_',
        },
      }));
    };

    return new ListCollectionsCursor(executor, filter, options);
  }

  /**
   * Get an array of collection names
   */
  async collectionNames(): Promise<string[]> {
    const collections = await this.listCollections().toArray();
    return collections.map((c) => c.name);
  }

  /**
   * Explicitly create a collection (creates table)
   * @param name - Collection name
   * @param options - Creation options
   */
  async createCollection<TSchema extends Document = Document>(
    name: string,
    options?: CreateCollectionOptions
  ): Promise<Collection<TSchema>> {
    this._validateCollectionName(name);

    const tableName = this._getTableName(name);

    // Create table with MongoDB-like schema
    await this._client.execute(`
      CREATE TABLE IF NOT EXISTS "${tableName}" (
        _id TEXT PRIMARY KEY,
        data JSON NOT NULL,
        _created_at INTEGER DEFAULT (unixepoch()),
        _updated_at INTEGER DEFAULT (unixepoch())
      )
    `);

    // Create index on _id for faster lookups
    await this._client.execute(`
      CREATE INDEX IF NOT EXISTS "idx_${tableName}_id" ON "${tableName}" (_id)
    `);

    // Get or create collection reference and cache it
    const collection = this.collection<TSchema>(name);
    return collection;
  }

  /**
   * Drop a collection (drop table)
   * @param name - Collection name
   * @returns true if collection existed and was dropped, false if it didn't exist
   */
  async dropCollection(name: string): Promise<boolean> {
    const tableName = this._getTableName(name);

    // Check if table exists first
    const result = await this._client.execute({
      sql: `SELECT name FROM sqlite_master WHERE type='table' AND name = ?`,
      args: [tableName]
    });

    if (result.rows.length === 0) {
      return false;
    }

    // Drop the table
    await this._client.execute(`DROP TABLE IF EXISTS "${tableName}"`);

    // Remove from cache
    this._collections.delete(name);

    return true;
  }

  /**
   * Drop this database (drops all tables with this database prefix)
   */
  async dropDatabase(): Promise<DropDatabaseResult> {
    const collections = await this.listCollections().toArray();
    for (const col of collections) {
      await this.dropCollection(col.name);
    }

    // Clear collections cache
    this._collections.clear();

    return {
      dropped: this._name,
      ok: 1,
    };
  }

  /**
   * Rename a collection
   * @param fromCollection - Current collection name
   * @param toCollection - New collection name
   * @param options - Rename options
   */
  async renameCollection(
    fromCollection: string,
    toCollection: string,
    options?: RenameCollectionOptions
  ): Promise<Collection> {
    this._validateCollectionName(toCollection);

    const fromTableName = this._getTableName(fromCollection);
    const toTableName = this._getTableName(toCollection);

    // Check if source exists
    const sourceExists = await this._client.execute({
      sql: `SELECT name FROM sqlite_master WHERE type='table' AND name = ?`,
      args: [fromTableName]
    });

    if (sourceExists.rows.length === 0) {
      throw new MongoDriverError(`Source collection "${fromCollection}" does not exist`);
    }

    // Check if target exists
    const targetExists = await this._client.execute({
      sql: `SELECT name FROM sqlite_master WHERE type='table' AND name = ?`,
      args: [toTableName]
    });

    if (targetExists.rows.length > 0) {
      if (options?.dropTarget) {
        await this.dropCollection(toCollection);
      } else {
        throw new MongoDriverError(`Target collection "${toCollection}" already exists`);
      }
    }

    // Rename the table
    await this._client.execute(`ALTER TABLE "${fromTableName}" RENAME TO "${toTableName}"`);

    // Update cache
    this._collections.delete(fromCollection);
    const newCollection = this.collection(toCollection);

    return newCollection;
  }

  /**
   * Run a database command (limited MongoDB command support)
   * @param command - Command document
   */
  async command(command: Document): Promise<Document> {
    // Handle various MongoDB commands
    const commandName = Object.keys(command)[0];

    switch (commandName) {
      case 'ping':
        return { ok: 1 };

      case 'serverStatus':
        return {
          ok: 1,
          version: '1.0.0 (mongolt)',
          process: 'mongolt',
          uptime: process.uptime?.() || 0,
          localTime: new Date(),
          connections: { current: 1, available: 1000, totalCreated: 1 },
        };

      case 'listCollections': {
        const collections = await this.listCollections().toArray();
        return {
          ok: 1,
          cursor: {
            id: 0,
            ns: `${this._name}.$cmd.listCollections`,
            firstBatch: collections,
          },
        };
      }

      case 'create': {
        const collectionName = command.create as string;
        await this.createCollection(collectionName);
        return { ok: 1 };
      }

      case 'drop': {
        const collectionName = command.drop as string;
        const dropped = await this.dropCollection(collectionName);
        return { ok: dropped ? 1 : 0, dropped: dropped };
      }

      case 'collStats': {
        const collectionName = command.collStats as string;
        const tableName = this._getTableName(collectionName);

        // Get row count
        const countResult = await this._client.execute(
          `SELECT COUNT(*) as count FROM "${tableName}"`
        );
        const count = Number(countResult.rows[0]?.count || 0);

        return {
          ok: 1,
          ns: `${this._name}.${collectionName}`,
          count,
          size: 0, // Would need to calculate actual size
          avgObjSize: 0,
          storageSize: 0,
          nindexes: 1,
          totalIndexSize: 0,
          indexSizes: { _id_: 0 },
        };
      }

      case 'dbStats':
        return this.stats();

      default:
        return {
          ok: 0,
          errmsg: `Command "${commandName}" is not supported in mongolt`,
          code: 59,
          codeName: 'CommandNotFound',
        };
    }
  }

  /**
   * Get database statistics
   */
  async stats(): Promise<DbStats> {
    const collections = await this.listCollections().toArray();

    let totalObjects = 0;
    let totalDataSize = 0;

    // Get stats for each collection
    for (const col of collections) {
      const tableName = this._getTableName(col.name);
      try {
        const countResult = await this._client.execute(
          `SELECT COUNT(*) as count FROM "${tableName}"`
        );
        totalObjects += Number(countResult.rows[0]?.count || 0);
      } catch {
        // Table might not exist
      }
    }

    // Try to get database file size (only works for file-based SQLite)
    let storageSize = 0;
    try {
      const pageResult = await this._client.execute('PRAGMA page_count');
      const pageSizeResult = await this._client.execute('PRAGMA page_size');
      const pageCount = Number(pageResult.rows[0]?.page_count || 0);
      const pageSize = Number(pageSizeResult.rows[0]?.page_size || 4096);
      storageSize = pageCount * pageSize;
      totalDataSize = storageSize;
    } catch {
      // Ignore pragma errors
    }

    const avgObjSize = totalObjects > 0 ? totalDataSize / totalObjects : 0;

    return {
      db: this._name,
      collections: collections.length,
      views: 0,
      objects: totalObjects,
      avgObjSize,
      dataSize: totalDataSize,
      storageSize,
      indexes: collections.length, // At least one index per collection
      indexSize: 0,
      totalSize: storageSize,
      scaleFactor: 1,
      ok: 1,
    };
  }

  /**
   * Get reference to the admin database
   */
  admin(): Admin {
    const self = this;
    return {
      databaseName: 'admin',
      async serverStatus(): Promise<Document> {
        return self.command({ serverStatus: 1 });
      },
      async listDatabases(): Promise<{ databases: Array<{ name: string; sizeOnDisk: number; empty: boolean }> }> {
        // In SQLite, we can list unique prefixes as "databases"
        const result = await self._client.execute(
          `SELECT DISTINCT substr(name, 1, instr(name, '_') - 1) as dbname
           FROM sqlite_master
           WHERE type='table' AND name LIKE '%_%' AND name NOT LIKE 'sqlite_%'`
        );

        const databases = result.rows.map((row) => ({
          name: row.dbname as string,
          sizeOnDisk: 0,
          empty: false,
        }));

        return { databases };
      },
      async ping(): Promise<Document> {
        return { ok: 1 };
      },
    };
  }

  /**
   * Watch for changes (not supported in SQLite)
   * @throws {MongoDriverError} Always throws as change streams are not supported
   */
  watch(): never {
    throw new MongoDriverError('Change streams (watch) are not supported in mongolt/SQLite');
  }

  /**
   * Get the full table name for a collection
   * @internal
   */
  _getTableName(collectionName: string): string {
    return `${this._name}_${collectionName}`;
  }

  /**
   * Execute a raw SQL command (mongolt extension)
   * @param sql - SQL statement
   * @param args - Positional arguments
   */
  async executeRawSql(sql: string, args?: any[]): Promise<any> {
    const result = await this._client.execute({
      sql,
      args: args || [],
    });
    return result;
  }
}
