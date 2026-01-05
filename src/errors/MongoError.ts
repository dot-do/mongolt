/**
 * MongoDB-compatible error classes
 */

/** Base MongoDB error */
export class MongoError extends Error {
  code?: number;
  codeName?: string;

  constructor(message: string) {
    super(message);
    this.name = 'MongoError';
  }
}

/** Server-side errors */
export class MongoServerError extends MongoError {
  constructor(message: string, code?: number, codeName?: string) {
    super(message);
    this.name = 'MongoServerError';
    this.code = code;
    this.codeName = codeName;
  }
}

/** Driver-side errors */
export class MongoDriverError extends MongoError {
  constructor(message: string) {
    super(message);
    this.name = 'MongoDriverError';
  }
}

/** Network errors */
export class MongoNetworkError extends MongoError {
  constructor(message: string) {
    super(message);
    this.name = 'MongoNetworkError';
  }
}

/** Invalid argument error */
export class MongoInvalidArgumentError extends MongoDriverError {
  constructor(message: string) {
    super(message);
    this.name = 'MongoInvalidArgumentError';
  }
}

/** Write concern error */
export class MongoWriteConcernError extends MongoServerError {
  result?: any;

  constructor(message: string, result?: any) {
    super(message);
    this.name = 'MongoWriteConcernError';
    this.result = result;
  }
}
