/**
 * Database-related types and interfaces
 */

import type { Document } from '../types';

/** Options for creating a collection */
export interface CreateCollectionOptions {
  /** Whether the collection is capped (not supported in SQLite) */
  capped?: boolean;
  /** Max size in bytes for capped collection (not supported) */
  size?: number;
  /** Max number of documents for capped collection (not supported) */
  max?: number;
  /** Validator for documents (limited support) */
  validator?: Document;
  /** Validation level: 'off', 'strict', 'moderate' */
  validationLevel?: 'off' | 'strict' | 'moderate';
  /** Validation action: 'error', 'warn' */
  validationAction?: 'error' | 'warn';
  /** Write concern (ignored in SQLite) */
  writeConcern?: Document;
  /** Collation options (limited support) */
  collation?: Document;
}

/** Options for listing collections */
export interface ListCollectionsOptions {
  /** Batch size for cursor */
  batchSize?: number;
  /** Only return collection names */
  nameOnly?: boolean;
}

/** Options for renaming a collection */
export interface RenameCollectionOptions {
  /** Drop target collection if it exists */
  dropTarget?: boolean;
}

/** Database statistics */
export interface DbStats {
  /** Database name */
  db: string;
  /** Number of collections */
  collections: number;
  /** Number of views (always 0 in mongolt) */
  views: number;
  /** Number of objects/documents across all collections */
  objects: number;
  /** Average object size in bytes */
  avgObjSize: number;
  /** Total data size in bytes */
  dataSize: number;
  /** Storage size in bytes */
  storageSize: number;
  /** Number of indexes */
  indexes: number;
  /** Total index size in bytes */
  indexSize: number;
  /** Total size (data + index) */
  totalSize: number;
  /** Scale factor (default 1) */
  scaleFactor: number;
  /** File system size (SQLite specific) */
  fsUsedSize?: number;
  /** File system total size */
  fsTotalSize?: number;
  /** Success indicator */
  ok: 1 | 0;
}

/** Result from dropDatabase command */
export interface DropDatabaseResult {
  /** Name of dropped database */
  dropped: string;
  /** Success indicator */
  ok: 1 | 0;
}

/** Admin database interface */
export interface Admin {
  /** Database name (always 'admin') */
  databaseName: string;
  /** Server status */
  serverStatus(): Promise<Document>;
  /** List databases */
  listDatabases(): Promise<{ databases: Array<{ name: string; sizeOnDisk: number; empty: boolean }> }>;
  /** Ping server */
  ping(): Promise<Document>;
}
