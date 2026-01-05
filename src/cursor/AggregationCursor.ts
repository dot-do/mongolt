/**
 * AggregationCursor - Cursor for aggregation pipeline operations
 *
 * Similar to FindCursor but for aggregation results.
 * Aggregation-specific modifiers are applied during pipeline execution.
 */

import type { Document } from '../types';
import { AbstractCursor, type QueryExecutor } from './AbstractCursor';

/**
 * Cursor for iterating over aggregation pipeline results
 * @template T - The document type this cursor yields
 */
export class AggregationCursor<T extends Document = Document> extends AbstractCursor<T> {
  /** The aggregation pipeline stages */
  private pipeline: Document[];

  /**
   * Create a new AggregationCursor
   * @param executor - Function that executes the pipeline and returns results
   * @param pipeline - The aggregation pipeline stages
   */
  constructor(executor: QueryExecutor<T>, pipeline: Document[] = []) {
    super(executor);
    this.pipeline = pipeline;
  }

  /**
   * Get the pipeline for this cursor
   */
  getPipeline(): Document[] {
    return this.pipeline;
  }

  /**
   * Returns a string representation of the cursor for debugging
   */
  explain(): Promise<Document> {
    return Promise.resolve({
      explainVersion: '1',
      stages: this.pipeline,
    });
  }
}
