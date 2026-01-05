/**
 * Update module exports
 */

export { UpdateTranslator } from './UpdateTranslator';
export type { TranslatedUpdate } from './UpdateTranslator';
export {
  toJsonPath,
  serializeValue,
  translateSet,
  translateUnset,
  translateInc,
  translateMul,
  translateMin,
  translateMax,
  translateRename,
  translateCurrentDate,
} from './operators/field';
export type { OperatorResult } from './operators/field';
