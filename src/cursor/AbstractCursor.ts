/**
 * AbstractCursor - Base class for cursor implementations
 *
 * Provides shared logic for FindCursor and AggregationCursor:
 * - Execution state management
 * - Iteration state (currentIndex, results)
 * - Common cursor methods (toArray, next, hasNext, forEach)
 * - Async iteration support
 */

import type { Document } from '../types';
import { MongoDriverError } from '../errors/MongoError';

/** Type for query executor function */
export type QueryExecutor<T> = () => Promise<T[]>;

/**
 * Abstract base class for MongoDB-style cursors
 * @template T - The document type this cursor yields
 */
export abstract class AbstractCursor<T extends Document = Document>
  implements AsyncIterable<T>
{
  /** Whether the query has been executed */
  protected executed: boolean = false;

  /** Cached query results after execution */
  protected results: T[] | null = null;

  /** Current position in the results array */
  protected currentIndex: number = 0;

  /** The query executor function */
  protected executor: QueryExecutor<T>;

  /** Whether the cursor has been closed */
  protected _closed: boolean = false;

  constructor(executor: QueryExecutor<T>) {
    this.executor = executor;
  }

  /**
   * Returns whether the cursor is closed
   */
  get closed(): boolean {
    return this._closed;
  }

  /**
   * Execute the query if not already executed
   * Subclasses can override to modify results (e.g., apply sort, limit, skip)
   */
  protected async execute(): Promise<T[]> {
    if (!this.executed) {
      this.results = await this.executor();
      this.executed = true;
    }
    return this.results!;
  }

  /**
   * Throws an error if query modifiers are called after execution
   */
  protected assertNotExecuted(): void {
    if (this.executed) {
      throw new MongoDriverError(
        'Cursor has already been executed. Cannot modify query options after execution.'
      );
    }
  }

  /**
   * Returns all documents matching the query as an array
   */
  async toArray(): Promise<T[]> {
    const results = await this.execute();
    // After toArray, cursor is positioned at the end
    this.currentIndex = results.length;
    return results;
  }

  /**
   * Returns the next document in the cursor
   * @returns The next document or null if cursor is exhausted
   */
  async next(): Promise<T | null> {
    const results = await this.execute();
    if (this.currentIndex >= results.length) {
      return null;
    }
    const doc = results[this.currentIndex++];
    return doc !== undefined ? doc : null;
  }

  /**
   * Checks if there are more documents in the cursor
   * @returns true if there are more documents, false otherwise
   */
  async hasNext(): Promise<boolean> {
    const results = await this.execute();
    return this.currentIndex < results.length;
  }

  /**
   * Iterates over each document in the cursor
   * @param callback - Function called for each document
   */
  async forEach(callback: (doc: T, index: number) => void): Promise<void> {
    const results = await this.execute();
    for (let i = 0; i < results.length; i++) {
      const doc = results[i];
      if (doc !== undefined) {
        callback(doc, i);
      }
    }
    this.currentIndex = results.length;
  }

  /**
   * Returns the count of documents
   * Does not affect cursor position (resets to 0 if not yet iterated)
   */
  async count(): Promise<number> {
    const results = await this.execute();
    return results.length;
  }

  /**
   * Async iterator implementation
   */
  async *[Symbol.asyncIterator](): AsyncIterator<T> {
    this.assertNotClosed();
    const results = await this.execute();
    for (let i = this.currentIndex; i < results.length; i++) {
      this.currentIndex = i + 1;
      yield results[i];
    }
  }

  /**
   * Close the cursor, freeing resources
   */
  async close(): Promise<void> {
    this._closed = true;
    this.results = null;
  }

  /**
   * Rewind the cursor to the beginning
   * Note: Unlike MongoDB, this keeps the executed results cached
   */
  rewind(): void {
    this.assertNotClosed();
    this.currentIndex = 0;
  }

  /**
   * Try to get the next document, returning null if none available
   * Same as next() but more explicit about semantics
   */
  async tryNext(): Promise<T | null> {
    return this.next();
  }

  /**
   * Map each document through a transform function
   * @param transform - Function to transform each document
   * @returns New cursor with transformed documents
   */
  map<U extends Document>(transform: (doc: T) => U): TransformedCursor<U> {
    this.assertNotExecuted();
    // Capture 'this' to call execute() which applies sort/limit/skip
    const parentCursor = this;
    const mappedExecutor = async (): Promise<U[]> => {
      const results = await parentCursor.execute();
      return results.map(transform);
    };
    // Return a simple wrapper cursor
    return new TransformedCursor<U>(mappedExecutor);
  }

  /**
   * Filter documents through a predicate function (client-side filtering)
   * @param predicate - Function to test each document
   * @returns New cursor with filtered documents
   */
  filter(predicate: (doc: T) => boolean): TransformedCursor<T> {
    this.assertNotExecuted();
    // Capture 'this' to call execute() which applies sort/limit/skip
    const parentCursor = this;
    const filteredExecutor = async (): Promise<T[]> => {
      const results = await parentCursor.execute();
      return results.filter(predicate);
    };
    return new TransformedCursor<T>(filteredExecutor);
  }

  /**
   * Reduce documents to a single value
   * @param reducer - Function to reduce documents
   * @param initialValue - Initial value for the accumulator
   * @returns The reduced value
   */
  async reduce<U>(
    reducer: (accumulator: U, doc: T, index: number) => U,
    initialValue: U
  ): Promise<U> {
    const results = await this.execute();
    return results.reduce(reducer, initialValue);
  }

  /**
   * Map each document and flatten the results
   * @param transform - Function to transform each document into an array
   * @returns New cursor with flattened results
   */
  flatMap<U extends Document>(transform: (doc: T) => U[]): TransformedCursor<U> {
    this.assertNotExecuted();
    // Capture 'this' to call execute() which applies sort/limit/skip
    const parentCursor = this;
    const flatMappedExecutor = async (): Promise<U[]> => {
      const results = await parentCursor.execute();
      return results.flatMap(transform);
    };
    return new TransformedCursor<U>(flatMappedExecutor);
  }

  /**
   * Throws an error if cursor is closed
   */
  protected assertNotClosed(): void {
    if (this._closed) {
      throw new MongoDriverError('Cursor is closed');
    }
  }
}

/**
 * Cursor wrapper for transformed results (map, filter, flatMap)
 * This is a concrete implementation that can be instantiated
 */
export class TransformedCursor<T extends Document> extends AbstractCursor<T> {
  constructor(executor: QueryExecutor<T>) {
    super(executor);
  }
}
