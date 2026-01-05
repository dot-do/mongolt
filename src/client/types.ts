/**
 * MongoClient types and interfaces
 */

/**
 * Options for MongoClient constructor
 */
export interface MongoClientOptions {
  /** Auth token for libsql remote connections (Turso) */
  authToken?: string;

  /** Encryption key for encrypted database */
  encryptionKey?: string;

  /** Sync URL for embedded replica (libsql) */
  syncUrl?: string;

  /** Sync interval in seconds for embedded replica */
  syncInterval?: number;
}

/**
 * ClientSession interface for transaction support
 * Currently a stub - full transaction support TBD
 */
export interface ClientSession {
  /** Start a new transaction */
  startTransaction(): void;

  /** Commit the current transaction */
  commitTransaction(): Promise<void>;

  /** Abort the current transaction */
  abortTransaction(): Promise<void>;

  /** End the session */
  endSession(): Promise<void>;

  /** Whether the session has an active transaction */
  inTransaction(): boolean;
}

/**
 * Parsed connection info from URI
 */
export interface ConnectionInfo {
  /** Type of connection: memory, file, or remote */
  type: 'memory' | 'file' | 'remote';

  /** File path for file-based databases */
  path?: string;

  /** URL for remote libsql connections */
  url?: string;
}
