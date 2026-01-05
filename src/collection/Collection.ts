/**
 * Collection class - MongoDB-compatible collection with SQLite backend
 *
 * Implements MongoDB Collection API on top of SQLite/libsql.
 * Each collection maps to a table with schema:
 * - _id TEXT PRIMARY KEY
 * - data JSON NOT NULL
 * - _created_at INTEGER DEFAULT (unixepoch())
 * - _updated_at INTEGER DEFAULT (unixepoch())
 */

import type { Client as LibsqlClient } from '@libsql/client';
import type { Db } from '../db/Db';
import type {
  Document,
  Filter,
  UpdateFilter,
  WithId,
  OptionalId,
  InsertOneResult,
  InsertManyResult,
  UpdateResult,
  DeleteResult,
  FindOneAndDeleteOptions,
  FindOneAndUpdateOptions,
  FindOneAndReplaceOptions,
  Sort,
  BulkWriteOperation,
  BulkWriteOptions,
  BulkWriteResult,
  IndexSpecification,
  CreateIndexOptions,
  IndexInfo,
  IndexDescription,
  CollectionStats,
} from '../types';
import { ObjectId } from '../bson/ObjectId';
import { FindCursor } from '../cursor/FindCursor';
import { MongoServerError, MongoInvalidArgumentError } from '../errors/MongoError';
import { QueryTranslator } from '../query/QueryTranslator';
import { UpdateTranslator } from '../update/UpdateTranslator';
import { IndexManager } from '../indexes/IndexManager';

export class Collection<TSchema extends Document = Document> {
  private readonly _db: Db;
  private readonly _name: string;
  private readonly _client: LibsqlClient;
  private readonly _tableName: string;
  private readonly _queryTranslator: QueryTranslator;
  private readonly _updateTranslator: UpdateTranslator;
  private readonly _indexManager: IndexManager;
  private _tableEnsured: boolean = false;

  constructor(db: Db, name: string, client: LibsqlClient) {
    this._db = db;
    this._name = name;
    this._client = client;
    this._tableName = `${db.databaseName}_${name}`;
    this._queryTranslator = new QueryTranslator();
    this._updateTranslator = new UpdateTranslator();
    this._indexManager = new IndexManager(client, name, db.databaseName, this._tableName);
  }

  /**
   * Get the collection name
   */
  get collectionName(): string {
    return this._name;
  }

  /**
   * Get the database name
   */
  get dbName(): string {
    return this._db.databaseName;
  }

  /**
   * Get the full table name
   */
  get tableName(): string {
    return this._tableName;
  }

  /**
   * Get the full namespace (db.collection)
   */
  get namespace(): string {
    return `${this._db.databaseName}.${this._name}`;
  }

  /**
   * Ensure the collection table exists
   */
  async ensureTable(): Promise<void> {
    // Note: We use CREATE TABLE IF NOT EXISTS, so it's safe to call multiple times.
    // The _tableEnsured flag is an optimization to avoid unnecessary SQL calls.
    // However, in test scenarios the table might be dropped, so we should always
    // run the CREATE TABLE IF NOT EXISTS query to be safe.
    const sql = `
      CREATE TABLE IF NOT EXISTS "${this._tableName}" (
        _id TEXT PRIMARY KEY,
        data JSON NOT NULL,
        _created_at INTEGER DEFAULT (unixepoch()),
        _updated_at INTEGER DEFAULT (unixepoch())
      )
    `;

    await this._client.execute({ sql, args: [] });
    this._tableEnsured = true;
  }

  /**
   * Insert a single document
   *
   * @param doc - Document to insert (with optional _id)
   * @returns InsertOneResult with insertedId
   */
  async insertOne(doc: OptionalId<TSchema>): Promise<InsertOneResult> {
    await this.ensureTable();

    // Generate _id if not provided
    const docWithId = this._ensureId(doc);
    const id = docWithId._id;

    // Prepare the document for storage
    // We store the full document (including _id) in the data column
    const dataJson = JSON.stringify(docWithId);

    try {
      await this._client.execute({
        sql: `INSERT INTO "${this._tableName}" (_id, data) VALUES (?, ?)`,
        args: [this._idToString(id), dataJson],
      });

      return {
        acknowledged: true,
        insertedId: id,
      };
    } catch (error: any) {
      // Handle duplicate key error
      if (error.message?.includes('UNIQUE constraint failed') ||
          error.message?.includes('SQLITE_CONSTRAINT')) {
        throw new MongoServerError(
          `E11000 duplicate key error collection: ${this._db.databaseName}.${this._name} dup key: { _id: "${id}" }`,
          11000,
          'DuplicateKey'
        );
      }
      throw error;
    }
  }

