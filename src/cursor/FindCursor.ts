/**
 * FindCursor - MongoDB-compatible cursor for find() operations
 *
 * Supports:
 * - Query modifiers: limit(), skip(), sort(), project()
 * - Execution methods: toArray(), next(), hasNext(), forEach(), count()
 * - Async iteration: for await...of
 */

import type { Document } from '../types';
import { AbstractCursor, type QueryExecutor } from './AbstractCursor';

/** Sort specification type */
export type SortSpec = { [key: string]: 1 | -1 };

/** Projection specification type */
export type ProjectionSpec = { [key: string]: 0 | 1 };

/**
 * FindCursor for iterating over find() query results
 * @template T - The document type this cursor yields
 */
export class FindCursor<T extends Document = Document> extends AbstractCursor<T> {
  /** The filter criteria for this query */
  private _filter: Document;

  /** Limit value (undefined = no limit) */
  private _limit?: number;

  /** Skip value (undefined = no skip) */
  private _skip?: number;

  /** Sort specification */
  private _sort?: SortSpec;

  /** Projection specification */
  private _projection?: ProjectionSpec;

  /**
   * Create a new FindCursor
   * @param executor - Function that executes the query and returns results
   * @param filter - The filter criteria for this query
   */
  constructor(executor: QueryExecutor<T>, filter: Document = {}) {
    super(executor);
    this._filter = filter;
  }

  /**
   * Execute the query and apply cursor options
   * @returns Processed results with sort, skip, limit, and projection applied
   */
  protected async execute(): Promise<T[]> {
    if (!this.executed) {
      let results = await this.executor();

      // Apply sort
      if (this._sort) {
        results = this.applySort(results, this._sort);
      }

      // Apply skip
      if (this._skip !== undefined && this._skip > 0) {
        results = results.slice(this._skip);
      }

      // Apply limit
      if (this._limit !== undefined) {
        results = results.slice(0, this._limit);
      }

      // Apply projection
      if (this._projection) {
        results = this.applyProjection(results, this._projection);
      }

      this.results = results;
      this.executed = true;
    }
    return this.results!;
  }

  /**
   * Apply sort to results
   */
  private applySort(results: T[], sort: SortSpec): T[] {
    const sortEntries = Object.entries(sort);

    return [...results].sort((a, b) => {
      for (const [field, direction] of sortEntries) {
        const aVal = this.getNestedValue(a, field);
        const bVal = this.getNestedValue(b, field);

        if (aVal < bVal) return -1 * direction;
        if (aVal > bVal) return 1 * direction;
      }
      return 0;
    });
  }

  /**
   * Get nested value from document using dot notation
   */
  private getNestedValue(doc: Document, path: string): any {
    const parts = path.split('.');
    let value: any = doc;
    for (const part of parts) {
      if (value === undefined || value === null) return undefined;
      value = value[part];
    }
    return value;
  }

  /**
   * Apply projection to results
   */
  private applyProjection(results: T[], projection: ProjectionSpec): T[] {
    const projectionEntries = Object.entries(projection);

    // Determine if this is inclusion or exclusion mode
    // Check for non-_id fields to determine mode
    const nonIdEntries = projectionEntries.filter(([key]) => key !== '_id');
    const isInclusion = nonIdEntries.length === 0 || nonIdEntries.some(([, val]) => val === 1);
    const isExclusion = nonIdEntries.some(([, val]) => val === 0);

    // Handle _id separately
    const includeId = projection._id !== 0;

    return results.map((doc) => {
      const projected: Document = {};

      if (isInclusion && !isExclusion) {
        // Inclusion mode: only include specified fields
        if (includeId && doc._id !== undefined) {
          projected._id = doc._id;
        }
        for (const [field, include] of projectionEntries) {
          if (field !== '_id' && include === 1 && doc[field] !== undefined) {
            projected[field] = doc[field];
          }
        }
      } else {
        // Exclusion mode: include all except specified fields
        for (const key of Object.keys(doc)) {
          if (key === '_id') {
            if (includeId) {
              projected._id = doc._id;
            }
          } else {
            const exclude = projection[key] === 0;
            if (!exclude) {
              projected[key] = doc[key];
            }
          }
        }
      }

      return projected as T;
    });
  }

  /**
   * Sets the limit for the cursor
   * @param value - Maximum number of documents to return
   * @returns this for chaining
   */
  limit(value: number): this {
    this.assertNotExecuted();
    this._limit = value;
    return this;
  }

  /**
   * Sets the skip for the cursor
   * @param value - Number of documents to skip
   * @returns this for chaining
   */
  skip(value: number): this {
    this.assertNotExecuted();
    this._skip = value;
    return this;
  }

  /**
   * Sets the sort order for the cursor
   * @param spec - Sort specification { field: 1 | -1 }
   * @returns this for chaining
   */
  sort(spec: SortSpec): this {
    this.assertNotExecuted();
    this._sort = spec;
    return this;
  }

  /**
   * Sets the projection for the cursor
   * @param spec - Projection specification { field: 0 | 1 }
   * @returns this for chaining
   */
  project(spec: ProjectionSpec): this {
    this.assertNotExecuted();
    this._projection = spec;
    return this;
  }

  /**
   * Get the filter for this cursor
   */
  getFilter(): Document {
    return this._filter;
  }

  /**
   * Get the current limit value
   */
  getLimit(): number | undefined {
    return this._limit;
  }

  /**
   * Get the current skip value
   */
  getSkip(): number | undefined {
    return this._skip;
  }

  /**
   * Get the current sort specification
   */
  getSort(): SortSpec | undefined {
    return this._sort;
  }

  /**
   * Get the current projection specification
   */
  getProjection(): ProjectionSpec | undefined {
    return this._projection;
  }
}
