/**
 * Core type definitions for Mongolt
 * Matches MongoDB driver types for API compatibility
 */

import type { ObjectId } from './bson';

/** A MongoDB document - any object with string keys */
export type Document = Record<string, any>;

/** Document with _id field */
export type WithId<T> = T & { _id: ObjectId | string };

/** Document where _id is optional (for inserts) */
export type OptionalId<T> = Omit<T, '_id'> & { _id?: ObjectId | string };

/** Query filter type */
export type Filter<T> = {
  [P in keyof T]?: T[P] | FilterOperators<T[P]>;
} & RootFilterOperators<T>;

/** Filter operators for a field */
export interface FilterOperators<T> {
  $eq?: T;
  $ne?: T;
  $gt?: T;
  $gte?: T;
  $lt?: T;
  $lte?: T;
  $in?: T[];
  $nin?: T[];
  $exists?: boolean;
  $type?: string | number;
  $regex?: RegExp | string;
  $options?: string;
  $all?: T extends any[] ? T : never;
  $elemMatch?: T extends any[] ? Filter<T[number]> : never;
  $size?: number;
}

/** Root-level filter operators */
export interface RootFilterOperators<T> {
  $and?: Filter<T>[];
  $or?: Filter<T>[];
  $nor?: Filter<T>[];
  $not?: Filter<T>;
}

/** Update filter with update operators */
export type UpdateFilter<T> = {
  $set?: Partial<T>;
  $unset?: { [P in keyof T]?: '' | 1 | true };
  $inc?: { [P in keyof T]?: number };
  $mul?: { [P in keyof T]?: number };
  $min?: Partial<T>;
  $max?: Partial<T>;
  $rename?: { [key: string]: string };
  $currentDate?: { [P in keyof T]?: true | { $type: 'date' | 'timestamp' } };
  $push?: { [P in keyof T]?: T[P] extends any[] ? T[P][number] | ArrayUpdateOperators<T[P][number]> : never };
  $pop?: { [P in keyof T]?: 1 | -1 };
  $pull?: { [P in keyof T]?: T[P] extends any[] ? T[P][number] | Filter<T[P][number]> : never };
  $addToSet?: { [P in keyof T]?: T[P] extends any[] ? T[P][number] | { $each: T[P] } : never };
  $pullAll?: { [P in keyof T]?: T[P] extends any[] ? T[P] : never };
};

/** Array update operators */
export interface ArrayUpdateOperators<T> {
  $each?: T[];
  $slice?: number;
  $sort?: 1 | -1 | { [key: string]: 1 | -1 };
  $position?: number;
}

/** Find options */
export interface FindOptions<T = Document> {
  projection?: { [P in keyof T]?: 0 | 1 } | { [key: string]: 0 | 1 };
  sort?: { [P in keyof T]?: 1 | -1 } | { [key: string]: 1 | -1 };
  limit?: number;
  skip?: number;
  hint?: string | { [key: string]: 1 | -1 };
  maxTimeMS?: number;
  batchSize?: number;
}

/** Insert one result */
export interface InsertOneResult {
  acknowledged: boolean;
  insertedId: ObjectId | string;
}

/** Insert many result */
export interface InsertManyResult {
  acknowledged: boolean;
  insertedCount: number;
  insertedIds: { [key: number]: ObjectId | string };
}

/** Update result */
export interface UpdateResult {
  acknowledged: boolean;
  matchedCount: number;
  modifiedCount: number;
  upsertedCount: number;
  upsertedId?: ObjectId | string;
}

/** Delete result */
export interface DeleteResult {
  acknowledged: boolean;
  deletedCount: number;
}

/** Aggregation pipeline stage */
export type AggregationStage =
  | { $match: Filter<Document> }
  | { $project: { [key: string]: 0 | 1 | string | object } }
  | { $group: { _id: any; [key: string]: any } }
  | { $sort: { [key: string]: 1 | -1 } }
  | { $limit: number }
  | { $skip: number }
  | { $unwind: string | { path: string; preserveNullAndEmptyArrays?: boolean } }
  | { $lookup: { from: string; localField: string; foreignField: string; as: string } }
  | { $addFields: { [key: string]: any } }
  | { $set: { [key: string]: any } }
  | { $unset: string | string[] }
  | { $count: string }
  | { $facet: { [key: string]: AggregationStage[] } }
  | { $out: string | { db: string; coll: string } }
  | { $merge: string | MergeStageOptions }
  | { $sample: { size: number } }
  | { $replaceRoot: { newRoot: any } }
  | { $replaceWith: any }
  | { $sortByCount: string | Record<string, any> }
  | { $bucket: { groupBy: any; boundaries: any[]; default?: any; output?: { [key: string]: any } } }
  | { $bucketAuto: { groupBy: any; buckets: number; output?: { [key: string]: any }; granularity?: string } }
  | { $redact: any };