  /**
   * Insert multiple documents
   *
   * @param docs - Array of documents to insert
   * @returns InsertManyResult with insertedCount and insertedIds
   */
  async insertMany(docs: OptionalId<TSchema>[]): Promise<InsertManyResult> {
    await this.ensureTable();

    // Handle empty array
    if (docs.length === 0) {
      return {
        acknowledged: true,
        insertedCount: 0,
        insertedIds: {},
      };
    }

    // Prepare all documents with _ids
    const docsWithIds = docs.map((doc) => this._ensureId(doc));
    const insertedIds: { [key: number]: ObjectId | string } = {};

    // Build batch insert
    const placeholders: string[] = [];
    const args: any[] = [];

    for (let i = 0; i < docsWithIds.length; i++) {
      const doc = docsWithIds[i];
      const id = doc._id;
      insertedIds[i] = id;

      placeholders.push('(?, ?)');
      args.push(this._idToString(id), JSON.stringify(doc));
    }

    try {
      const sql = `INSERT INTO "${this._tableName}" (_id, data) VALUES ${placeholders.join(', ')}`;
      await this._client.execute({ sql, args });

      return {
        acknowledged: true,
        insertedCount: docsWithIds.length,
        insertedIds,
      };
    } catch (error: any) {
      // Handle duplicate key error
      if (error.message?.includes('UNIQUE constraint failed') ||
          error.message?.includes('SQLITE_CONSTRAINT')) {
        throw new MongoServerError(
          `E11000 duplicate key error collection: ${this._db.databaseName}.${this._name}`,
          11000,
          'DuplicateKey'
        );
      }
      throw error;
    }
  }

  /**
   * Find a single document matching the filter
   *
   * @param filter - MongoDB query filter
   * @returns The matching document or null
   */
  async findOne(filter?: Filter<TSchema>): Promise<WithId<TSchema> | null> {
    await this.ensureTable();

    const cursor = this.find(filter).limit(1);
    const results = await cursor.toArray();

    return results.length > 0 ? results[0] : null;
  }

  /**
   * Find documents matching the filter
   *
   * @param filter - MongoDB query filter
   * @returns FindCursor for iterating results
   */
  find(filter?: Filter<TSchema>): FindCursor<WithId<TSchema>> {
    const normalizedFilter = filter || {};

    // Create executor function that queries the database
    const executor = async (): Promise<WithId<TSchema>[]> => {
      await this.ensureTable();

      // Build SQL query with filter
      const { sql, params } = this._buildFindQuery(normalizedFilter);

      const result = await this._client.execute({ sql, args: params });

      // Parse results back to documents
      return result.rows.map((row) => {
        const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
        // Use _id from row if not in data (stored separately in _id column)
        const docId = data._id ?? row._id;
        // Ensure _id is properly restored
        if (docId && typeof docId === 'string' && ObjectId.isValid(docId)) {
          data._id = new ObjectId(docId);
        } else {
          data._id = docId;
        }
        return data as WithId<TSchema>;
      });
    };

    return new FindCursor<WithId<TSchema>>(executor, normalizedFilter);
  }

  /**
   * Count documents matching the filter
   *
   * @param filter - MongoDB query filter
   * @returns Number of matching documents
   */
  async countDocuments(filter?: Filter<TSchema>): Promise<number> {
    await this.ensureTable();

    const { sql: whereClause, params } = this._queryTranslator.translate(filter || {});

    const result = await this._client.execute({
      sql: `SELECT COUNT(*) as count FROM "${this._tableName}" WHERE ${whereClause}`,
      args: params,
    });

    return Number(result.rows[0].count);
  }

  /**
   * Get estimated count of documents in the collection
   *
   * Uses table metadata for a fast count estimate. For an exact count,
   * use countDocuments() instead.
   *
   * @returns Estimated number of documents
   */
  async estimatedDocumentCount(): Promise<number> {
    await this.ensureTable();

    // SQLite doesn't maintain row counts in metadata like MongoDB,
    // so we fall back to COUNT(*). For large tables, consider adding
    // triggers to maintain a separate count.
    const result = await this._client.execute({
      sql: `SELECT COUNT(*) as count FROM "${this._tableName}"`,
      args: [],
    });

    return Number(result.rows[0].count);
  }

  /**
   * Get distinct values for a field across all matching documents
   *
   * @param key - The field name to get distinct values for
   * @param filter - Optional filter to limit documents
   * @returns Array of distinct values
   *
   * @example
   * // Get all unique categories
   * const categories = await collection.distinct('category');
   *
   * // Get unique categories for active items only
   * const activeCategories = await collection.distinct('category', { status: 'active' });
   */
  async distinct<TValue = any>(
    key: string,
    filter?: Filter<TSchema>
  ): Promise<TValue[]> {
    await this.ensureTable();

    const { sql: whereClause, params } = this._queryTranslator.translate(filter || {});

    // Handle _id field specially since it's stored in a column
    if (key === '_id') {
      const result = await this._client.execute({
        sql: `SELECT DISTINCT _id FROM "${this._tableName}" WHERE ${whereClause}`,
        args: params,
      });

      return result.rows.map((row) => row._id) as TValue[];
    }

    // For nested fields, use json_extract with dot notation conversion
    const jsonPath = key.replace(/\./g, '.');
    const result = await this._client.execute({
      sql: `SELECT DISTINCT json_extract(data, '$.${jsonPath}') as value FROM "${this._tableName}" WHERE ${whereClause} AND json_extract(data, '$.${jsonPath}') IS NOT NULL`,
      args: params,
    });

    // Parse JSON values if needed and filter out nulls
    return result.rows
      .map((row) => {
        const value = row.value;
        // json_extract returns strings for non-primitive values
        if (typeof value === 'string') {
          try {
            // Check if it looks like JSON (array or object)
            if ((value.startsWith('[') && value.endsWith(']')) ||
                (value.startsWith('{') && value.endsWith('}'))) {
              return JSON.parse(value);
            }
          } catch {
            // Not valid JSON, return as-is
          }
        }
        return value;
      })
      .filter((value) => value !== null) as TValue[];
  }

