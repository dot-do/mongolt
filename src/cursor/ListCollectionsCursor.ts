/**
 * ListCollectionsCursor - Cursor for listing collections
 *
 * Returns collection information objects with MongoDB-compatible properties.
 */

import { AbstractCursor } from './AbstractCursor';

/** Collection information returned by listCollections */
export interface CollectionInfo {
  name: string;
  type: 'collection' | 'view';
  options?: Record<string, any>;
  info?: {
    readOnly?: boolean;
    uuid?: string;
  };
  idIndex?: {
    v: number;
    key: { _id: number };
    name: string;
  };
}

/** Options for listCollections cursor */
export interface ListCollectionsOptions {
  batchSize?: number;
  nameOnly?: boolean;
}

/**
 * Cursor for iterating over collection information
 */
export class ListCollectionsCursor extends AbstractCursor<CollectionInfo> {
  private readonly _filter?: { name?: string | RegExp };
  private readonly _options?: ListCollectionsOptions;

  constructor(
    executor: () => Promise<CollectionInfo[]>,
    filter?: { name?: string | RegExp },
    options?: ListCollectionsOptions
  ) {
    super(executor);
    this._filter = filter;
    this._options = options;
  }

  /**
   * Execute and apply filter
   */
  protected override async execute(): Promise<CollectionInfo[]> {
    if (!this.executed) {
      let results = await this.executor();

      // Apply name filter if provided
      if (this._filter?.name !== undefined) {
        const nameFilter = this._filter.name;
        if (typeof nameFilter === 'string') {
          results = results.filter((c) => c.name === nameFilter);
        } else if (nameFilter instanceof RegExp) {
          results = results.filter((c) => nameFilter.test(c.name));
        }
      }

      this.results = results;
      this.executed = true;
    }
    return this.results!;
  }
}