/** Options for $merge aggregation stage */
export interface MergeStageOptions {
  into: string | { db?: string; coll: string };
  on?: string | string[];
  whenMatched?: 'replace' | 'keepExisting' | 'merge' | 'fail';
  whenNotMatched?: 'insert' | 'discard' | 'fail';
}

/** Index specification */
export interface IndexSpecification {
  [key: string]: 1 | -1 | 'text' | '2dsphere' | 'hashed';
}

/** Index options */
export interface CreateIndexOptions {
  unique?: boolean;
  sparse?: boolean;
  background?: boolean;
  name?: string;
  expireAfterSeconds?: number;
  partialFilterExpression?: Filter<Document>;
}

/** Index information returned by listIndexes */
export interface IndexInfo {
  /** The name of the index */
  name: string;
  /** The key specification */
  key: IndexSpecification;
  /** Whether the index is unique */
  unique?: boolean;
  /** Whether the index is sparse */
  sparse?: boolean;
  /** Version number */
  v?: number;
}

/** Index description for createIndexes batch operation */
export interface IndexDescription {
  key: IndexSpecification;
  name?: string;
  unique?: boolean;
  sparse?: boolean;
}

/** Options for findOneAndDelete */
export interface FindOneAndDeleteOptions<T = Document> {
  /** Fields to include or exclude in the result */
  projection?: { [P in keyof T]?: 0 | 1 } | { [key: string]: 0 | 1 };
  /** Sort order for finding the document to delete */
  sort?: { [P in keyof T]?: 1 | -1 } | { [key: string]: 1 | -1 };
  /** Maximum time to allow the operation to run */
  maxTimeMS?: number;
}

/** Options for findOneAndUpdate */
export interface FindOneAndUpdateOptions<T = Document> {
  /** Fields to include or exclude in the result */
  projection?: { [P in keyof T]?: 0 | 1 } | { [key: string]: 0 | 1 };
  /** Sort order for finding the document to update */
  sort?: { [P in keyof T]?: 1 | -1 } | { [key: string]: 1 | -1 };
  /** If true, create a new document if no match is found */
  upsert?: boolean;
  /** If 'after', return the updated document; if 'before', return the original */
  returnDocument?: 'before' | 'after';
  /** Maximum time to allow the operation to run */
  maxTimeMS?: number;
}

/** Options for findOneAndReplace */
export interface FindOneAndReplaceOptions<T = Document> {
  /** Fields to include or exclude in the result */
  projection?: { [P in keyof T]?: 0 | 1 } | { [key: string]: 0 | 1 };
  /** Sort order for finding the document to replace */
  sort?: { [P in keyof T]?: 1 | -1 } | { [key: string]: 1 | -1 };
  /** If true, create a new document if no match is found */
  upsert?: boolean;
  /** If 'after', return the replaced document; if 'before', return the original */
  returnDocument?: 'before' | 'after';
  /** Maximum time to allow the operation to run */
  maxTimeMS?: number;
}

/** Sort specification */
export type Sort<T = Document> = { [P in keyof T]?: 1 | -1 } | { [key: string]: 1 | -1 };

/** Bulk write operation types */
export type BulkWriteOperation<T> =
  | { insertOne: { document: OptionalId<T> } }
  | { updateOne: { filter: Filter<T>; update: UpdateFilter<T>; upsert?: boolean } }
  | { updateMany: { filter: Filter<T>; update: UpdateFilter<T>; upsert?: boolean } }
  | { deleteOne: { filter: Filter<T> } }
  | { deleteMany: { filter: Filter<T> } }
  | { replaceOne: { filter: Filter<T>; replacement: T; upsert?: boolean } };

/** Options for bulkWrite */
export interface BulkWriteOptions {
  /** If true, stop on first error (default: true) */
  ordered?: boolean;
}

/** Result of bulkWrite operation */
export interface BulkWriteResult {
  /** Whether the operation was acknowledged */
  acknowledged: boolean;
  /** Number of documents inserted */
  insertedCount: number;
  /** Number of documents matched for update */
  matchedCount: number;
  /** Number of documents modified */
  modifiedCount: number;
  /** Number of documents deleted */
  deletedCount: number;
  /** Number of documents upserted */
  upsertedCount: number;
  /** Map of operation index to inserted _id */
  insertedIds: { [key: number]: ObjectId | string };
  /** Map of operation index to upserted _id */
  upsertedIds: { [key: number]: ObjectId | string };
}

/** Collection statistics returned by stats() */
export interface CollectionStats {
  /** Namespace (db.collection) */
  ns: string;
  /** Document count */
  count: number;
  /** Total data size in bytes */
  size: number;
  /** Average document size in bytes */
  avgObjSize: number;
  /** Allocated storage size in bytes */
  storageSize: number;
  /** Number of indexes */
  nindexes: number;
  /** Total size of all indexes in bytes */
  totalIndexSize: number;
  /** Size of each index in bytes */
  indexSizes: { [indexName: string]: number };
}
