/**
 * MongoClient - MongoDB-compatible client for SQLite/libsql
 *
 * Provides a MongoDB-compatible API over SQLite/libsql databases.
 * Supports both local (file/memory) and remote (Turso) backends.
 *
 * @example
 * ```typescript
 * // In-memory database
 * const client = await MongoClient.connect('mongolt:memory:');
 *
 * // Local file
 * const client = await MongoClient.connect('mongolt:file:./data.db');
 *
 * // Remote Turso database
 * const client = await MongoClient.connect('libsql://my-db.turso.io', {
 *   authToken: 'your-token'
 * });
 *
 * const db = client.db('myapp');
 * const users = db.collection('users');
 * ```
 *
 * Supported connection string formats:
 * - `mongolt:memory:` - in-memory SQLite
 * - `mongolt:file:./path.db` - local file
 * - `mongolt://path/to/file.db` - file URL
 * - `libsql://host` - remote libsql (Turso)
 *
 * @module
 */

import { createClient, type Client as LibsqlClient, type Config } from '@libsql/client';
import { Db } from '../db/Db';
import { MongoDriverError, MongoInvalidArgumentError, MongoNetworkError } from '../errors/MongoError';
import type { MongoClientOptions, ClientSession, ConnectionInfo } from './types';

/**
 * Invalid characters for MongoDB database names
 * @see https://www.mongodb.com/docs/manual/reference/limits/#naming-restrictions
 */
