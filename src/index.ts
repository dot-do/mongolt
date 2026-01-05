/**
 * Mongolt - MongoDB-compatible driver for SQLite/libsql
 *
 * Drop-in replacement for MongoDB Node.js driver with SQLite backend.
 * Supports vector search via libsql.
 */

// Client exports
export { MongoClient } from './client/MongoClient';
export type { MongoClientOptions, ClientSession } from './client/types';

// Database exports
export { Db } from './db/Db';
export type {
  CreateCollectionOptions,
  ListCollectionsOptions as DbListCollectionsOptions,
  RenameCollectionOptions,
  DbStats,
  DropDatabaseResult,
  Admin,
} from './db/types';

// Collection exports
export { Collection } from './collection/Collection';

// Cursor exports
export { AbstractCursor, type QueryExecutor } from './cursor/AbstractCursor';
export { FindCursor, type SortSpec, type ProjectionSpec } from './cursor/FindCursor';
export { AggregationCursor } from './cursor/AggregationCursor';
export {
  ListCollectionsCursor,
  type CollectionInfo,
  type ListCollectionsOptions,
} from './cursor/ListCollectionsCursor';

// BSON exports
export {
  ObjectId,
  Binary,
  UUID,
  Long,
  Decimal128,
  Timestamp,
  MinKey,
  MaxKey,
  BSONRegExp,
  EJSON,
} from './bson';

// Error exports
export {
  MongoError,
  MongoServerError,
  MongoDriverError,
  MongoNetworkError,
  MongoInvalidArgumentError,
} from './errors/MongoError';

// Index exports
export { IndexManager } from './indexes';

// Update exports (for advanced usage)
export { UpdateTranslator } from './update/UpdateTranslator';
export type { TranslatedUpdate } from './update/UpdateTranslator';

// Aggregation exports (for advanced usage)
export { PipelineExecutor, DocumentMatcher } from './aggregation';

// Type exports
export type {
  Document,
  Filter,
  UpdateFilter,
  FindOptions,
  InsertOneResult,
  InsertManyResult,
  UpdateResult,
  DeleteResult,
  WithId,
  OptionalId,
  IndexSpecification,
  CreateIndexOptions,
  IndexInfo,
  IndexDescription,
  AggregationStage,
} from './types';
