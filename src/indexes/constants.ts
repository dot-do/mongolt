/**
 * Index management constants
 */

/** Name of the metadata table that tracks all mongolt indexes */
export const METADATA_TABLE = '_mongolt_indexes';

/** SQL to create the index metadata table */
export const CREATE_METADATA_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS ${METADATA_TABLE} (
    collection TEXT NOT NULL,
    db_name TEXT NOT NULL DEFAULT 'default',
    name TEXT NOT NULL,
    key JSON NOT NULL,
    unique_index INTEGER DEFAULT 0,
    sparse INTEGER DEFAULT 0,
    PRIMARY KEY (db_name, collection, name)
  )
`;

/** The reserved _id index name */
export const ID_INDEX_NAME = '_id_';

/** MongoDB error codes for index operations */
export const IndexErrorCodes = {
  CannotCreateIndex: 67,
  CannotDropIndex: 72,
  IndexNotFound: 27,
  IndexKeySpecsConflict: 85,
} as const;

/** Index types that are not supported in SQLite */
export const UNSUPPORTED_INDEX_TYPES = ['2dsphere', 'text'] as const;
