/**
 * IndexManager - Manages MongoDB-style indexes using SQLite indexes
 *
 * Translates MongoDB index operations to SQLite CREATE INDEX statements
 * using json_extract() for JSON document fields.
 */

import type { Client } from '@libsql/client';
import type {
  IndexSpecification,
  CreateIndexOptions,
  IndexInfo,
  IndexDescription,
} from '../types';
import { MongoServerError } from '../errors/MongoError';
import {
  METADATA_TABLE,
  CREATE_METADATA_TABLE_SQL,
  ID_INDEX_NAME,
  IndexErrorCodes,
} from './constants';

/**
 * IndexManager handles creation, deletion, and listing of indexes
 * on a MongoDB-style collection stored in SQLite.
 *
 * @example
 * ```typescript
 * const manager = new IndexManager(client, 'users', 'mydb');
 *
 * // Create a unique index on email
 * await manager.create({ email: 1 }, { unique: true });
 *
 * // Create a compound index
 * await manager.create({ lastName: 1, firstName: 1 });
 *
 * // List all indexes
 * const indexes = await manager.list();
 *
 * // Drop an index
 * await manager.drop('email_1');
 * ```
 */
export class IndexManager {
  private readonly client: Client;
  private readonly collectionName: string;
  private readonly dbName: string;
  private readonly tableName: string;
  private metadataTableInitialized = false;

  /**
   * Create a new IndexManager instance
   *
   * @param client - The libsql client to use for database operations
   * @param collectionName - The name of the MongoDB collection
   * @param dbName - The name of the MongoDB database (default: 'default')
   * @param tableName - Optional custom table name (defaults to mongolt_dbName_collectionName)
   */
  constructor(client: Client, collectionName: string, dbName: string = 'default', tableName?: string) {
    this.client = client;
    this.collectionName = collectionName;
    this.dbName = dbName;
    this.tableName = tableName ?? `mongolt_${dbName}_${collectionName}`;
  }

  /**
   * Initialize the index metadata table if it doesn't exist.
   * This is called lazily before any metadata operations.
   */
  async ensureMetadataTable(): Promise<void> {
    if (this.metadataTableInitialized) {
      return;
    }
    await this.client.execute(CREATE_METADATA_TABLE_SQL);
    this.metadataTableInitialized = true;
  }

  /**
   * Generate an index name from an index specification.
   * Follows MongoDB convention: field1_direction1_field2_direction2
   *
   * @param spec - The index specification
   * @returns The generated index name
   *
   * @example
   * ```typescript
   * manager.generateIndexName({ email: 1 }); // 'email_1'
   * manager.generateIndexName({ score: -1 }); // 'score_-1'
   * manager.generateIndexName({ lastName: 1, firstName: 1 }); // 'lastName_1_firstName_1'
   * ```
   */
  generateIndexName(spec: IndexSpecification): string {
    return Object.entries(spec)
      .map(([field, direction]) => `${field}_${direction}`)
      .join('_');
  }

  /**
   * Convert a field path to a SQLite json_extract expression
   *
   * @param field - The field path (e.g., 'email' or 'address.city')
   * @returns The json_extract expression
   */
  private fieldToJsonExtract(field: string): string {
    return `json_extract(data, '$.${field}')`;
  }

  /**
   * Generate a sanitized SQLite index name
   *
   * @param name - The MongoDB index name
   * @returns A valid SQLite index name
   */
  private getSqliteIndexName(name: string): string {
    return `idx_${this.tableName}_${name}`.replace(/[^a-zA-Z0-9_]/g, '_');
  }

  /**
   * Translate an index specification to a SQLite CREATE INDEX statement
   *
   * @param spec - The index specification
   * @param name - The index name
   * @param options - Index creation options
   * @returns The SQL CREATE INDEX statement
   */
  translateToSql(
    spec: IndexSpecification,
    name: string,
    options: CreateIndexOptions
  ): string {
    const unique = options.unique ? 'UNIQUE ' : '';
    const indexName = this.getSqliteIndexName(name);

    // Build the column expressions
    const columns = Object.entries(spec).map(([field, direction]) => {
      const expr = this.fieldToJsonExtract(field);
      return direction === -1 ? `${expr} DESC` : expr;
    });

    let sql = `CREATE ${unique}INDEX IF NOT EXISTS ${indexName} ON ${this.tableName}(${columns.join(', ')})`;

    // Add WHERE clause for sparse indexes (exclude nulls)
    if (options.sparse) {
      const nullChecks = Object.keys(spec)
        .map((field) => `${this.fieldToJsonExtract(field)} IS NOT NULL`);
      sql += ` WHERE ${nullChecks.join(' AND ')}`;
    }

    return sql;
  }