  /**
   * Update a single document matching the filter
   *
   * @param filter - MongoDB query filter
   * @param update - Update operations to apply
   * @returns UpdateResult with matched and modified counts
   */
  async updateOne(
    filter: Filter<TSchema>,
    update: UpdateFilter<TSchema>
  ): Promise<UpdateResult> {
    await this.ensureTable();

    // Translate filter to SQL WHERE clause
    const translatedFilter = this._queryTranslator.translate(filter);

    // Translate update operators to SQL SET expression
    const translatedUpdate = this._updateTranslator.translate(update);

    // Build UPDATE SQL with LIMIT 1
    // SQLite doesn't support LIMIT in UPDATE directly, so we use a subquery
    const sql = `
      UPDATE "${this._tableName}"
      SET data = ${translatedUpdate.sql}, _updated_at = unixepoch()
      WHERE _id IN (
        SELECT _id FROM "${this._tableName}"
        WHERE ${translatedFilter.sql}
        LIMIT 1
      )
    `;

    const result = await this._client.execute({
      sql,
      args: [...translatedUpdate.params, ...translatedFilter.params] as any[],
    });

    const modifiedCount = result.rowsAffected;

    return {
      acknowledged: true,
      matchedCount: modifiedCount,
      modifiedCount: modifiedCount,
      upsertedCount: 0,
      upsertedId: undefined,
    };
  }

  /**
   * Update multiple documents matching the filter
   *
   * @param filter - MongoDB query filter
   * @param update - Update operations to apply
   * @returns UpdateResult with matched and modified counts
   */
  async updateMany(
    filter: Filter<TSchema>,
    update: UpdateFilter<TSchema>
  ): Promise<UpdateResult> {
    await this.ensureTable();

    // Translate filter to SQL WHERE clause
    const translatedFilter = this._queryTranslator.translate(filter);

    // Translate update operators to SQL SET expression
    const translatedUpdate = this._updateTranslator.translate(update);

    // Build UPDATE SQL (updates all matching documents)
    const sql = `
      UPDATE "${this._tableName}"
      SET data = ${translatedUpdate.sql}, _updated_at = unixepoch()
      WHERE ${translatedFilter.sql}
    `;

    const result = await this._client.execute({
      sql,
      args: [...translatedUpdate.params, ...translatedFilter.params] as any[],
    });

    const modifiedCount = result.rowsAffected;

    return {
      acknowledged: true,
      matchedCount: modifiedCount,
      modifiedCount: modifiedCount,
      upsertedCount: 0,
      upsertedId: undefined,
    };
  }

  // ===========================================================================
  // Replace Operations
  // ===========================================================================

  /**
   * Replace a single document matching the filter
   *
   * @param filter - MongoDB query filter
   * @param replacement - The replacement document (must not contain update operators)
   * @param options - Options including upsert
   * @returns UpdateResult with matched/modified counts
   *
   * @example
   * // Replace a document
   * await collection.replaceOne(
   *   { name: 'Alice' },
   *   { name: 'Alice', status: 'premium', tier: 'gold' }
   * );
   */
  async replaceOne(
    filter: Filter<TSchema>,
    replacement: TSchema,
    options?: { upsert?: boolean }
  ): Promise<UpdateResult> {
    await this.ensureTable();

    // Validate: replacement must not contain update operators
    const keys = Object.keys(replacement);
    if (keys.some(k => k.startsWith('$'))) {
      throw new MongoInvalidArgumentError('Replacement document must not contain update operators');
    }

    const { sql: whereClause, params: filterParams } = this._queryTranslator.translate(filter);

    // Find the document to replace
    const findResult = await this._client.execute({
      sql: `SELECT _id FROM "${this._tableName}" WHERE ${whereClause} LIMIT 1`,
      args: filterParams,
    });

    if (findResult.rows.length === 0) {
      // Handle upsert
      if (options?.upsert) {
        const newDoc = { ...replacement } as OptionalId<TSchema>;
        const insertResult = await this.insertOne(newDoc);
        return {
          acknowledged: true,
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 1,
          upsertedId: insertResult.insertedId,
        };
      }
      return {
        acknowledged: true,
        matchedCount: 0,
        modifiedCount: 0,
        upsertedCount: 0,
        upsertedId: undefined,
      };
    }

    const row = findResult.rows[0];

    // Replace the document (preserve _id)
    const { _id: _, ...replacementWithoutId } = replacement as any;
    await this._client.execute({
      sql: `UPDATE "${this._tableName}" SET data = ?, _updated_at = unixepoch() WHERE _id = ?`,
      args: [JSON.stringify(replacementWithoutId), row._id],
    });

    return {
      acknowledged: true,
      matchedCount: 1,
      modifiedCount: 1,
      upsertedCount: 0,
      upsertedId: undefined,
    };
  }

