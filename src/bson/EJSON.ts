/**
 * Extended JSON serialization/deserialization
 */

import { ObjectId } from './ObjectId';
import { Binary } from './Binary';
import { UUID } from './UUID';
import { Long } from './Long';
import { Decimal128 } from './Decimal128';
import { Timestamp } from './Timestamp';
import { MinKey, MaxKey } from './MinMaxKey';
import { BSONRegExp } from './BSONRegExp';

export interface EJSONOptions {
  relaxed?: boolean;
  legacy?: boolean;
}

export const EJSON = {
  /**
   * Parse Extended JSON string to object
   */
  parse(text: string, options?: EJSONOptions): any {
    const parsed = JSON.parse(text);
    return EJSON.deserialize(parsed, options);
  },

  /**
   * Stringify object to Extended JSON
   */
  stringify(value: any, replacer?: any, space?: string | number, options?: EJSONOptions): string {
    const serialized = EJSON.serialize(value, options);
    return JSON.stringify(serialized, replacer, space);
  },

  /**
   * Serialize a value to Extended JSON format
   */
  serialize(value: any, options?: EJSONOptions): any {
    const relaxed = options?.relaxed ?? false;

    if (value === null || value === undefined) {
      return value;
    }

    if (value instanceof ObjectId) {
      return value.toExtendedJSON();
    }

    if (value instanceof Binary) {
      return value.toExtendedJSON();
    }

    if (value instanceof UUID) {
      return value.toExtendedJSON();
    }

    if (value instanceof Long) {
      if (relaxed) {
        return value.toNumber();
      }
      return value.toExtendedJSON();
    }

    if (value instanceof Decimal128) {
      return value.toExtendedJSON();
    }

    if (value instanceof Timestamp) {
      return value.toExtendedJSON();
    }

    if (value instanceof MinKey) {
      return value.toExtendedJSON();
    }

    if (value instanceof MaxKey) {
      return value.toExtendedJSON();
    }

    if (value instanceof BSONRegExp) {
      return value.toExtendedJSON();
    }

    if (value instanceof Date) {
      if (relaxed) {
        return { $date: value.toISOString() };
      }
      return { $date: { $numberLong: value.getTime().toString() } };
    }

    if (value instanceof RegExp) {
      return BSONRegExp.fromRegExp(value).toExtendedJSON();
    }

    if (Array.isArray(value)) {
      return value.map((v) => EJSON.serialize(v, options));
    }

    if (typeof value === 'object') {
      const result: any = {};
      for (const key of Object.keys(value)) {
        result[key] = EJSON.serialize(value[key], options);
      }
      return result;
    }

    return value;
  },

  /**
   * Deserialize Extended JSON to native objects
   */
  deserialize(value: any, options?: EJSONOptions): any {
    if (value === null || value === undefined) {
      return value;
    }

    if (Array.isArray(value)) {
      return value.map((v) => EJSON.deserialize(v, options));
    }

    if (typeof value === 'object') {
      // Check for EJSON types
      if ('$oid' in value) {
        return ObjectId.fromExtendedJSON(value);
      }

      if ('$binary' in value) {
        return Binary.fromExtendedJSON(value);
      }

      if ('$uuid' in value) {
        return UUID.fromExtendedJSON(value);
      }

      if ('$numberLong' in value) {
        return Long.fromExtendedJSON(value);
      }

      if ('$numberDecimal' in value) {
        return Decimal128.fromExtendedJSON(value);
      }

      if ('$timestamp' in value) {
        return Timestamp.fromExtendedJSON(value);
      }

      if ('$minKey' in value) {
        return MinKey.fromExtendedJSON(value);
      }

      if ('$maxKey' in value) {
        return MaxKey.fromExtendedJSON(value);
      }

      if ('$regularExpression' in value) {
        return BSONRegExp.fromExtendedJSON(value);
      }

      if ('$date' in value) {
        if (typeof value.$date === 'string') {
          return new Date(value.$date);
        }
        if (typeof value.$date === 'object' && '$numberLong' in value.$date) {
          return new Date(parseInt(value.$date.$numberLong, 10));
        }
        return new Date(value.$date);
      }

      // Regular object
      const result: any = {};
      for (const key of Object.keys(value)) {
        result[key] = EJSON.deserialize(value[key], options);
      }
      return result;
    }

    return value;
  },
};