const INVALID_DB_NAME_CHARS = /[/\\."$]/;

/** Default database name when none specified */
const DEFAULT_DATABASE = 'test';

/**
 * MongoClient provides MongoDB-compatible API over SQLite/libsql
 */
export class MongoClient {
  private readonly _uri: string;
  private readonly _options: MongoClientOptions;
  private _client: LibsqlClient | null = null;
  private _connected: boolean = false;
  private _closed: boolean = false;
  private readonly _databases: Map<string, Db> = new Map();
  private readonly _connectionInfo: ConnectionInfo;

  /**
   * Create a new MongoClient instance
   * @param uri - Connection string
   * @param options - Client options
   */
  constructor(uri: string, options: MongoClientOptions = {}) {
    // Validate URI
    if (!uri || typeof uri !== 'string') {
      throw new MongoInvalidArgumentError('URI must be a non-empty string');
    }

    // Parse and validate the URI
    this._connectionInfo = MongoClient._parseUri(uri);
    this._uri = uri;
    this._options = options;
  }

  /**
   * Parse connection URI and return connection info
   */
  private static _parseUri(uri: string): ConnectionInfo {
    const lowerUri = uri.toLowerCase();

    // mongolt:memory: format
    if (lowerUri.startsWith('mongolt:memory:')) {
      return { type: 'memory' };
    }

    // mongolt:file: format
    if (lowerUri.startsWith('mongolt:file:')) {
      const path = uri.slice('mongolt:file:'.length);
      if (!path) {
        throw new MongoInvalidArgumentError('File path is required for mongolt:file: URI');
      }
      return { type: 'file', path };
    }

    // mongolt:// URL format (file)
    if (lowerUri.startsWith('mongolt://')) {
      const path = uri.slice('mongolt://'.length);
      if (!path) {
        throw new MongoInvalidArgumentError('File path is required for mongolt:// URI');
      }
      return { type: 'file', path };
    }

    // libsql:// remote format
    if (lowerUri.startsWith('libsql://')) {
      return { type: 'remote', url: uri };
    }

    throw new MongoInvalidArgumentError(
      `Invalid connection string: ${uri}. Supported formats: mongolt:memory:, mongolt:file:<path>, mongolt://<path>, libsql://<host>`
    );
  }

  /**
   * Whether the client is currently connected
   */
  get isConnected(): boolean {
    return this._connected && !this._closed;
  }

  /**
   * Connect to the database
   * @returns The MongoClient instance
   */
  async connect(): Promise<MongoClient> {
    // If already connected, return this
    if (this._connected && !this._closed) {
      return this;
    }

    // If closed, we need to reconnect
    if (this._closed) {
      this._closed = false;
      this._databases.clear();
    }

    try {
      const config = this._buildConfig();
      this._client = createClient(config);

      // Test the connection with a simple query
      await this._client.execute('SELECT 1');

      this._connected = true;
      return this;
    } catch (error) {
      this._connected = false;
      if (error instanceof Error) {
        // Wrap in MongoNetworkError for remote connections
        if (this._connectionInfo.type === 'remote') {
          throw new MongoNetworkError(`Failed to connect to ${this._uri}: ${error.message}`);
        }
        // Re-throw the original error for local connections
        throw new MongoDriverError(`Failed to connect: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Build libsql client configuration from our connection info
   */
  private _buildConfig(): Config {
    const { type, path, url } = this._connectionInfo;

    switch (type) {
      case 'memory':
        return { url: ':memory:' };

      case 'file':
        // Build config for file-based database
        const config: Config = { url: `file:${path}` };

        if (this._options.encryptionKey) {
          config.encryptionKey = this._options.encryptionKey;
        }

        // If syncUrl is provided, this is an embedded replica
        if (this._options.syncUrl) {
          config.syncUrl = this._options.syncUrl;
          if (this._options.authToken) {
            config.authToken = this._options.authToken;
          }
          if (this._options.syncInterval) {
            config.syncInterval = this._options.syncInterval;
          }
        }

        return config;

      case 'remote':
        return {
          url: url!,
          authToken: this._options.authToken,
        };

      default:
        throw new MongoDriverError(`Unknown connection type: ${type}`);
    }
  }

  /**
   * Close the connection
   */
  async close(): Promise<void> {
    if (this._client) {
      this._client.close();
      this._client = null;
    }
    this._connected = false;
    this._closed = true;
    this._databases.clear();
  }

  /**
   * Ensure the client is connected, throwing if not
   * @throws {MongoDriverError} If not connected
   */
  private _ensureConnected(): void {
    if (!this._connected || this._closed) {
      throw new MongoDriverError('Client must be connected before performing this operation');
    }
  }

  /**
   * Get a database reference
   * @param name - Database name (defaults to 'test')
   * @returns A Db instance for the specified database
   * @throws {MongoDriverError} If the client is not connected
   * @throws {MongoInvalidArgumentError} If the database name is invalid
   */
  db(name?: string): Db {
    this._ensureConnected();

    // Default to 'test' database (MongoDB default)
    const dbName = name ?? DEFAULT_DATABASE;

    // Validate database name
    if (!dbName || dbName.length === 0) {
      throw new MongoInvalidArgumentError('Database name cannot be empty');
    }

    if (INVALID_DB_NAME_CHARS.test(dbName)) {
      throw new MongoInvalidArgumentError(
        `Database name "${dbName}" contains invalid characters. Cannot contain: / \\ . " $`
      );
    }

    // Return cached instance if exists
    const existing = this._databases.get(dbName);
    if (existing) {
      return existing;
    }

    // Create new Db instance (passing MongoClient, name, and libsqlClient)
    const db = new Db(this, dbName, this._client!);
    this._databases.set(dbName, db);
    return db;
  }

  /**
   * Start a new session for transaction support
   *
   * Note: This is currently a stub implementation.
   * Full transaction support will be added in a future release.
   *
   * @returns A new ClientSession instance
   * @throws {MongoDriverError} If the client is not connected
   */
  startSession(): ClientSession {
    this._ensureConnected();
    return new ClientSessionImpl(this._client!);
  }

  /**
   * Static convenience method to connect
   * @param uri - Connection string
   * @param options - Client options
   */
  static async connect(uri: string, options?: MongoClientOptions): Promise<MongoClient> {
    const client = new MongoClient(uri, options);
    return client.connect();
  }

  /**
   * Get the underlying libsql client
   * @internal
   */
  get libsqlClient(): LibsqlClient | null {
    return this._client;
  }
}

/**
 * ClientSession implementation (stub for now)
 * Full transaction support will be implemented later
 */
class ClientSessionImpl implements ClientSession {
  private _inTransaction: boolean = false;
  private _client: LibsqlClient;

  constructor(client: LibsqlClient) {
    this._client = client;
  }

  startTransaction(): void {
    this._inTransaction = true;
    // TODO: Actually start a transaction in libsql
  }

  async commitTransaction(): Promise<void> {
    if (!this._inTransaction) {
      throw new MongoDriverError('No transaction in progress');
    }
    this._inTransaction = false;
    // TODO: Actually commit the transaction
  }

  async abortTransaction(): Promise<void> {
    if (!this._inTransaction) {
      throw new MongoDriverError('No transaction in progress');
    }
    this._inTransaction = false;
    // TODO: Actually abort the transaction
  }

  async endSession(): Promise<void> {
    if (this._inTransaction) {
      await this.abortTransaction();
    }
    // Clean up session resources
  }

  inTransaction(): boolean {
    return this._inTransaction;
  }
}