  // ===========================================================================
  // Bulk Write Operations
  // ===========================================================================

  /**
   * Execute multiple write operations in a single call
   *
   * Supports insertOne, updateOne, updateMany, deleteOne, deleteMany, and replaceOne.
   * By default, operations are executed in order (ordered: true), and if any
   * operation fails, execution stops. Set ordered: false to continue processing
   * remaining operations even if some fail.
   *
   * @param operations - Array of write operations to execute
   * @param options - Options including ordered execution
   * @returns BulkWriteResult with aggregated counts
   *
   * @example
   * const result = await collection.bulkWrite([
   *   { insertOne: { document: { name: 'Alice', age: 25 } } },
   *   { updateOne: { filter: { name: 'Bob' }, update: { $set: { age: 30 } } } },
   *   { deleteOne: { filter: { name: 'Charlie' } } },
   * ]);
   */
  async bulkWrite(
    operations: BulkWriteOperation<TSchema>[],
    options?: BulkWriteOptions
  ): Promise<BulkWriteResult> {
    await this.ensureTable();

    const ordered = options?.ordered ?? true;
    const result: BulkWriteResult = {
      acknowledged: true,
      insertedCount: 0,
      matchedCount: 0,
      modifiedCount: 0,
      deletedCount: 0,
      upsertedCount: 0,
      insertedIds: {},
      upsertedIds: {},
    };

    const errors: Array<{ index: number; error: Error }> = [];

    for (let i = 0; i < operations.length; i++) {
      const op = operations[i];

      try {
        if ('insertOne' in op) {
          const insertResult = await this.insertOne(op.insertOne.document);
          result.insertedCount++;
          result.insertedIds[i] = insertResult.insertedId;
        } else if ('updateOne' in op) {
          const updateResult = await this.updateOne(op.updateOne.filter, op.updateOne.update);
          result.matchedCount += updateResult.matchedCount;
          result.modifiedCount += updateResult.modifiedCount;
          if (updateResult.upsertedId) {
            result.upsertedCount++;
            result.upsertedIds[i] = updateResult.upsertedId;
          }
        } else if ('updateMany' in op) {
          const updateResult = await this.updateMany(op.updateMany.filter, op.updateMany.update);
          result.matchedCount += updateResult.matchedCount;
          result.modifiedCount += updateResult.modifiedCount;
        } else if ('deleteOne' in op) {
          const deleteResult = await this.deleteOne(op.deleteOne.filter);
          result.deletedCount += deleteResult.deletedCount;
        } else if ('deleteMany' in op) {
          const deleteResult = await this.deleteMany(op.deleteMany.filter);
          result.deletedCount += deleteResult.deletedCount;
        } else if ('replaceOne' in op) {
          const replaceResult = await this.replaceOne(
            op.replaceOne.filter,
            op.replaceOne.replacement as TSchema,
            { upsert: op.replaceOne.upsert }
          );
          result.matchedCount += replaceResult.matchedCount;
          result.modifiedCount += replaceResult.modifiedCount;
          if (replaceResult.upsertedId) {
            result.upsertedCount++;
            result.upsertedIds[i] = replaceResult.upsertedId;
          }
        }
      } catch (error) {
        if (ordered) {
          throw error;
        }
        // For unordered, collect errors and continue
        errors.push({ index: i, error: error as Error });
      }
    }

    // If unordered and there were errors, throw after all operations complete
    if (!ordered && errors.length > 0) {
      const bulkError = new MongoServerError(
        `BulkWriteError: ${errors.length} write errors`,
        65, // BulkWriteError code
        'BulkWriteError'
      );
      (bulkError as any).writeErrors = errors;
      (bulkError as any).result = result;
      throw bulkError;
    }

    return result;
  }

  // ===========================================================================
  // Collection Management
  // ===========================================================================