  /**
   * Validate an index specification
   *
   * @param spec - The index specification to validate
   * @throws MongoServerError if the specification is invalid
   */
  private validateSpec(spec: IndexSpecification): void {
    const fields = Object.keys(spec);

    if (fields.length === 0) {
      throw new MongoServerError(
        'Index specification must contain at least one field',
        IndexErrorCodes.CannotCreateIndex,
        'CannotCreateIndex'
      );
    }

    for (const [field, direction] of Object.entries(spec)) {
      if (direction === '2dsphere') {
        throw new MongoServerError(
          `2dsphere indexes are not supported in SQLite. Field: ${field}`,
          IndexErrorCodes.CannotCreateIndex,
          'CannotCreateIndex'
        );
      }
      if (direction === 'text') {
        throw new MongoServerError(
          `Text indexes require FTS5 and are not yet implemented. Field: ${field}`,
          IndexErrorCodes.CannotCreateIndex,
          'CannotCreateIndex'
        );
      }
    }
  }

  /**
   * Check if an index with the given name already exists and handle accordingly
   *
   * @param name - The index name to check
   * @param spec - The new index specification
   * @returns true if the index already exists with the same spec (no action needed)
   * @throws MongoServerError if an index exists with a different spec
   */
  private async checkExistingIndex(
    name: string,
    spec: IndexSpecification
  ): Promise<boolean> {
    const existing = await this.client.execute({
      sql: `SELECT key FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ? AND name = ?`,
      args: [this.dbName, this.collectionName, name],
    });

    if (existing.rows.length === 0) {
      return false;
    }

    const existingKey = JSON.parse(String(existing.rows[0].key));
    const specsMatch = JSON.stringify(existingKey) === JSON.stringify(spec);

    if (specsMatch) {
      return true; // Idempotent - same index already exists
    }

    throw new MongoServerError(
      `Index with name '${name}' already exists with different key specification`,
      IndexErrorCodes.IndexKeySpecsConflict,
      'IndexKeySpecsConflict'
    );
  }

