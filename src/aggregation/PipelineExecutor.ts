/**
 * PipelineExecutor - Executes MongoDB aggregation pipelines on document arrays
 *
 * This executor processes aggregation stages in order, applying each stage's
 * transformation to the documents. It implements the core aggregation logic
 * that can be reused for both in-memory processing and SQL translation.
 */

import type { Document, AggregationStage, Filter, MergeStageOptions } from '../types';

/**
 * Matches a document against a MongoDB-style filter
 */
export class DocumentMatcher {
  /**
   * Check if a document matches a filter
   */
  matches(doc: Document, filter: Filter<Document>): boolean {
    const entries = Object.entries(filter);

    // Empty filter matches all documents
    if (entries.length === 0) {
      return true;
    }

    for (const [key, condition] of entries) {
      // Handle logical operators at root level
      if (key === '$or') {
        if (!this.matchOr(doc, condition as Filter<Document>[])) {
          return false;
        }
        continue;
      }
      if (key === '$and') {
        if (!this.matchAnd(doc, condition as Filter<Document>[])) {
          return false;
        }
        continue;
      }
      if (key === '$nor') {
        if (!this.matchNor(doc, condition as Filter<Document>[])) {
          return false;
        }
        continue;
      }
      if (key === '$not') {
        if (this.matches(doc, condition as Filter<Document>)) {
          return false;
        }
        continue;
      }
      if (key === '$expr') {
        if (!this.matchExpr(doc, condition)) {
          return false;
        }
        continue;
      }

      // Handle field conditions
      if (!this.matchField(doc, key, condition)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Match $expr condition
   * @param doc - The document to match
   * @param expr - The expression object
   * @returns True if the expression evaluates to true
   */
  private matchExpr(doc: Document, expr: any): boolean {
    if (typeof expr !== 'object' || expr === null || Array.isArray(expr)) {
      return false;
    }

    const operator = Object.keys(expr)[0];
    const args = expr[operator];

    // Handle comparison operators
    if (['$eq', '$ne', '$gt', '$gte', '$lt', '$lte'].includes(operator)) {
      if (!Array.isArray(args) || args.length !== 2) {
        return false;
      }
      const left = this.evaluateExprOperand(doc, args[0]);
      const right = this.evaluateExprOperand(doc, args[1]);
      return this.compareExprValues(left, right, operator);
    }

    return false;
  }

  /**
   * Evaluate an $expr operand
   * @param doc - The document
   * @param operand - Field reference, literal, or arithmetic expression
   * @returns The evaluated value
   */
  private evaluateExprOperand(doc: Document, operand: any): any {
    // Field reference
    if (typeof operand === 'string' && operand.startsWith('$')) {
      const fieldPath = operand.slice(1);
      return this.getNestedValue(doc, fieldPath);
    }

    // Arithmetic expression
    if (typeof operand === 'object' && operand !== null && !Array.isArray(operand)) {
      const operator = Object.keys(operand)[0];
      const args = operand[operator];

      if (['$add', '$subtract', '$multiply', '$divide'].includes(operator)) {
        if (!Array.isArray(args) || args.length < 2) {
          return null;
        }
        const values = args.map((arg: any) => this.evaluateExprOperand(doc, arg));
        if (values.some((v: any) => v === null || v === undefined)) {
          return null;
        }

        switch (operator) {
          case '$add':
            return values.reduce((a: number, b: number) => a + b);
          case '$subtract':
            return values.reduce((a: number, b: number) => a - b);
          case '$multiply':
            return values.reduce((a: number, b: number) => a * b);
          case '$divide':
            return values.reduce((a: number, b: number) => a / b);
        }
      }
    }

    // Literal value
    return operand;
  }

  /**
   * Compare two values using the specified comparison operator
   */
  private compareExprValues(left: any, right: any, operator: string): boolean {
    switch (operator) {
      case '$eq':
        return left === right;
      case '$ne':
        return left !== right;
      case '$gt':
        return left > right;
      case '$gte':
        return left >= right;
      case '$lt':
        return left < right;
      case '$lte':
        return left <= right;
      default:
        return false;
    }
  }

  /**
   * Get a nested value from a document using dot notation
   */
  private getNestedValue(doc: Document, path: string): any {
    const parts = path.split('.');
    let value: any = doc;

    for (const part of parts) {
      if (value === null || value === undefined) {
        return undefined;
      }
      value = value[part];
    }

    return value;
  }

  /**
   * Match a field condition
   */
  private matchField(doc: Document, field: string, condition: any): boolean {
    const value = this.getNestedValue(doc, field);

    // Direct value comparison (implicit $eq)
    if (condition === null || typeof condition !== 'object' || Array.isArray(condition)) {
      return this.compareValues(value, condition, '$eq');
    }

    // Handle $not operator on field
    if ('$not' in condition) {
      const innerCondition = condition.$not;
      // $not negates the inner condition
      return !this.matchFieldOperators(value, innerCondition);
    }

    // Handle operator object
    return this.matchFieldOperators(value, condition);
  }

  /**
   * Match field value against operator conditions
   */
  private matchFieldOperators(value: any, operators: Record<string, any>): boolean {
    for (const [op, expected] of Object.entries(operators)) {
      if (!this.compareValues(value, expected, op)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Compare values using the specified operator
   */
  private compareValues(actual: any, expected: any, operator: string): boolean {
    switch (operator) {
      case '$eq':
        return this.isEqual(actual, expected);

      case '$ne':
        return !this.isEqual(actual, expected);

      case '$gt':
        return actual > expected;

      case '$gte':
        return actual >= expected;

      case '$lt':
        return actual < expected;

      case '$lte':
        return actual <= expected;

      case '$in':
        if (!Array.isArray(expected)) return false;
        return expected.some(item => this.isEqual(actual, item));

      case '$nin':
        if (!Array.isArray(expected)) return true;
        return !expected.some(item => this.isEqual(actual, item));

      case '$exists':
        return expected ? actual !== undefined : actual === undefined;

      default:
        // Unknown operator - treat as no match to be safe
        return false;
    }
  }

  /**
   * Check equality between two values
   */
  private isEqual(a: any, b: any): boolean {
    if (a === b) return true;
    if (a === null && b === null) return true;
    if (a === null || b === null) return false;
    if (typeof a !== typeof b) return false;

    // Handle Date objects
    if (a instanceof Date && b instanceof Date) {
      return a.getTime() === b.getTime();
    }

    // Handle arrays
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      return a.every((item, i) => this.isEqual(item, b[i]));
    }

    // Handle objects
    if (typeof a === 'object' && typeof b === 'object') {
      const keysA = Object.keys(a);
      const keysB = Object.keys(b);
      if (keysA.length !== keysB.length) return false;
      return keysA.every(key => this.isEqual(a[key], b[key]));
    }

    return false;
  }

  /**
   * Match $or condition
   */
  private matchOr(doc: Document, conditions: Filter<Document>[]): boolean {
    if (!Array.isArray(conditions) || conditions.length === 0) {
      return false;
    }
    return conditions.some(condition => this.matches(doc, condition));
  }

  /**
   * Match $and condition
   */
  private matchAnd(doc: Document, conditions: Filter<Document>[]): boolean {
    if (!Array.isArray(conditions) || conditions.length === 0) {
      return true;
    }
    return conditions.every(condition => this.matches(doc, condition));
  }

  /**
   * Match $nor condition (none of the conditions match)
   */
  private matchNor(doc: Document, conditions: Filter<Document>[]): boolean {
    if (!Array.isArray(conditions) || conditions.length === 0) {
      return true;
    }
    return !conditions.some(condition => this.matches(doc, condition));
  }
}

/**
 * Executes MongoDB aggregation pipelines on document arrays
 */
export class PipelineExecutor {
  private documents: Document[];
  private matcher: DocumentMatcher;

  /**
   * Create a new PipelineExecutor
   * @param documents - Initial documents to process
   */
  constructor(documents: Document[]) {
    this.documents = documents;
    this.matcher = new DocumentMatcher();
  }

  /**
   * Execute an aggregation pipeline
   * @param pipeline - Array of aggregation stages
   * @returns Processed documents
   */
  async execute(pipeline: AggregationStage[]): Promise<Document[]> {
    let docs = [...this.documents];

    for (const stage of pipeline) {
      docs = await this.executeStage(docs, stage);
    }

    return docs;
  }

  /**
   * Execute a single pipeline stage
   */
  private async executeStage(docs: Document[], stage: AggregationStage): Promise<Document[]> {
    // Get the stage operator (the key in the stage object)
    const stageOperator = Object.keys(stage)[0];

    switch (stageOperator) {
      case '$match':
        return this.executeMatch(docs, (stage as { $match: Filter<Document> }).$match);

      case '$project':
        return this.executeProject(docs, (stage as { $project: Record<string, any> }).$project);

      case '$group':
        return this.executeGroup(docs, (stage as { $group: Record<string, any> }).$group);

      case '$sort':
        return this.executeSort(docs, (stage as { $sort: Record<string, 1 | -1> }).$sort);

      case '$limit':
        return this.executeLimit(docs, (stage as { $limit: number }).$limit);

      case '$skip':
        return this.executeSkip(docs, (stage as { $skip: number }).$skip);

      case '$unwind':
        return this.executeUnwind(docs, (stage as { $unwind: string | { path: string; preserveNullAndEmptyArrays?: boolean } }).$unwind);

      case '$lookup':
        return await this.executeLookup(docs, (stage as { $lookup: { from: string; localField: string; foreignField: string; as: string } }).$lookup);

      case '$addFields':
      case '$set':
        return this.executeAddFields(docs, (stage as any).$addFields ?? (stage as any).$set);

      case '$unset':
        return this.executeUnset(docs, (stage as { $unset: string | string[] }).$unset);

      case '$count':
        return this.executeCount(docs, (stage as { $count: string }).$count);

      case '$facet':
        return await this.executeFacet(docs, (stage as { $facet: Record<string, AggregationStage[]> }).$facet);

      case '$out':
        return this.executeOut(docs, (stage as { $out: string | { db: string; coll: string } }).$out);

      case '$merge':
        return this.executeMerge(docs, (stage as { $merge: string | MergeStageOptions }).$merge);

      case '$sample':
        return this.executeSample(docs, (stage as { $sample: { size: number } }).$sample);

      case '$replaceRoot':
        return this.executeReplaceRoot(docs, (stage as { $replaceRoot: { newRoot: any } }).$replaceRoot.newRoot);

      case '$replaceWith':
        return this.executeReplaceRoot(docs, (stage as { $replaceWith: any }).$replaceWith);

      case '$sortByCount':
        return this.executeSortByCount(docs, (stage as { $sortByCount: string | Record<string, any> }).$sortByCount);

      case '$bucket':
        return this.executeBucket(docs, (stage as { $bucket: { groupBy: any; boundaries: any[]; default?: any; output?: Record<string, any> } }).$bucket);

      case '$bucketAuto':
        return this.executeBucketAuto(docs, (stage as { $bucketAuto: { groupBy: any; buckets: number; output?: Record<string, any>; granularity?: string } }).$bucketAuto);

      case '$redact':
        return this.executeRedact(docs, (stage as { $redact: any }).$redact);

      default:
        throw new Error(`Unsupported aggregation stage: ${stageOperator}`);
    }
  }

  /**
   * Execute $match stage - filter documents
   */
  private executeMatch(docs: Document[], filter: Filter<Document>): Document[] {
    return docs.filter(doc => this.matcher.matches(doc, filter));
  }

  /**
   * Execute $project stage - reshape documents
   */
  private executeProject(docs: Document[], projection: Record<string, any>): Document[] {
    return docs.map(doc => this.projectDocument(doc, projection));
  }

  /**
   * Apply projection to a single document
   */
  private projectDocument(doc: Document, projection: Record<string, any>): Document {
    const entries = Object.entries(projection);

    // Empty projection returns only _id
    if (entries.length === 0) {
      return { _id: doc._id };
    }

    // Determine if this is inclusion or exclusion mode
    // (can't mix, except _id: 0 is allowed with inclusion)
    const hasInclusion = entries.some(([k, v]) => k !== '_id' && v === 1);
    const hasExclusion = entries.some(([k, v]) => k !== '_id' && v === 0);

    // Check if _id is explicitly excluded
    const excludeId = projection._id === 0;

    if (hasExclusion && !hasInclusion) {
      // Exclusion mode: start with all fields, remove excluded ones
      return this.projectExclusion(doc, projection, excludeId);
    } else {
      // Inclusion mode: only include specified fields
      return this.projectInclusion(doc, projection, excludeId);
    }
  }

  /**
   * Handle exclusion projection - remove specified fields
   */
  private projectExclusion(
    doc: Document,
    projection: Record<string, any>,
    excludeId: boolean
  ): Document {
    // Deep clone the document
    const result = JSON.parse(JSON.stringify(doc));

    // Remove excluded fields
    for (const [field, value] of Object.entries(projection)) {
      if (value === 0 && field !== '_id') {
        this.removeNestedField(result, field);
      }
    }

    // Remove _id if explicitly excluded
    if (excludeId) {
      delete result._id;
    }

    return result;
  }

  /**
   * Handle inclusion projection - include only specified fields
   */
  private projectInclusion(
    doc: Document,
    projection: Record<string, any>,
    excludeId: boolean
  ): Document {
    const result: Document = {};

    // Include _id by default unless explicitly excluded
    if (!excludeId && doc._id !== undefined) {
      result._id = doc._id;
    }

    // Process each projection field
    for (const [field, value] of Object.entries(projection)) {
      if (field === '_id') continue; // Already handled

      if (value === 1) {
        // Include field from source document
        const fieldValue = this.getNestedValue(doc, field);
        if (fieldValue !== undefined) {
          this.setNestedValue(result, field, fieldValue);
        }
      } else if (value === 0) {
        // Skip exclusion in inclusion mode (mixed mode not fully supported)
        continue;
      } else if (typeof value === 'string') {
        if (value.startsWith('$')) {
          // Field reference: rename or copy from another field
          const sourcePath = value.slice(1);
          const sourceValue = this.getNestedValue(doc, sourcePath);
          result[field] = sourceValue;
        } else {
          // Literal string value
          result[field] = value;
        }
      } else if (typeof value === 'object' && value !== null) {
        // Could be an expression or nested object
        if (this.isExpression(value)) {
          result[field] = this.evaluateExpression(doc, value);
        } else {
          // Nested object projection
          result[field] = this.evaluateNestedObject(doc, value);
        }
      }
    }

    return result;
  }

  /**
   * Check if a value is an aggregation expression
   */
  private isExpression(value: any): boolean {
    if (typeof value !== 'object' || value === null) return false;
    const keys = Object.keys(value);
    return keys.length > 0 && keys.some(k => k.startsWith('$'));
  }

  /**
   * Evaluate an aggregation expression
   */
  private evaluateExpression(doc: Document, expr: Record<string, any>): any {
    const operator = Object.keys(expr)[0];
    const operand = expr[operator];

    switch (operator) {
      case '$concat':
        return this.evalConcat(doc, operand);

      case '$add':
        return this.evalMath(doc, operand, (a, b) => a + b);

      case '$subtract':
        return this.evalMath(doc, operand, (a, b) => a - b);

      case '$multiply':
        return this.evalMath(doc, operand, (a, b) => a * b);

      case '$divide':
        return this.evalMath(doc, operand, (a, b) => a / b);

      case '$toLower':
        return this.evalToLower(doc, operand);

      case '$toUpper':
        return this.evalToUpper(doc, operand);

      default:
        throw new Error(`Unsupported projection expression: ${operator}`);
    }
  }

  /**
   * Evaluate nested object (for creating nested structure in output)
   */
  private evaluateNestedObject(doc: Document, obj: Record<string, any>): any {
    const result: Record<string, any> = {};

    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'string' && value.startsWith('$')) {
        // Field reference
        const sourcePath = value.slice(1);
        result[key] = this.getNestedValue(doc, sourcePath);
      } else if (typeof value === 'object' && value !== null) {
        if (this.isExpression(value)) {
          result[key] = this.evaluateExpression(doc, value);
        } else {
          result[key] = this.evaluateNestedObject(doc, value);
        }
      } else {
        result[key] = value;
      }
    }

    return result;
  }

  /**
   * Evaluate $concat expression
   */
  private evalConcat(doc: Document, args: any[]): string | null {
    const values = args.map(arg => this.resolveValue(doc, arg));
    if (values.some(v => v === null || v === undefined)) {
      return null;
    }
    return values.join('');
  }

  /**
   * Evaluate math expression ($add, $subtract, etc.)
   */
  private evalMath(
    doc: Document,
    args: any[],
    operation: (a: number, b: number) => number
  ): number | null {
    const values = args.map(arg => this.resolveValue(doc, arg));
    if (values.some(v => v === null || v === undefined)) {
      return null;
    }
    return values.reduce((acc, val) => operation(acc, val));
  }

  /**
   * Evaluate $toLower expression
   */
  private evalToLower(doc: Document, arg: any): string | null {
    const value = this.resolveValue(doc, arg);
    if (value === null || value === undefined) {
      return null;
    }
    return String(value).toLowerCase();
  }

  /**
   * Evaluate $toUpper expression
   */
  private evalToUpper(doc: Document, arg: any): string | null {
    const value = this.resolveValue(doc, arg);
    if (value === null || value === undefined) {
      return null;
    }
    return String(value).toUpperCase();
  }

  /**
   * Resolve a value - could be a literal or field reference
   */
  private resolveValue(doc: Document, value: any): any {
    if (typeof value === 'string' && value.startsWith('$')) {
      const fieldPath = value.slice(1);
      return this.getNestedValue(doc, fieldPath);
    }
    return value;
  }

  /**
   * Get a nested value from a document using dot notation
   */
  private getNestedValue(doc: Document, path: string): any {
    const parts = path.split('.');
    let value: any = doc;

    for (const part of parts) {
      if (value === null || value === undefined) {
        return undefined;
      }
      value = value[part];
    }

    return value;
  }

  /**
   * Set a nested value in a document using dot notation
   */
  private setNestedValue(doc: Document, path: string, value: any): void {
    const parts = path.split('.');
    let current: any = doc;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!(part in current)) {
        current[part] = {};
      }
      current = current[part];
    }

    current[parts[parts.length - 1]] = value;
  }

  /**
   * Remove a nested field from a document
   */
  private removeNestedField(doc: Document, path: string): void {
    const parts = path.split('.');
    let current: any = doc;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!(part in current)) {
        return; // Field doesn't exist
      }
      current = current[part];
    }