  /**
   * Get statistics about the collection
   *
   * Returns statistics including document count, data size, average document size,
   * storage size, and index information.
   *
   * @returns CollectionStats object with collection statistics
   *
   * @example
   * const stats = await collection.stats();
   * console.log(`Documents: ${stats.count}`);
   * console.log(`Total size: ${stats.size} bytes`);
   * console.log(`Indexes: ${stats.nindexes}`);
   */
  async stats(): Promise<CollectionStats> {
    await this.ensureTable();

    // Get document count
    const count = await this.countDocuments();

    // Calculate total data size by summing JSON lengths of all documents
    const sizeResult = await this._client.execute({
      sql: `SELECT COALESCE(SUM(LENGTH(data)), 0) as totalSize FROM "${this._tableName}"`,
      args: [],
    });
    const size = Number(sizeResult.rows[0].totalSize);

    // Calculate average document size
    const avgObjSize = count > 0 ? Math.round(size / count) : 0;

    // Try to get storage size from SQLite pragmas
    // This estimates storage size for the table
    let storageSize = size;
    try {
      // Get page size and estimate pages used by this table
      const pageSizeResult = await this._client.execute({
        sql: 'SELECT * FROM pragma_page_size()',
        args: [],
      });
      const pageSize = Number(pageSizeResult.rows[0]?.page_size ?? 4096);

      // Estimate storage based on data size with overhead
      // SQLite typically has ~10-20% overhead for indexes and metadata
      storageSize = Math.max(pageSize, Math.ceil(size * 1.2 / pageSize) * pageSize);
    } catch {
      // If pragma query fails (e.g., in some libsql configurations), use data size
      storageSize = size;
    }

    // Get index information
    const indexes = await this.listIndexes();
    const nindexes = indexes.length;

    // Calculate index sizes
    // For SQLite, we estimate index size based on the number of documents
    // and the fields being indexed
    const indexSizes: { [indexName: string]: number } = {};
    let totalIndexSize = 0;

    for (const index of indexes) {
      // Estimate index size: approximately 40 bytes per entry for B-tree index
      // (8 bytes for rowid + ~32 bytes average for index key)
      const estimatedIndexSize = count * 40;
      indexSizes[index.name] = estimatedIndexSize;
      totalIndexSize += estimatedIndexSize;
    }

    return {
      ns: this.namespace,
      count,
      size,
      avgObjSize,
      storageSize,
      nindexes,
      totalIndexSize,
      indexSizes,
    };
  }

  /**
   * Drop this collection (deletes the underlying table)
   *
   * @returns true if collection existed and was dropped, false otherwise
   *
   * @example
   * await collection.drop();
   */
  async drop(): Promise<boolean> {
    return this._db.dropCollection(this._name);
  }

  /**
   * Rename this collection
   *
   * @param newName - The new collection name
   * @param options - Options including dropTarget
   * @returns The new collection
   *
   * @example
   * const newCollection = await collection.rename('newName');
   */
  async rename(
    newName: string,
    options?: { dropTarget?: boolean }
  ): Promise<Collection<TSchema>> {
    await this._db.renameCollection(this._name, newName, options);
    return this._db.collection<TSchema>(newName);
  }

  // ===========================================================================
  // Delete Operations
  // ===========================================================================

  /**
   * Delete a single document matching the filter
   *
   * Unlike MongoDB which allows deleteOne with an empty filter (deleting
   * an arbitrary document), mongolt requires a non-empty filter to prevent
   * accidental data loss. Use deleteMany({}) to delete all documents.
   *
   * @param filter - MongoDB query filter (must be non-empty)
   * @returns DeleteResult with deletedCount (0 or 1)
   * @throws {MongoInvalidArgumentError} If filter is empty
   *
   * @example
   * // Delete a document by name
   * await collection.deleteOne({ name: 'Alice' });
   *
   * // Delete by _id
   * await collection.deleteOne({ _id: someObjectId });
   */
  async deleteOne(filter: Filter<TSchema>): Promise<DeleteResult> {
    await this.ensureTable();

    // Validate filter - empty filter is not allowed for deleteOne
    if (!filter || Object.keys(filter).length === 0) {
      throw new MongoInvalidArgumentError(
        'deleteOne requires a non-empty filter. Use deleteMany({}) to delete all documents.'
      );
    }

    const { sql: whereClause, params } = this._queryTranslator.translate(filter);

    // Find one document matching the filter to get its _id
    const findResult = await this._client.execute({
      sql: `SELECT _id FROM "${this._tableName}" WHERE ${whereClause} LIMIT 1`,
      args: params,
    });

    if (findResult.rows.length === 0) {
      return { acknowledged: true, deletedCount: 0 };
    }

    // Delete the specific document by _id
    await this._deleteById(findResult.rows[0]._id as string);

    return { acknowledged: true, deletedCount: 1 };
  }

  /**
   * Delete multiple documents matching the filter
   *
   * With an empty filter {}, all documents in the collection are deleted.
   *
   * @param filter - MongoDB query filter (empty filter deletes all)
   * @returns DeleteResult with deletedCount
   *
   * @example
   * // Delete all active users
   * await collection.deleteMany({ status: 'active' });
   *
   * // Delete all documents
   * await collection.deleteMany({});
   */
  async deleteMany(filter: Filter<TSchema>): Promise<DeleteResult> {
    await this.ensureTable();

    const { sql: whereClause, params } = this._queryTranslator.translate(filter || {});

    // Count matching documents first
    const countResult = await this._client.execute({
      sql: `SELECT COUNT(*) as count FROM "${this._tableName}" WHERE ${whereClause}`,
      args: params,
    });
    const count = Number(countResult.rows[0].count);

    // Delete all matching documents
    if (count > 0) {
      await this._client.execute({
        sql: `DELETE FROM "${this._tableName}" WHERE ${whereClause}`,
        args: params,
      });
    }

    return { acknowledged: true, deletedCount: count };
  }