  /**
   * Store index metadata in the metadata table
   *
   * @param name - The index name
   * @param spec - The index specification
   * @param options - Index creation options
   */
  private async storeMetadata(
    name: string,
    spec: IndexSpecification,
    options: CreateIndexOptions
  ): Promise<void> {
    await this.client.execute({
      sql: `INSERT INTO ${METADATA_TABLE} (db_name, collection, name, key, unique_index, sparse)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        this.dbName,
        this.collectionName,
        name,
        JSON.stringify(spec),
        options.unique ? 1 : 0,
        options.sparse ? 1 : 0,
      ],
    });
  }

  /**
   * Create a single index
   *
   * @param spec - The index specification (e.g., `{ email: 1 }`)
   * @param options - Optional index creation options
   * @returns The name of the created index
   * @throws MongoServerError if the index cannot be created
   *
   * @example
   * ```typescript
   * // Simple ascending index
   * await manager.create({ email: 1 });
   *
   * // Unique index
   * await manager.create({ email: 1 }, { unique: true });
   *
   * // Compound descending index
   * await manager.create({ score: -1, date: -1 });
   *
   * // Index with custom name
   * await manager.create({ email: 1 }, { name: 'email_idx' });
   * ```
   */
  async create(
    spec: IndexSpecification,
    options: CreateIndexOptions = {}
  ): Promise<string> {
    this.validateSpec(spec);

    const name = options.name || this.generateIndexName(spec);

    await this.ensureMetadataTable();

    // Check if index already exists
    const alreadyExists = await this.checkExistingIndex(name, spec);
    if (alreadyExists) {
      return name;
    }

    // Generate and execute the SQL
    const sql = this.translateToSql(spec, name, options);
    await this.client.execute(sql);

    // Store metadata
    await this.storeMetadata(name, spec, options);

    return name;
  }

  /**
   * Create multiple indexes at once
   *
   * @param indexes - Array of index descriptions
   * @returns Array of created index names
   *
   * @example
   * ```typescript
   * const names = await manager.createMany([
   *   { key: { email: 1 }, unique: true },
   *   { key: { name: 1 } },
   *   { key: { age: -1 }, name: 'age_desc' },
   * ]);
   * ```
   */
  async createMany(indexes: IndexDescription[]): Promise<string[]> {
    const names: string[] = [];

    for (const index of indexes) {
      const options: CreateIndexOptions = {
        name: index.name,
        unique: index.unique,
        sparse: index.sparse,
      };
      const name = await this.create(index.key, options);
      names.push(name);
    }

    return names;
  }

  /**
   * Drop an index by name
   *
   * @param name - The name of the index to drop
   * @throws MongoServerError if the index cannot be dropped or doesn't exist
   *
   * @example
   * ```typescript
   * await manager.drop('email_1');
   * ```
   */
  async drop(name: string): Promise<void> {
    if (name === ID_INDEX_NAME) {
      throw new MongoServerError(
        'Cannot drop the default _id index',
        IndexErrorCodes.CannotDropIndex,
        'CannotDropIndex'
      );
    }

    await this.ensureMetadataTable();

    // Verify index exists
    const existing = await this.client.execute({
      sql: `SELECT name FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ? AND name = ?`,
      args: [this.dbName, this.collectionName, name],
    });

    if (existing.rows.length === 0) {
      throw new MongoServerError(
        `Index '${name}' not found`,
        IndexErrorCodes.IndexNotFound,
        'IndexNotFound'
      );
    }

    // Drop the SQLite index
    const indexName = this.getSqliteIndexName(name);
    await this.client.execute(`DROP INDEX IF EXISTS ${indexName}`);

    // Remove from metadata
    await this.client.execute({
      sql: `DELETE FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ? AND name = ?`,
      args: [this.dbName, this.collectionName, name],
    });
  }

  /**
   * Drop all indexes except the _id index
   *
   * @example
   * ```typescript
   * await manager.dropAll();
   * ```
   */
  async dropAll(): Promise<void> {
    await this.ensureMetadataTable();

    // Get all indexes for this collection
    const indexes = await this.client.execute({
      sql: `SELECT name FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ?`,
      args: [this.dbName, this.collectionName],
    });

    // Drop each SQLite index
    for (const row of indexes.rows) {
      const name = String(row.name);
      const indexName = this.getSqliteIndexName(name);
      await this.client.execute(`DROP INDEX IF EXISTS ${indexName}`);
    }

    // Remove all metadata for this collection
    await this.client.execute({
      sql: `DELETE FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ?`,
      args: [this.dbName, this.collectionName],
    });
  }

  /**
   * List all indexes on the collection
   *
   * @returns Array of index information objects
   *
   * @example
   * ```typescript
   * const indexes = await manager.list();
   * for (const idx of indexes) {
   *   console.log(`${idx.name}: ${JSON.stringify(idx.key)}`);
   * }
   * ```
   */
  async list(): Promise<IndexInfo[]> {
    await this.ensureMetadataTable();

    // Always include the _id index (primary key)
    const indexes: IndexInfo[] = [
      {
        name: ID_INDEX_NAME,
        key: { _id: 1 },
        unique: true,
        v: 2,
      },
    ];

    // Get custom indexes from metadata
    const result = await this.client.execute({
      sql: `SELECT name, key, unique_index, sparse FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ?`,
      args: [this.dbName, this.collectionName],
    });

    for (const row of result.rows) {
      indexes.push({
        name: String(row.name),
        key: JSON.parse(String(row.key)),
        unique: row.unique_index === 1,
        sparse: row.sparse === 1,
        v: 2,
      });
    }

    return indexes;
  }

  /**
   * Check if an index exists by name
   *
   * @param name - The index name to check
   * @returns true if the index exists, false otherwise
   *
   * @example
   * ```typescript
   * if (await manager.exists('email_1')) {
   *   console.log('Index exists');
   * }
   * ```
   */
  async exists(name: string): Promise<boolean> {
    // _id index always exists
    if (name === ID_INDEX_NAME) {
      return true;
    }

    await this.ensureMetadataTable();

    const result = await this.client.execute({
      sql: `SELECT 1 FROM ${METADATA_TABLE} WHERE db_name = ? AND collection = ? AND name = ?`,
      args: [this.dbName, this.collectionName, name],
    });

    return result.rows.length > 0;
  }
}