    delete current[parts[parts.length - 1]];
  }

  /**
   * Execute $group stage - group and aggregate documents
   */
  private executeGroup(docs: Document[], groupSpec: Record<string, any>): Document[] {
    const { _id: idSpec, ...accumulators } = groupSpec;

    // Group documents by _id
    const groups = this.groupDocuments(docs, idSpec);

    // Apply accumulators to each group
    const results: Document[] = [];
    for (const [groupKey, groupDocs] of groups.entries()) {
      const groupResult: Document = {
        _id: groupKey === '__null__' ? null : (groupKey === '__undefined__' ? undefined : JSON.parse(groupKey))
      };

      // Apply each accumulator
      for (const [field, accumExpr] of Object.entries(accumulators)) {
        groupResult[field] = this.applyAccumulator(groupDocs, accumExpr);
      }

      results.push(groupResult);
    }

    return results;
  }

  /**
   * Group documents by the _id expression
   */
  private groupDocuments(docs: Document[], idSpec: any): Map<string, Document[]> {
    const groups = new Map<string, Document[]>();

    for (const doc of docs) {
      const groupKey = this.computeGroupKey(doc, idSpec);

      if (!groups.has(groupKey)) {
        groups.set(groupKey, []);
      }
      groups.get(groupKey)!.push(doc);
    }

    return groups;
  }

  /**
   * Compute the group key for a document based on the _id expression
   */
  private computeGroupKey(doc: Document, idSpec: any): string {
    if (idSpec === null) {
      return '__null__';
    }

    if (typeof idSpec === 'string' && idSpec.startsWith('$')) {
      // Field reference
      const fieldPath = idSpec.slice(1);
      const value = this.getNestedValue(doc, fieldPath);
      if (value === null) return '__null__';
      if (value === undefined) return '__undefined__';
      return JSON.stringify(value);
    }

    if (typeof idSpec === 'object' && idSpec !== null) {
      // Compound _id - evaluate each field
      const compoundKey: Record<string, any> = {};
      for (const [key, expr] of Object.entries(idSpec)) {
        if (typeof expr === 'string' && expr.startsWith('$')) {
          const fieldPath = expr.slice(1);
          compoundKey[key] = this.getNestedValue(doc, fieldPath);
        } else {
          compoundKey[key] = expr;
        }
      }
      return JSON.stringify(compoundKey);
    }

    // Literal value
    return JSON.stringify(idSpec);
  }

  /**
   * Apply an accumulator to a group of documents
   */
  private applyAccumulator(docs: Document[], accumExpr: Record<string, any>): any {
    const operator = Object.keys(accumExpr)[0];
    const operand = accumExpr[operator];

    switch (operator) {
      case '$sum':
        return this.accumSum(docs, operand);

      case '$avg':
        return this.accumAvg(docs, operand);

      case '$min':
        return this.accumMin(docs, operand);

      case '$max':
        return this.accumMax(docs, operand);

      case '$count':
        return docs.length;

      case '$first':
        return this.accumFirst(docs, operand);

      case '$last':
        return this.accumLast(docs, operand);

      case '$push':
        return this.accumPush(docs, operand);

      case '$addToSet':
        return this.accumAddToSet(docs, operand);

      case '$multiply':
        // Handle $multiply expression in accumulator context (for computed values like revenue)
        return this.evalMultiplyForAccum(docs[0], operand);

      default:
        throw new Error(`Unsupported accumulator: ${operator}`);
    }
  }

  /**
   * Evaluate $multiply for a single document (used in accumulator expressions)
   */
  private evalMultiplyForAccum(doc: Document, args: any[]): number | null {
    const values = args.map(arg => this.resolveValue(doc, arg));
    if (values.some(v => v === null || v === undefined)) {
      return null;
    }
    return values.reduce((acc, val) => acc * val, 1);
  }

  /**
   * Resolve accumulator operand value from a document
   */
  private resolveAccumValue(doc: Document, operand: any): any {
    if (typeof operand === 'number') {
      return operand;
    }

    if (typeof operand === 'string' && operand.startsWith('$')) {
      const fieldPath = operand.slice(1);
      return this.getNestedValue(doc, fieldPath);
    }

    if (typeof operand === 'object' && operand !== null) {
      // Could be an expression like { $multiply: ['$price', '$quantity'] }
      const operator = Object.keys(operand)[0];
      if (operator === '$multiply') {
        return this.evalMultiplyForAccum(doc, operand[operator]);
      }
      if (operator === '$add') {
        const args = operand[operator];
        const values = args.map((arg: any) => this.resolveValue(doc, arg));
        if (values.some((v: any) => v === null || v === undefined)) return null;
        return values.reduce((a: number, b: number) => a + b, 0);
      }
    }

    return operand;
  }

  /**
   * $sum accumulator
   */
  private accumSum(docs: Document[], operand: any): number {
    let sum = 0;
    for (const doc of docs) {
      const value = this.resolveAccumValue(doc, operand);
      if (typeof value === 'number') {
        sum += value;
      }
    }
    return sum;
  }

  /**
   * $avg accumulator
   */
  private accumAvg(docs: Document[], operand: any): number | null {
    let sum = 0;
    let count = 0;
    for (const doc of docs) {
      const value = this.resolveAccumValue(doc, operand);
      if (typeof value === 'number') {
        sum += value;
        count++;
      }
    }
    return count > 0 ? sum / count : null;
  }

  /**
   * $min accumulator
   */
  private accumMin(docs: Document[], operand: any): any {
    let min: any = undefined;
    for (const doc of docs) {
      const value = this.resolveAccumValue(doc, operand);
      if (value !== null && value !== undefined) {
        if (min === undefined || value < min) {
          min = value;
        }
      }
    }
    return min;
  }

  /**
   * $max accumulator
   */
  private accumMax(docs: Document[], operand: any): any {
    let max: any = undefined;
    for (const doc of docs) {
      const value = this.resolveAccumValue(doc, operand);
      if (value !== null && value !== undefined) {
        if (max === undefined || value > max) {
          max = value;
        }
      }
    }
    return max;
  }

  /**
   * $first accumulator
   */
  private accumFirst(docs: Document[], operand: any): any {
    if (docs.length === 0) return null;
    return this.resolveAccumValue(docs[0], operand);
  }

  /**
   * $last accumulator
   */
  private accumLast(docs: Document[], operand: any): any {
    if (docs.length === 0) return null;
    return this.resolveAccumValue(docs[docs.length - 1], operand);
  }

  /**
   * $push accumulator - collect all values into an array
   */
  private accumPush(docs: Document[], operand: any): any[] {
    const result: any[] = [];
    for (const doc of docs) {
      const value = this.resolveAccumValue(doc, operand);
      result.push(value);
    }
    return result;
  }

  /**
   * $addToSet accumulator - collect unique values into an array
   */
  private accumAddToSet(docs: Document[], operand: any): any[] {
    const seen = new Set<string>();
    const result: any[] = [];

    for (const doc of docs) {
      const value = this.resolveAccumValue(doc, operand);
      const key = JSON.stringify(value);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(value);
      }
    }

    return result;
  }

  /**
   * Execute $sort stage - sort documents
   */
  private executeSort(docs: Document[], sortSpec: Record<string, 1 | -1>): Document[] {
    const sortFields = Object.entries(sortSpec);

    return [...docs].sort((a, b) => {
      for (const [field, direction] of sortFields) {
        const aValue = this.getNestedValue(a, field);
        const bValue = this.getNestedValue(b, field);

        const comparison = this.compareForSort(aValue, bValue);
        if (comparison !== 0) {
          return direction === 1 ? comparison : -comparison;
        }
      }
      return 0;
    });
  }

  /**
   * Compare two values for sorting
   */
  private compareForSort(a: any, b: any): number {
    // Handle null/undefined - sort them last
    if (a === null || a === undefined) {
      return b === null || b === undefined ? 0 : 1;
    }
    if (b === null || b === undefined) {
      return -1;
    }

    // Compare by type then value
    if (typeof a !== typeof b) {
      return typeof a < typeof b ? -1 : 1;
    }

    if (typeof a === 'string') {
      return a.localeCompare(b);
    }

    if (typeof a === 'number') {
      return a - b;
    }

    if (typeof a === 'boolean') {
      return a === b ? 0 : (a ? 1 : -1);
    }

    if (a instanceof Date && b instanceof Date) {
      return a.getTime() - b.getTime();
    }

    // For objects/arrays, use JSON stringify for comparison
    const aStr = JSON.stringify(a);
    const bStr = JSON.stringify(b);
    return aStr.localeCompare(bStr);
  }

  /**
   * Execute $limit stage - limit number of documents
   */
  private executeLimit(docs: Document[], limit: number): Document[] {
    return docs.slice(0, limit);
  }

  /**
   * Execute $skip stage - skip documents
   */
  private executeSkip(docs: Document[], skip: number): Document[] {
    return docs.slice(skip);
  }

  /**
   * Execute $unwind stage - deconstruct array field
   *
   * Transforms each document with an array field into multiple documents,
   * one for each element in the array.
   *
   * @param docs - Input documents
   * @param unwindSpec - Path string or object with path and options
   * @returns Unwound documents
   */
  private executeUnwind(
    docs: Document[],
    unwindSpec: string | { path: string; preserveNullAndEmptyArrays?: boolean; includeArrayIndex?: string }
  ): Document[] {
    // Normalize spec
    const spec = typeof unwindSpec === 'string'
      ? { path: unwindSpec, preserveNullAndEmptyArrays: false }
      : { preserveNullAndEmptyArrays: false, ...unwindSpec };

    // Path should start with $
    const path = spec.path.startsWith('$') ? spec.path.slice(1) : spec.path;
    const preserveNullAndEmpty = spec.preserveNullAndEmptyArrays ?? false;
    const includeArrayIndex = spec.includeArrayIndex;

    const result: Document[] = [];

    for (const doc of docs) {
      const arrayValue = this.getNestedValue(doc, path);

      // Handle null/undefined/missing
      if (arrayValue === null || arrayValue === undefined) {
        if (preserveNullAndEmpty) {
          const newDoc = { ...doc };
          this.setNestedValue(newDoc, path, null);
          if (includeArrayIndex) {
            newDoc[includeArrayIndex] = null;
          }
          result.push(newDoc);
        }
        continue;
      }

      // Handle non-array values - treat as single-element array
      if (!Array.isArray(arrayValue)) {
        const newDoc = { ...doc };
        // Value stays the same since it's not an array
        if (includeArrayIndex) {
          newDoc[includeArrayIndex] = null;
        }
        result.push(newDoc);
        continue;
      }

      // Handle empty arrays
      if (arrayValue.length === 0) {
        if (preserveNullAndEmpty) {
          const newDoc = { ...doc };
          // Remove the array field for empty arrays
          this.setNestedValue(newDoc, path, null);
          if (includeArrayIndex) {
            newDoc[includeArrayIndex] = null;
          }
          result.push(newDoc);
        }
        continue;
      }

      // Unwind the array
      for (let i = 0; i < arrayValue.length; i++) {
        const newDoc = this.deepClone(doc);
        this.setNestedValue(newDoc, path, arrayValue[i]);
        if (includeArrayIndex) {
          newDoc[includeArrayIndex] = i;
        }
        result.push(newDoc);
      }
    }

    return result;
  }

  /**
   * Execute $lookup stage - left outer join with another collection
   *
   * Since we're working with in-memory document arrays, this requires
   * the foreign collection to be provided. For now, this is a simplified
   * implementation that expects the foreign documents to be accessible.
   *
   * @param docs - Input documents
   * @param lookupSpec - Lookup specification
   * @returns Documents with joined data
   */
  private async executeLookup(
    docs: Document[],
    lookupSpec: { from: string; localField: string; foreignField: string; as: string; _foreignDocs?: Document[] }
  ): Promise<Document[]> {
    const { localField, foreignField, as, _foreignDocs } = lookupSpec;

    // If foreign docs are provided (for testing), use them
    // Otherwise, this would need database access which we don't have here
    if (!_foreignDocs) {
      // Return docs with empty arrays for the joined field
      return docs.map(doc => ({
        ...doc,
        [as]: []
      }));
    }

    return docs.map(doc => {
      const localValue = this.getNestedValue(doc, localField);
      const matches = _foreignDocs.filter(foreignDoc => {
        const foreignValue = this.getNestedValue(foreignDoc, foreignField);
        return this.valuesEqual(localValue, foreignValue);
      });

      return {
        ...doc,
        [as]: matches
      };
    });
  }

  /**
   * Execute $addFields/$set stage - add new fields or update existing
   *
   * @param docs - Input documents
   * @param fields - Fields to add/update
   * @returns Documents with new fields
   */
  private executeAddFields(docs: Document[], fields: Record<string, any>): Document[] {
    return docs.map(doc => {
      const result = { ...doc };

      for (const [field, value] of Object.entries(fields)) {
        // Handle field references and expressions
        if (typeof value === 'string' && value.startsWith('$')) {
          // Field reference
          const sourcePath = value.slice(1);
          this.setNestedValue(result, field, this.getNestedValue(doc, sourcePath));
        } else if (typeof value === 'object' && value !== null && this.isExpression(value)) {
          // Expression
          this.setNestedValue(result, field, this.evaluateExpression(doc, value));
        } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          // Nested object
          this.setNestedValue(result, field, this.evaluateNestedObject(doc, value));
        } else {
          // Literal value
          this.setNestedValue(result, field, value);
        }
      }

      return result;
    });
  }

  /**
   * Execute $unset stage - remove fields from documents
   *
   * The $unset stage is the inverse of $addFields/$set. It removes specified
   * fields from each document. Supports both single field (string) and
   * multiple fields (array) syntax, including nested field paths with dot notation.
   *
   * @param docs - Input documents
   * @param fields - Field name (string) or array of field names to remove
   * @returns Documents with specified fields removed
   */
  private executeUnset(docs: Document[], fields: string | string[]): Document[] {
    // Normalize to array
    const fieldsToRemove = Array.isArray(fields) ? fields : [fields];

    return docs.map(doc => {
      // Deep clone the document to avoid mutating the original
      const result = this.deepClone(doc);

      // Remove each specified field
      for (const field of fieldsToRemove) {
        this.removeNestedField(result, field);
      }

      return result;
    });
  }

  /**
   * Deep clone a document
   */
  private deepClone(doc: Document): Document {
    return JSON.parse(JSON.stringify(doc));
  }

  /**
   * Compare two values for equality (handles ObjectId, Date, etc.)
   */
  private valuesEqual(a: any, b: any): boolean {
    if (a === b) return true;
    if (a === null || b === null) return false;
    if (a === undefined || b === undefined) return false;

    // Handle ObjectId comparison
    if (typeof a === 'object' && typeof b === 'object') {
      if (a.toHexString && b.toHexString) {
        return a.toHexString() === b.toHexString();
      }
      if (a instanceof Date && b instanceof Date) {
        return a.getTime() === b.getTime();
      }
    }

    // String comparison for ObjectId-like values
    return String(a) === String(b);
  }

  /**
   * Execute $count stage - count documents and return single document with count
   *
   * @param docs - Input documents
   * @param fieldName - Name of the field to store the count
   * @returns Single document with the count
   */
  private executeCount(docs: Document[], fieldName: string): Document[] {
    return [{ [fieldName]: docs.length }];
  }

  /**
   * Execute $facet stage - process multiple aggregation pipelines in a single stage
   *
   * Each facet runs its own pipeline on the same input documents and produces
   * a separate output array. All facet results are returned in a single document.
   *
   * @param docs - Input documents
   * @param facetSpec - Object mapping field names to pipeline arrays
   * @returns Single document containing all facet results
   */
  private async executeFacet(
    docs: Document[],
    facetSpec: Record<string, AggregationStage[]>
  ): Promise<Document[]> {
    const result: Document = {};

    // Execute each facet pipeline independently
    for (const [fieldName, pipeline] of Object.entries(facetSpec)) {
      // Create a new executor for the sub-pipeline with a copy of the docs
      const subExecutor = new PipelineExecutor([...docs]);
      result[fieldName] = await subExecutor.execute(pipeline);
    }

    return [result];
  }

  /**
   * Execute $out stage - write documents to a specified collection
   *
   * Since PipelineExecutor operates on in-memory documents without direct database access,
   * this method returns the documents with metadata indicating the target collection.
   * The actual write operation should be handled by Collection.aggregate() after pipeline execution.
   *
   * @param docs - Input documents to write
   * @param outSpec - Collection name (string) or { db: string; coll: string } object
   * @returns Documents with $out metadata attached
   */
  private executeOut(docs: Document[], outSpec: string | { db: string; coll: string }): Document[] {
    // Normalize the output specification
    const outputTarget = typeof outSpec === 'string'
      ? { coll: outSpec }
      : { db: outSpec.db, coll: outSpec.coll };

    // Return the documents with metadata for the caller to handle the actual write
    // Deep clone documents to ensure independence from the input
    const result = docs.map(doc => this.deepClone(doc));

    // Attach metadata to indicate this is an $out result
    // Using a symbol-like property to avoid collision with user data
    Object.defineProperty(result, '__$out__', {
      value: outputTarget,
      enumerable: false,
      writable: false,
      configurable: false
    });

    return result;
  }

  /**
   * Get $out metadata from pipeline result if present
   * @param result - Result array from execute()
   * @returns The $out target specification or undefined
   */
  static getOutMetadata(result: Document[]): { db?: string; coll: string } | undefined {
    return (result as any).__$out__;
  }

  /**
   * Execute $merge stage - merge documents into a specified collection
   *
   * Similar to $out, but provides more control over how documents are merged
   * into the target collection. Supports different behaviors for matching
   * and non-matching documents.
   *
   * Since PipelineExecutor operates on in-memory documents without direct database access,
   * this method returns the documents with metadata indicating the target collection
   * and merge options. The actual merge operation should be handled by Collection.aggregate()
   * after pipeline execution.
   *
   * @param docs - Input documents to merge
   * @param mergeSpec - Collection name (string) or MergeStageOptions object
   * @returns Documents with $merge metadata attached
   */
  private executeMerge(docs: Document[], mergeSpec: string | MergeStageOptions): Document[] {
    // Normalize the merge specification
    let mergeOptions: {
      into: { db?: string; coll: string };
      on: string | string[];
      whenMatched: 'replace' | 'keepExisting' | 'merge' | 'fail';
      whenNotMatched: 'insert' | 'discard' | 'fail';
    };

    if (typeof mergeSpec === 'string') {
      // Simple form: just collection name
      mergeOptions = {
        into: { coll: mergeSpec },
        on: '_id',
        whenMatched: 'merge',
        whenNotMatched: 'insert'
      };
    } else {
      // Full form with options
      const intoSpec = mergeSpec.into;
      const into = typeof intoSpec === 'string'
        ? { coll: intoSpec }
        : { db: intoSpec.db, coll: intoSpec.coll };

      mergeOptions = {
        into,
        on: mergeSpec.on ?? '_id',
        whenMatched: mergeSpec.whenMatched ?? 'merge',
        whenNotMatched: mergeSpec.whenNotMatched ?? 'insert'
      };
    }

    // Return the documents with metadata for the caller to handle the actual merge
    // Deep clone documents to ensure independence from the input
    const result = docs.map(doc => this.deepClone(doc));

    // Attach metadata to indicate this is a $merge result
    // Using a symbol-like property to avoid collision with user data
    Object.defineProperty(result, '__$merge__', {
      value: mergeOptions,
      enumerable: false,
      writable: false,
      configurable: false
    });

    return result;
  }

  /**
   * Get $merge metadata from pipeline result if present
   * @param result - Result array from execute()
   * @returns The $merge options or undefined
   */
  static getMergeMetadata(result: Document[]): {
    into: { db?: string; coll: string };
    on: string | string[];
    whenMatched: 'replace' | 'keepExisting' | 'merge' | 'fail';
    whenNotMatched: 'insert' | 'discard' | 'fail';
  } | undefined {
    return (result as any).__$merge__;
  }

  /**
   * Execute $sample stage - randomly select documents
   *
   * Uses Fisher-Yates shuffle algorithm to randomly select documents.
   * If size is greater than or equal to the number of documents, all documents are returned.
   * If size is 0 or negative, an empty array is returned.
   *
   * @param docs - Input documents
   * @param sampleSpec - Sample specification with size
   * @returns Randomly selected documents
   */
  private executeSample(docs: Document[], sampleSpec: { size: number }): Document[] {
    const { size } = sampleSpec;

    // Handle edge cases
    if (size <= 0) {
      return [];
    }

    if (size >= docs.length) {
      // Return all documents (shuffled for consistency with random behavior)
      return this.shuffleArray([...docs]);
    }

    // Use Fisher-Yates shuffle to select 'size' random documents
    // We only need to shuffle the first 'size' elements
    const result = [...docs];

    for (let i = 0; i < size; i++) {
      // Random index from i to result.length - 1
      const randomIndex = i + Math.floor(Math.random() * (result.length - i));
      // Swap elements
      [result[i], result[randomIndex]] = [result[randomIndex], result[i]];
    }

    // Return only the first 'size' elements
    return result.slice(0, size);
  }

  /**
   * Shuffle an array using Fisher-Yates algorithm
   * @param array - Array to shuffle
   * @returns Shuffled array (same reference, modified in place)
   */
  private shuffleArray<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
      const randomIndex = Math.floor(Math.random() * (i + 1));
      [array[i], array[randomIndex]] = [array[randomIndex], array[i]];
    }
    return array;
  }

  /**
   * Execute $replaceRoot/$replaceWith stage - replace each document with a new root
   *
   * Replaces the input document with a new document specified by the newRoot expression.
   * The newRoot can be:
   * - A field path like "$embeddedDoc" that references an embedded document
   * - A computed expression that builds a new document structure
   *
   * Documents where newRoot evaluates to null/undefined are filtered out.
   *
   * @param docs - Input documents
   * @param newRoot - Expression defining the new document root
   * @returns Documents with replaced root
   */
  private executeReplaceRoot(docs: Document[], newRoot: any): Document[] {
    const result: Document[] = [];

    for (const doc of docs) {
      const newDoc = this.evaluateNewRoot(doc, newRoot);

      // Filter out documents where newRoot evaluates to null/undefined
      if (newDoc === null || newDoc === undefined) {
        continue;
      }

      // newRoot must evaluate to an object
      if (typeof newDoc !== 'object' || Array.isArray(newDoc)) {
        throw new Error('$replaceRoot/$replaceWith requires the new root to be an object');
      }

      result.push(newDoc);
    }

    return result;
  }

  /**
   * Evaluate the newRoot expression for $replaceRoot/$replaceWith
   *
   * @param doc - Source document
   * @param newRoot - Expression for the new root
   * @returns The evaluated new document
   */
  private evaluateNewRoot(doc: Document, newRoot: any): any {
    // Field reference - e.g., "$embeddedDoc"
    if (typeof newRoot === 'string' && newRoot.startsWith('$')) {
      const fieldPath = newRoot.slice(1);
      return this.getNestedValue(doc, fieldPath);
    }

    // Object expression - evaluate field references within
    if (typeof newRoot === 'object' && newRoot !== null && !Array.isArray(newRoot)) {
      // Check if it's an expression operator like $mergeObjects
      if (this.isExpression(newRoot)) {
        return this.evaluateReplaceRootExpression(doc, newRoot);
      }

      // It's a document template with field references
      return this.evaluateNestedObject(doc, newRoot);
    }

    // For other types (literals), return as-is
    return newRoot;
  }

  /**
   * Evaluate expression operators used in $replaceRoot context
   *
   * @param doc - Source document
   * @param expr - Expression object
   * @returns Evaluated result
   */
  private evaluateReplaceRootExpression(doc: Document, expr: Record<string, any>): any {
    const operator = Object.keys(expr)[0];
    const operand = expr[operator];

    switch (operator) {
      case '$mergeObjects':
        return this.evalMergeObjects(doc, operand);

      default:
        // Fall back to standard expression evaluation for other operators
        // or treat as nested object
        if (this.isExpression(expr)) {
          return this.evaluateExpression(doc, expr);
        }
        return this.evaluateNestedObject(doc, expr);
    }
  }

  /**
   * Evaluate $mergeObjects expression
   *
   * Combines multiple documents into a single document.
   * Later values overwrite earlier ones for the same field.
   *
   * @param doc - Source document
   * @param args - Array of documents/expressions to merge
   * @returns Merged document
   */
  private evalMergeObjects(doc: Document, args: any[]): Document {
    const result: Document = {};

    for (const arg of args) {
      let resolved: any;

      if (typeof arg === 'string' && arg.startsWith('$')) {
        // Field reference
        const fieldPath = arg.slice(1);
        resolved = this.getNestedValue(doc, fieldPath);
      } else if (typeof arg === 'object' && arg !== null) {
        if (this.isExpression(arg)) {
          resolved = this.evaluateReplaceRootExpression(doc, arg);
        } else {
          resolved = this.evaluateNestedObject(doc, arg);
        }
      } else {
        resolved = arg;
      }

      // Merge the resolved value if it's an object
      if (resolved && typeof resolved === 'object' && !Array.isArray(resolved)) {
        Object.assign(result, resolved);
      }
    }

    return result;
  }

  /**
   * Execute $sortByCount stage - group by expression and count, then sort by count descending
   *
   * The $sortByCount stage is equivalent to:
   * { $group: { _id: <expression>, count: { $sum: 1 } } }
   * { $sort: { count: -1 } }
   *
   * @param docs - Input documents
   * @param expression - Field path (e.g., "$status") or expression (e.g., { $toLower: "$status" })
   * @returns Documents with _id (the group value) and count fields, sorted by count descending
   */
  private executeSortByCount(docs: Document[], expression: string | Record<string, any>): Document[] {
    // Group documents by the expression and count them
    const groups = new Map<string, { value: any; count: number }>();

    for (const doc of docs) {
      // Evaluate the expression to get the group value
      const groupValue = this.evaluateSortByCountExpression(doc, expression);

      // Convert to a string key for the map (handle null/undefined specially)
      const key = groupValue === null ? '__null__' :
                  groupValue === undefined ? '__undefined__' :
                  JSON.stringify(groupValue);

      if (!groups.has(key)) {
        groups.set(key, { value: groupValue, count: 0 });
      }
      groups.get(key)!.count++;
    }

    // Convert to result documents
    const results: Document[] = [];
    for (const [, group] of groups) {
      results.push({
        _id: group.value,
        count: group.count
      });
    }

    // Sort by count descending
    results.sort((a, b) => b.count - a.count);

    return results;
  }

  /**
   * Evaluate the expression for $sortByCount
   *
   * @param doc - Source document
   * @param expression - Field path or expression object
   * @returns The evaluated value
   */
  private evaluateSortByCountExpression(doc: Document, expression: string | Record<string, any>): any {
    // Field reference - e.g., "$status"
    if (typeof expression === 'string' && expression.startsWith('$')) {
      const fieldPath = expression.slice(1);
      return this.getNestedValue(doc, fieldPath);
    }

    // Expression object - e.g., { $toLower: "$status" }
    if (typeof expression === 'object' && expression !== null) {
      if (this.isExpression(expression)) {
        return this.evaluateExpression(doc, expression);
      }
      // Treat as compound key (like $group _id with object)
      const result: Record<string, any> = {};
      for (const [key, value] of Object.entries(expression)) {
        if (typeof value === 'string' && value.startsWith('$')) {
          const fieldPath = value.slice(1);
          result[key] = this.getNestedValue(doc, fieldPath);
        } else if (typeof value === 'object' && value !== null && this.isExpression(value)) {
          result[key] = this.evaluateExpression(doc, value);
        } else {
          result[key] = value;
        }
      }
      return result;
    }

    // Literal value
    return expression;
  }

  /**
   * Execute $bucket stage - categorize documents into groups based on boundaries
   *
   * The $bucket stage groups documents into buckets based on the value of a specified
   * expression, using the provided boundary array to determine bucket ranges.
   * Each bucket's _id is the lower boundary of the range.
   *
   * @param docs - Input documents
   * @param bucketSpec - Bucket specification containing groupBy, boundaries, optional default, and optional output
   * @returns Documents representing each bucket with _id and accumulated output fields
   */
  private executeBucket(
    docs: Document[],
    bucketSpec: { groupBy: any; boundaries: any[]; default?: any; output?: Record<string, any> }
  ): Document[] {
    const { groupBy, boundaries, default: defaultBucket, output } = bucketSpec;

    // Validate boundaries
    if (!Array.isArray(boundaries) || boundaries.length < 2) {
      throw new Error('$bucket requires at least 2 boundary values');
    }

    // Verify boundaries are in ascending order
    for (let i = 1; i < boundaries.length; i++) {
      if (boundaries[i] <= boundaries[i - 1]) {
        throw new Error('$bucket boundaries must be in ascending order');
      }
    }

    // Create buckets map: key is the lower boundary (or 'default'), value is array of docs
    const buckets = new Map<string, Document[]>();

    // Initialize buckets for each boundary range
    for (let i = 0; i < boundaries.length - 1; i++) {
      buckets.set(JSON.stringify(boundaries[i]), []);
    }

    // If default is specified, initialize default bucket
    if (defaultBucket !== undefined) {
      buckets.set('__default__', []);
    }

    // Categorize each document into a bucket
    for (const doc of docs) {
      const value = this.evaluateBucketGroupBy(doc, groupBy);
      const bucketKey = this.findBucketKey(value, boundaries, defaultBucket);

      if (bucketKey === null) {
        // Value is outside boundaries and no default specified
        throw new Error(
          `$bucket could not find a matching branch for an input, and no default was specified. ` +
          `Value: ${JSON.stringify(value)} is outside the boundaries.`
        );
      }

      if (!buckets.has(bucketKey)) {
        buckets.set(bucketKey, []);
      }
      buckets.get(bucketKey)!.push(doc);
    }

    // Build result documents
    const results: Document[] = [];

    // Process regular buckets in boundary order
    for (let i = 0; i < boundaries.length - 1; i++) {
      const bucketKey = JSON.stringify(boundaries[i]);
      const bucketDocs = buckets.get(bucketKey) || [];

      // Only include buckets with documents (or all if we want empty buckets - MongoDB includes empty ones)
      // MongoDB includes buckets even if empty, so we include all
      const result = this.buildBucketResult(boundaries[i], bucketDocs, output);
      results.push(result);
    }

    // Process default bucket if it exists and has documents
    if (defaultBucket !== undefined && buckets.has('__default__')) {
      const defaultDocs = buckets.get('__default__')!;
      if (defaultDocs.length > 0) {
        const result = this.buildBucketResult(defaultBucket, defaultDocs, output);
        results.push(result);
      }
    }

    return results;
  }

  /**
   * Evaluate the groupBy expression for $bucket
   *
   * @param doc - Source document
   * @param groupBy - Field path or expression
   * @returns The evaluated value
   */
  private evaluateBucketGroupBy(doc: Document, groupBy: any): any {
    // Field reference - e.g., "$price"
    if (typeof groupBy === 'string' && groupBy.startsWith('$')) {
      const fieldPath = groupBy.slice(1);
      return this.getNestedValue(doc, fieldPath);
    }

    // Expression object
    if (typeof groupBy === 'object' && groupBy !== null) {
      if (this.isExpression(groupBy)) {
        return this.evaluateExpression(doc, groupBy);
      }
    }

    // Literal value
    return groupBy;
  }

  /**
   * Find which bucket a value belongs to based on boundaries
   *
   * @param value - The value to categorize
   * @param boundaries - Array of boundary values in ascending order
   * @param hasDefault - Whether a default bucket is specified
   * @returns The bucket key (JSON stringified boundary) or '__default__' or null
   */
  private findBucketKey(value: any, boundaries: any[], hasDefault: any): string | null {
    // Handle null/undefined values
    if (value === null || value === undefined) {
      return hasDefault !== undefined ? '__default__' : null;
    }

    // Check if value falls within any bucket range
    // Buckets are [lower, upper) - lower inclusive, upper exclusive
    for (let i = 0; i < boundaries.length - 1; i++) {
      const lower = boundaries[i];
      const upper = boundaries[i + 1];

      if (value >= lower && value < upper) {
        return JSON.stringify(lower);
      }
    }

    // Value is outside boundaries
    if (hasDefault !== undefined) {
      return '__default__';
    }

    return null;
  }

  /**
   * Build the result document for a bucket
   *
   * @param bucketId - The _id for this bucket (lower boundary or default value)
   * @param docs - Documents in this bucket
   * @param output - Optional output specification with accumulators
   * @returns The bucket result document
   */
  private buildBucketResult(bucketId: any, docs: Document[], output?: Record<string, any>): Document {
    const result: Document = { _id: bucketId };

    if (output) {
      // Apply each accumulator from the output specification
      for (const [field, accumExpr] of Object.entries(output)) {
        result[field] = this.applyAccumulator(docs, accumExpr);
      }
    } else {
      // Default output is just count
      result.count = docs.length;
    }

    return result;
  }

  /**
   * Execute $bucketAuto stage - automatically determine bucket boundaries
   *
   * The $bucketAuto stage automatically determines bucket boundaries to evenly
   * distribute documents into a specified number of buckets. Unlike $bucket,
   * boundaries are computed automatically based on the data distribution.
   *
   * Output format:
   * { _id: { min: <minValue>, max: <maxValue> }, count: <number>, ... }
   *
   * @param docs - Input documents
   * @param bucketAutoSpec - BucketAuto specification containing groupBy, buckets, optional output, and optional granularity
   * @returns Documents representing each bucket with _id: { min, max } and accumulated output fields
   */
  private executeBucketAuto(
    docs: Document[],
    bucketAutoSpec: { groupBy: any; buckets: number; output?: Record<string, any>; granularity?: string }
  ): Document[] {
    const { groupBy, buckets: numBuckets, output } = bucketAutoSpec;

    // Validate number of buckets
    if (typeof numBuckets !== 'number' || numBuckets < 1) {
      throw new Error('$bucketAuto requires buckets to be a positive integer');
    }

    // Extract and sort values, separating out null/undefined
    const valueDocPairs: Array<{ value: any; doc: Document }> = [];
    const nullDocs: Document[] = [];

    for (const doc of docs) {
      const value = this.evaluateBucketGroupBy(doc, groupBy);

      if (value === null || value === undefined) {
        nullDocs.push(doc);
      } else {
        valueDocPairs.push({ value, doc });
      }
    }

    // Sort by value
    valueDocPairs.sort((a, b) => this.compareForSort(a.value, b.value));

    // Handle edge cases
    if (valueDocPairs.length === 0) {
      // No valid values - if we have null docs, put them in one bucket
      if (nullDocs.length > 0) {
        return [this.buildBucketAutoResult(null, null, nullDocs, output)];
      }
      // Empty collection - return empty array
      return [];
    }

    // Calculate actual number of buckets (can't have more buckets than documents)
    const actualBuckets = Math.min(numBuckets, valueDocPairs.length);

    // Distribute documents into buckets
    const bucketResults: Document[] = [];
    const docsPerBucket = valueDocPairs.length / actualBuckets;

    for (let i = 0; i < actualBuckets; i++) {
      // Calculate start and end indices for this bucket
      const startIdx = Math.round(i * docsPerBucket);
      const endIdx = Math.round((i + 1) * docsPerBucket);

      // Get documents for this bucket
      const bucketPairs = valueDocPairs.slice(startIdx, endIdx);

      if (bucketPairs.length === 0) {
        continue;
      }

      // Determine min and max for this bucket
      const minValue = bucketPairs[0].value;
      // For the last bucket, max is the max value in the bucket (inclusive)
      // For other buckets, max is the min value of the next bucket (exclusive)
      let maxValue: any;

      if (i === actualBuckets - 1) {
        // Last bucket - max is the highest value in this bucket
        maxValue = bucketPairs[bucketPairs.length - 1].value;
      } else {
        // Not the last bucket - max is the first value of the next bucket
        const nextStartIdx = Math.round((i + 1) * docsPerBucket);
        if (nextStartIdx < valueDocPairs.length) {
          maxValue = valueDocPairs[nextStartIdx].value;
        } else {
          maxValue = bucketPairs[bucketPairs.length - 1].value;
        }
      }

      // Extract just the documents
      const bucketDocs = bucketPairs.map(pair => pair.doc);

      // Build the result
      bucketResults.push(this.buildBucketAutoResult(minValue, maxValue, bucketDocs, output));
    }

    // Handle null/undefined values - they go into a separate bucket if present
    // MongoDB puts null values in the first bucket, but we'll add them as a separate bucket
    // at the start if there are any
    if (nullDocs.length > 0) {
      // Add null documents to the first bucket
      if (bucketResults.length > 0) {
        // Merge null docs into first bucket
        const firstBucket = bucketResults[0];
        const firstBucketDocs = [...nullDocs];

        // Find all docs that were in the first bucket
        const startIdx = 0;
        const endIdx = Math.round(docsPerBucket);
        for (let j = startIdx; j < endIdx && j < valueDocPairs.length; j++) {
          firstBucketDocs.push(valueDocPairs[j].doc);
        }

        // Rebuild the first bucket with null as min
        bucketResults[0] = this.buildBucketAutoResult(
          null,
          firstBucket._id.max,
          firstBucketDocs,
          output
        );
      } else {
        // Only null values
        bucketResults.push(this.buildBucketAutoResult(null, null, nullDocs, output));
      }
    }

    return bucketResults;
  }

  /**
   * Build the result document for a $bucketAuto bucket
   *
   * @param min - The minimum value for this bucket
   * @param max - The maximum value for this bucket
   * @param docs - Documents in this bucket
   * @param output - Optional output specification with accumulators
   * @returns The bucket result document with _id: { min, max }
   */
  private buildBucketAutoResult(
    min: any,
    max: any,
    docs: Document[],
    output?: Record<string, any>
  ): Document {
    const result: Document = {
      _id: { min, max }
    };

    if (output) {
      // Apply each accumulator from the output specification
      for (const [field, accumExpr] of Object.entries(output)) {
        result[field] = this.applyAccumulator(docs, accumExpr);
      }
    } else {
      // Default output is just count
      result.count = docs.length;
    }

    return result;
  }

  /**
   * Execute $redact stage - restrict document content based on document data
   *
   * The $redact stage processes each document at every level (document, embedded
   * documents, arrays) and determines whether to:
   * - $$DESCEND: Keep this level and continue checking nested documents
   * - $$PRUNE: Remove this level entirely
   * - $$KEEP: Keep this level and all nested content without further checking
   *
   * @param docs - Input documents
   * @param redactExpr - The redact expression (typically $cond)
   * @returns Documents with redacted content
   */
  private executeRedact(docs: Document[], redactExpr: any): Document[] {
    const results: Document[] = [];

    for (const doc of docs) {
      const redactedDoc = this.redactDocument(doc, redactExpr);
      if (redactedDoc !== null) {
        results.push(redactedDoc);
      }
    }

    return results;
  }

  /**
   * Recursively redact a document based on the redact expression
   *
   * @param doc - Document or nested document to redact
   * @param redactExpr - The redact expression
   * @returns Redacted document, or null if pruned
   */
  private redactDocument(doc: Document, redactExpr: any): Document | null {
    // Evaluate the redact expression against this document
    const result = this.evaluateRedactExpression(doc, redactExpr);

    if (result === '$$PRUNE') {
      // Remove this document entirely
      return null;
    }

    if (result === '$$KEEP') {
      // Keep this document and all nested content as-is
      return this.deepClone(doc);
    }

    if (result === '$$DESCEND') {
      // Keep this level but check nested documents
      const redactedDoc: Document = {};

      for (const [key, value] of Object.entries(doc)) {
        if (value === null || value === undefined) {
          redactedDoc[key] = value;
        } else if (Array.isArray(value)) {
          // Process array elements
          const redactedArray = this.redactArray(value, redactExpr);
          redactedDoc[key] = redactedArray;
        } else if (typeof value === 'object') {
          // Recursively process nested documents
          const redactedNested = this.redactDocument(value, redactExpr);
          if (redactedNested !== null) {
            redactedDoc[key] = redactedNested;
          }
          // If null, the nested document was pruned, so we skip adding it
        } else {
          // Primitive value - keep as-is
          redactedDoc[key] = value;
        }
      }

      return redactedDoc;
    }

    // Invalid result - throw error
    throw new Error(
      `$redact expression must evaluate to $$DESCEND, $$PRUNE, or $$KEEP, got: ${JSON.stringify(result)}`
    );
  }

  /**
   * Redact array elements
   *
   * @param arr - Array to redact
   * @param redactExpr - The redact expression
   * @returns Redacted array
   */
  private redactArray(arr: any[], redactExpr: any): any[] {
    const result: any[] = [];

    for (const item of arr) {
      if (item === null || item === undefined) {
        result.push(item);
      } else if (Array.isArray(item)) {
        // Nested array - recursively process
        result.push(this.redactArray(item, redactExpr));
      } else if (typeof item === 'object') {
        // Object in array - apply redaction
        const redactedItem = this.redactDocument(item, redactExpr);
        if (redactedItem !== null) {
          result.push(redactedItem);
        }
        // If null, the item was pruned
      } else {
        // Primitive value - keep as-is
        result.push(item);
      }
    }

    return result;
  }

  /**
   * Evaluate a redact expression against a document
   *
   * The expression is typically a $cond expression that returns one of the
   * system variables: $$DESCEND, $$PRUNE, or $$KEEP
   *
   * @param doc - Document to evaluate against
   * @param expr - The redact expression
   * @returns One of: '$$DESCEND', '$$PRUNE', '$$KEEP'
   */
  private evaluateRedactExpression(doc: Document, expr: any): string {
    // Handle direct system variable strings
    if (typeof expr === 'string') {
      if (expr === '$$DESCEND' || expr === '$$PRUNE' || expr === '$$KEEP') {
        return expr;
      }
      // Field reference that should resolve to a system variable
      if (expr.startsWith('$') && !expr.startsWith('$$')) {
        const value = this.resolveValue(doc, expr);
        if (value === '$$DESCEND' || value === '$$PRUNE' || value === '$$KEEP') {
          return value;
        }
      }
      return expr;
    }

    // Handle expression objects
    if (typeof expr === 'object' && expr !== null) {
      const operator = Object.keys(expr)[0];

      if (operator === '$cond') {
        return this.evaluateRedactCond(doc, expr.$cond);
      }

      if (operator === '$switch') {
        return this.evaluateRedactSwitch(doc, expr.$switch);
      }

      // For other expressions, evaluate and expect a system variable result
      const result = this.evaluateRedactOperator(doc, expr);
      return result;
    }

    throw new Error(`Invalid $redact expression: ${JSON.stringify(expr)}`);
  }

  /**
   * Evaluate $cond expression for $redact
   *
   * @param doc - Document to evaluate against
   * @param condExpr - The $cond expression (array form or object form)
   * @returns One of: '$$DESCEND', '$$PRUNE', '$$KEEP'
   */
  private evaluateRedactCond(doc: Document, condExpr: any): string {
    let ifExpr: any;
    let thenExpr: any;
    let elseExpr: any;

    // Handle array form: [$condition, $thenValue, $elseValue]
    if (Array.isArray(condExpr)) {
      [ifExpr, thenExpr, elseExpr] = condExpr;
    } else {
      // Object form: { if: ..., then: ..., else: ... }
      ifExpr = condExpr.if;
      thenExpr = condExpr.then;
      elseExpr = condExpr.else;
    }

    // Evaluate the condition
    const conditionResult = this.evaluateCondition(doc, ifExpr);

    // Return the appropriate branch
    if (conditionResult) {
      return this.evaluateRedactExpression(doc, thenExpr);
    } else {
      return this.evaluateRedactExpression(doc, elseExpr);
    }
  }

  /**
   * Evaluate $switch expression for $redact
   *
   * @param doc - Document to evaluate against
   * @param switchExpr - The $switch expression
   * @returns One of: '$$DESCEND', '$$PRUNE', '$$KEEP'
   */
  private evaluateRedactSwitch(doc: Document, switchExpr: { branches: Array<{ case: any; then: any }>; default?: any }): string {
    const { branches, default: defaultExpr } = switchExpr;

    for (const branch of branches) {
      const caseResult = this.evaluateCondition(doc, branch.case);
      if (caseResult) {
        return this.evaluateRedactExpression(doc, branch.then);
      }
    }

    // No case matched - use default
    if (defaultExpr !== undefined) {
      return this.evaluateRedactExpression(doc, defaultExpr);
    }

    throw new Error('$switch did not match any case and no default was specified');
  }

  /**
   * Evaluate a condition expression (returns boolean)
   *
   * @param doc - Document to evaluate against
   * @param condExpr - The condition expression
   * @returns Boolean result of the condition
   */
  private evaluateCondition(doc: Document, condExpr: any): boolean {
    // Handle comparison operators
    if (typeof condExpr === 'object' && condExpr !== null) {
      const operator = Object.keys(condExpr)[0];

      switch (operator) {
        case '$eq':
          return this.evalComparisonOp(doc, condExpr.$eq, (a, b) => this.valuesEqual(a, b));
        case '$ne':
          return this.evalComparisonOp(doc, condExpr.$ne, (a, b) => !this.valuesEqual(a, b));
        case '$gt':
          return this.evalComparisonOp(doc, condExpr.$gt, (a, b) => a > b);
        case '$gte':
          return this.evalComparisonOp(doc, condExpr.$gte, (a, b) => a >= b);
        case '$lt':
          return this.evalComparisonOp(doc, condExpr.$lt, (a, b) => a < b);
        case '$lte':
          return this.evalComparisonOp(doc, condExpr.$lte, (a, b) => a <= b);
        case '$in':
          return this.evalInOp(doc, condExpr.$in);
        case '$nin':
          return !this.evalInOp(doc, condExpr.$nin);
        case '$and':
          return this.evalLogicalAnd(doc, condExpr.$and);
        case '$or':
          return this.evalLogicalOr(doc, condExpr.$or);
        case '$not':
          return !this.evaluateCondition(doc, condExpr.$not);
        case '$ifNull':
          return this.evalIfNull(doc, condExpr.$ifNull) !== null;
        default:
          // Check if it evaluates to a truthy value
          const result = this.evaluateRedactOperator(doc, condExpr);
          return Boolean(result);
      }
    }

    // Resolve field reference or literal
    const value = this.resolveValue(doc, condExpr);
    return Boolean(value);
  }

  /**
   * Evaluate comparison operator (returns boolean)
   */
  private evalComparisonOp(doc: Document, args: any[], comparator: (a: any, b: any) => boolean): boolean {
    if (!Array.isArray(args) || args.length !== 2) {
      throw new Error('Comparison operators require exactly 2 arguments');
    }
    const left = this.resolveValue(doc, args[0]);
    const right = this.resolveValue(doc, args[1]);
    return comparator(left, right);
  }

  /**
   * Evaluate $in operator
   */
  private evalInOp(doc: Document, args: any[]): boolean {
    if (!Array.isArray(args) || args.length !== 2) {
      throw new Error('$in requires exactly 2 arguments');
    }
    const value = this.resolveValue(doc, args[0]);
    const array = this.resolveValue(doc, args[1]);

    if (!Array.isArray(array)) {
      return false;
    }

    return array.some(item => this.valuesEqual(value, item));
  }

  /**
   * Evaluate $and operator
   */
  private evalLogicalAnd(doc: Document, conditions: any[]): boolean {
    if (!Array.isArray(conditions)) {
      throw new Error('$and requires an array of conditions');
    }
    return conditions.every(cond => this.evaluateCondition(doc, cond));
  }

  /**
   * Evaluate $or operator
   */
  private evalLogicalOr(doc: Document, conditions: any[]): boolean {
    if (!Array.isArray(conditions)) {
      throw new Error('$or requires an array of conditions');
    }
    return conditions.some(cond => this.evaluateCondition(doc, cond));
  }

  /**
   * Evaluate $ifNull operator
   */
  private evalIfNull(doc: Document, args: any[]): any {
    if (!Array.isArray(args) || args.length < 2) {
      throw new Error('$ifNull requires at least 2 arguments');
    }

    for (let i = 0; i < args.length - 1; i++) {
      const value = this.resolveValue(doc, args[i]);
      if (value !== null && value !== undefined) {
        return value;
      }
    }

    // Return the last argument (the replacement value)
    return this.resolveValue(doc, args[args.length - 1]);
  }

  /**
   * Evaluate other operators in redact context
   */
  private evaluateRedactOperator(doc: Document, expr: Record<string, any>): any {
    const operator = Object.keys(expr)[0];
    const operand = expr[operator];

    switch (operator) {
      case '$ifNull':
        return this.evalIfNull(doc, operand);

      case '$setUnion':
      case '$setIntersection':
        // Set operations - evaluate and return result
        return this.evaluateSetOperation(doc, operator, operand);

      default:
        // Try standard expression evaluation
        try {
          return this.evaluateExpression(doc, expr);
        } catch {
          // If it fails, return the expression as-is
          return expr;
        }
    }
  }

  /**
   * Evaluate set operations
   */
  private evaluateSetOperation(doc: Document, operator: string, args: any[]): any[] {
    const sets = args.map(arg => {
      const resolved = this.resolveValue(doc, arg);
      return Array.isArray(resolved) ? resolved : [resolved];
    });

    if (operator === '$setUnion') {
      const result = new Set<string>();
      const values: any[] = [];

      for (const set of sets) {
        for (const item of set) {
          const key = JSON.stringify(item);
          if (!result.has(key)) {
            result.add(key);
            values.push(item);
          }
        }
      }

      return values;
    }

    if (operator === '$setIntersection') {
      if (sets.length === 0) return [];

      const result: any[] = [];
      const firstSet = sets[0];

      for (const item of firstSet) {
        const key = JSON.stringify(item);
        const inAllSets = sets.every(set =>
          set.some(s => JSON.stringify(s) === key)
        );
        if (inAllSets) {
          result.push(item);
        }
      }

      return result;
    }

    return [];
  }
}