  /**
   * Find a document, delete it, and return the deleted document
   *
   * This is useful when you need to remove a document and also
   * get its contents in a single operation. The sort option allows
   * you to control which document gets deleted when multiple match.
   *
   * @param filter - MongoDB query filter
   * @param options - Options including projection and sort
   * @returns The deleted document (with projection applied) or null if not found
   *
   * @example
   * // Delete and return the oldest user
   * const deleted = await collection.findOneAndDelete(
   *   { status: 'inactive' },
   *   { sort: { createdAt: 1 } }
   * );
   *
   * // Delete and return only specific fields
   * const deleted = await collection.findOneAndDelete(
   *   { name: 'Alice' },
   *   { projection: { name: 1, email: 1 } }
   * );
   */
  async findOneAndDelete(
    filter: Filter<TSchema>,
    options?: FindOneAndDeleteOptions<TSchema>
  ): Promise<WithId<TSchema> | null> {
    await this.ensureTable();

    const { sql: whereClause, params } = this._queryTranslator.translate(filter || {});
    const sortClause = options?.sort ? this._buildSortClause(options.sort) : '';

    // Find the document (with optional sort)
    const findResult = await this._client.execute({
      sql: `SELECT _id, data FROM "${this._tableName}" WHERE ${whereClause} ${sortClause} LIMIT 1`,
      args: params,
    });

    if (findResult.rows.length === 0) {
      return null;
    }

    const row = findResult.rows[0];
    const doc = this._rowToDocument(row, options?.projection);

    // Delete the document
    await this._deleteById(row._id as string);

    return doc;
  }

  /**
   * Find a document, update it, and return either the original or updated document
   *
   * @param filter - Query filter to find the document
   * @param update - Update operations to apply
   * @param options - Options including projection, sort, upsert, and returnDocument
   * @returns The document (before or after update) or null if not found
   *
   * @example
   * // Update and return the updated document
   * const updated = await collection.findOneAndUpdate(
   *   { name: 'Alice' },
   *   { $set: { status: 'active' }, $inc: { loginCount: 1 } },
   *   { returnDocument: 'after' }
   * );
   *
   * // Update with upsert
   * const result = await collection.findOneAndUpdate(
   *   { name: 'NewUser' },
   *   { $set: { name: 'NewUser', createdAt: new Date() } },
   *   { upsert: true, returnDocument: 'after' }
   * );
   */
  async findOneAndUpdate(
    filter: Filter<TSchema>,
    update: UpdateFilter<TSchema>,
    options?: FindOneAndUpdateOptions<TSchema>
  ): Promise<WithId<TSchema> | null> {
    await this.ensureTable();

    const returnDocument = options?.returnDocument ?? 'before';
    const { sql: whereClause, params: filterParams } = this._queryTranslator.translate(filter || {});
    const sortClause = options?.sort ? this._buildSortClause(options.sort) : '';

    // Find the document (with optional sort)
    const findResult = await this._client.execute({
      sql: `SELECT _id, data FROM "${this._tableName}" WHERE ${whereClause} ${sortClause} LIMIT 1`,
      args: filterParams,
    });

    if (findResult.rows.length === 0) {
      // Handle upsert
      if (options?.upsert) {
        const newDoc = this._buildUpsertDocument(filter, update);
        const insertResult = await this.insertOne(newDoc as OptionalId<TSchema>);
        if (returnDocument === 'after') {
          return await this.findOne({ _id: insertResult.insertedId } as Filter<TSchema>);
        }
        return null; // 'before' returns null for upsert with no existing doc
      }
      return null;
    }

    const row = findResult.rows[0];
    const originalDoc = this._rowToDocument(row, options?.projection);

    // Apply update
    const { sql: updateSql, params: updateParams } = this._updateTranslator.translate(update);
    await this._client.execute({
      sql: `UPDATE "${this._tableName}" SET data = ${updateSql}, _updated_at = unixepoch() WHERE _id = ?`,
      args: [...updateParams, row._id],
    });

    if (returnDocument === 'after') {
      // Fetch and return the updated document
      const updatedResult = await this._client.execute({
        sql: `SELECT _id, data FROM "${this._tableName}" WHERE _id = ?`,
        args: [row._id],
      });
      return this._rowToDocument(updatedResult.rows[0], options?.projection);
    }

    return originalDoc;
  }

  /**
   * Find a document, replace it, and return either the original or replaced document
   *
   * @param filter - Query filter to find the document
   * @param replacement - The replacement document (without update operators)
   * @param options - Options including projection, sort, upsert, and returnDocument
   * @returns The document (before or after replace) or null if not found
   *
   * @example
   * // Replace and return the new document
   * const replaced = await collection.findOneAndReplace(
   *   { name: 'Alice' },
   *   { name: 'Alice', status: 'premium', tier: 'gold' },
   *   { returnDocument: 'after' }
   * );
   */
  async findOneAndReplace(
    filter: Filter<TSchema>,
    replacement: TSchema,
    options?: FindOneAndReplaceOptions<TSchema>
  ): Promise<WithId<TSchema> | null> {
    await this.ensureTable();

    // Validate: replacement must not contain update operators
    const keys = Object.keys(replacement);
    if (keys.some(k => k.startsWith('$'))) {
      throw new MongoInvalidArgumentError('Replacement document must not contain update operators');
    }

    const returnDocument = options?.returnDocument ?? 'before';
    const { sql: whereClause, params: filterParams } = this._queryTranslator.translate(filter || {});
    const sortClause = options?.sort ? this._buildSortClause(options.sort) : '';

    // Find the document (with optional sort)
    const findResult = await this._client.execute({
      sql: `SELECT _id, data FROM "${this._tableName}" WHERE ${whereClause} ${sortClause} LIMIT 1`,
      args: filterParams,
    });

    if (findResult.rows.length === 0) {
      // Handle upsert
      if (options?.upsert) {
        const newDoc = { ...replacement } as OptionalId<TSchema>;
        const insertResult = await this.insertOne(newDoc);
        if (returnDocument === 'after') {
          return await this.findOne({ _id: insertResult.insertedId } as Filter<TSchema>);
        }
        return null;
      }
      return null;
    }

    const row = findResult.rows[0];
    const originalDoc = this._rowToDocument(row, options?.projection);

    // Replace the document (preserve _id)
    const { _id: _, ...replacementWithoutId } = replacement as any;
    await this._client.execute({
      sql: `UPDATE "${this._tableName}" SET data = ?, _updated_at = unixepoch() WHERE _id = ?`,
      args: [JSON.stringify(replacementWithoutId), row._id],
    });

    if (returnDocument === 'after') {
      // Fetch and return the replaced document
      const replacedResult = await this._client.execute({
        sql: `SELECT _id, data FROM "${this._tableName}" WHERE _id = ?`,
        args: [row._id],
      });
      return this._rowToDocument(replacedResult.rows[0], options?.projection);
    }

    return originalDoc;
  }

  /**
   * Build a document for upsert from filter and update
   * @internal
   */
  private _buildUpsertDocument(filter: Filter<TSchema>, update: UpdateFilter<TSchema>): Document {
    const doc: Document = {};

    // Extract equality conditions from filter
    for (const [key, value] of Object.entries(filter)) {
      if (!key.startsWith('$') && typeof value !== 'object') {
        doc[key] = value;
      } else if (!key.startsWith('$') && value !== null && typeof value === 'object') {
        // Handle { field: { $eq: value } }
        if ('$eq' in value) {
          doc[key] = (value as any).$eq;
        }
      }
    }

    // Apply $set values
    if (update.$set) {
      Object.assign(doc, update.$set);
    }

    // Apply $setOnInsert values (only on upsert)
    if ((update as any).$setOnInsert) {
      Object.assign(doc, (update as any).$setOnInsert);
    }

    return doc;
  }

  /**
   * Delete a document by its _id
   * @internal
   */
  private async _deleteById(id: string): Promise<void> {
    await this._client.execute({
      sql: `DELETE FROM "${this._tableName}" WHERE _id = ?`,
      args: [id],
    });
  }

  /**
   * Build SQL query from MongoDB filter
   */
  private _buildFindQuery(filter: Filter<TSchema>): { sql: string; params: unknown[] } {
    const baseQuery = `SELECT _id, data FROM "${this._tableName}"`;

    // Check if filter is empty
    const filterKeys = Object.keys(filter);
    if (filterKeys.length === 0) {
      return { sql: baseQuery, params: [] };
    }

    // Use QueryTranslator for filter translation
    const translated = this._queryTranslator.translate(filter);

    if (translated.sql && translated.sql !== '1 = 1') {
      return { sql: `${baseQuery} WHERE ${translated.sql}`, params: translated.params };
    }

    return { sql: baseQuery, params: [] };
  }

  /**
   * Convert a database row to a document with projection support
   */
  private _rowToDocument(
    row: any,
    projection?: { [key: string]: 0 | 1 } | null
  ): WithId<TSchema> {
    const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;

    // If data already has _id, use it; otherwise use the row's _id
    const docId = data._id ?? row._id;

    // Remove _id from data to avoid duplication
    const { _id: _, ...restData } = data;

    // Apply projection if provided
    if (projection && Object.keys(projection).length > 0) {
      const isInclusion = Object.values(projection).some(v => v === 1);

      if (isInclusion) {
        // Inclusion mode: only include specified fields
        const projectedData: any = {};
        for (const [key, value] of Object.entries(projection)) {
          if (value === 1 && key in restData) {
            projectedData[key] = restData[key];
          }
        }
        // _id is always included unless explicitly excluded
        if (projection._id !== 0) {
          projectedData._id = docId;
        }
        return projectedData as WithId<TSchema>;
      } else {
        // Exclusion mode: exclude specified fields
        const projectedData: any = { ...restData };
        for (const [key, value] of Object.entries(projection)) {
          if (value === 0 && key !== '_id') {
            delete projectedData[key];
          }
        }
        // Only exclude _id if explicitly set to 0
        if (projection._id !== 0) {
          projectedData._id = docId;
        }
        return projectedData as WithId<TSchema>;
      }
    }

    return {
      _id: docId,
      ...restData,
    } as WithId<TSchema>;
  }

  /**
   * Build a SQL ORDER BY clause from a sort specification
   */
  private _buildSortClause(sort: Sort<TSchema>): string {
    const parts: string[] = [];

    for (const [field, direction] of Object.entries(sort)) {
      const dir = direction === -1 ? 'DESC' : 'ASC';
      if (field === '_id') {
        parts.push(`_id ${dir}`);
      } else {
        parts.push(`json_extract(data, '$.${field}') ${dir}`);
      }
    }

    return parts.length > 0 ? `ORDER BY ${parts.join(', ')}` : '';
  }

  // ===========================================================================
  // Index Management Methods
  // ===========================================================================

  /**
   * Create an index on the collection
   *
   * @param indexSpec - The index specification (e.g., `{ email: 1 }` for ascending)
   * @param options - Optional index creation options
   * @returns The name of the created index
   *
   * @example
   * // Create a simple ascending index
   * await collection.createIndex({ email: 1 });
   *
   * // Create a unique index
   * await collection.createIndex({ email: 1 }, { unique: true });
   *
   * // Create a compound index
   * await collection.createIndex({ lastName: 1, firstName: 1 });
   *
   * // Create an index with a custom name
   * await collection.createIndex({ email: 1 }, { name: 'email_idx' });
   */
  async createIndex(
    indexSpec: IndexSpecification,
    options?: CreateIndexOptions
  ): Promise<string> {
    await this.ensureTable();
    return this._indexManager.create(indexSpec, options);
  }

  /**
   * Create multiple indexes on the collection
   *
   * @param indexDescriptions - Array of index descriptions
   * @returns Array of created index names
   *
   * @example
   * const names = await collection.createIndexes([
   *   { key: { email: 1 }, unique: true },
   *   { key: { name: 1 } },
   *   { key: { age: -1 }, name: 'age_desc' },
   * ]);
   */
  async createIndexes(indexDescriptions: IndexDescription[]): Promise<string[]> {
    await this.ensureTable();
    return this._indexManager.createMany(indexDescriptions);
  }

  /**
   * Drop an index from the collection by name
   *
   * @param indexName - The name of the index to drop
   * @throws MongoServerError if the index doesn't exist or is the _id index
   *
   * @example
   * await collection.dropIndex('email_1');
   */
  async dropIndex(indexName: string): Promise<void> {
    await this.ensureTable();
    return this._indexManager.drop(indexName);
  }

  /**
   * Drop all indexes from the collection except the default _id index
   *
   * @example
   * await collection.dropIndexes();
   */
  async dropIndexes(): Promise<void> {
    await this.ensureTable();
    return this._indexManager.dropAll();
  }

  /**
   * List all indexes on the collection
   *
   * Returns an array of index information objects, including the default _id index.
   *
   * @returns Array of IndexInfo objects
   *
   * @example
   * const indexes = await collection.listIndexes();
   * for (const idx of indexes) {
   *   console.log(`${idx.name}: ${JSON.stringify(idx.key)}`);
   * }
   */
  async listIndexes(): Promise<IndexInfo[]> {
    await this.ensureTable();
    return this._indexManager.list();
  }

  /**
   * Check if an index exists on the collection
   *
   * @param indexName - The name of the index to check
   * @returns true if the index exists, false otherwise
   *
   * @example
   * if (await collection.indexExists('email_1')) {
   *   console.log('Email index exists');
   * }
   */
  async indexExists(indexName: string): Promise<boolean> {
    await this.ensureTable();
    return this._indexManager.exists(indexName);
  }

  // ===========================================================================
  // Private Helper Methods
  // ===========================================================================

  /**
   * Ensure document has an _id, generating one if needed
   */
  private _ensureId(doc: OptionalId<TSchema>): WithId<TSchema> {
    if (doc._id !== undefined && doc._id !== null) {
      return doc as WithId<TSchema>;
    }

    return {
      _id: new ObjectId(),
      ...doc,
    } as WithId<TSchema>;
  }

  /**
   * Convert _id to string for storage
   */
  private _idToString(id: ObjectId | string): string {
    if (id instanceof ObjectId) {
      return id.toHexString();
    }
    return String(id);
  }
}
