import { parseNumber } from './transforms/transforms.js';

export type ComparisonOperator = '>' | '<' | '>=' | '<=' | '=' | '!=';

export interface ColumnFilterCriteria {
  column?: string; // empty or undefined means all columns
  query: string;
}

export interface SortCriteria {
  column: string;
  direction: 'asc' | 'desc';
}

/**
 * Parses user search query for comparison operators like '> 100', '<= 50', '= Active', '!= Pending'.
 */
export function parseFilterExpression(query: string): {
  operator: ComparisonOperator | 'contains';
  operand: string;
} {
  const trimmed = query.trim();
  const match = trimmed.match(/^(\>=|\<=|!=|=|\>|\<)\s*(.*)$/);
  if (match) {
    return {
      operator: match[1] as ComparisonOperator,
      operand: match[2].trim(),
    };
  }
  return {
    operator: 'contains',
    operand: trimmed,
  };
}

/**
 * Tests whether a single record field matches the operator and operand.
 */
export function matchesFieldCondition(
  value: unknown,
  operator: ComparisonOperator | 'contains',
  operand: string
): boolean {
  if (operator === 'contains') {
    if (!operand) return true;
    if (value === null || value === undefined) return false;
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return str.toLowerCase().includes(operand.toLowerCase());
  }

  // Exact equality
  if (operator === '=') {
    if (value === null || value === undefined) return operand === '';
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return str.toLowerCase() === operand.toLowerCase();
  }

  // Inequality
  if (operator === '!=') {
    if (value === null || value === undefined) return operand !== '';
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return str.toLowerCase() !== operand.toLowerCase();
  }

  // Numeric comparisons (>, <, >=, <=)
  const targetNum = parseNumber(operand);
  if (targetNum === null) return false;

  const fieldNum = parseNumber(value);
  if (fieldNum === null) return false;

  switch (operator) {
    case '>':
      return fieldNum > targetNum;
    case '<':
      return fieldNum < targetNum;
    case '>=':
      return fieldNum >= targetNum;
    case '<=':
      return fieldNum <= targetNum;
    default:
      return false;
  }
}

/**
 * Filter records based on column criteria and optional numeric/string operators.
 */
export function filterRecords(
  rows: Array<Record<string, unknown>>,
  filter: ColumnFilterCriteria
): Array<Record<string, unknown>> {
  if (!filter.query.trim()) return rows;

  const { operator, operand } = parseFilterExpression(filter.query);
  const targetColumn = filter.column?.trim();

  return rows.filter((row) => {
    if (targetColumn) {
      return matchesFieldCondition(row[targetColumn], operator, operand);
    }

    // When searching across all columns:
    // If user provided a numeric comparison like "> 100", check any numeric column
    if (operator === '>' || operator === '<' || operator === '>=' || operator === '<=') {
      return Object.values(row).some((val) => matchesFieldCondition(val, operator, operand));
    }

    // Default contains search across all values in the record
    return Object.values(row).some((val) => matchesFieldCondition(val, operator, operand));
  });
}

/**
 * Sorts records by a chosen column in ascending or descending direction.
 * Numbers sort numerically; strings sort alphabetically with natural order.
 */
export function sortRecords(
  rows: Array<Record<string, unknown>>,
  sort?: SortCriteria | null
): Array<Record<string, unknown>> {
  if (!sort) return rows;

  const { column, direction } = sort;
  const copy = [...rows];

  copy.sort((a, b) => {
    const valA = a[column];
    const valB = b[column];

    if (valA === valB) return 0;
    // Push missing / null / empty to the end regardless of direction
    if (valA === undefined || valA === null || valA === '') return 1;
    if (valB === undefined || valB === null || valB === '') return -1;

    const numA = typeof valA === 'number' ? valA : parseNumber(valA);
    const numB = typeof valB === 'number' ? valB : parseNumber(valB);

    if (numA !== null && numB !== null) {
      return direction === 'asc' ? numA - numB : numB - numA;
    }

    const strA = String(valA).toLowerCase();
    const strB = String(valB).toLowerCase();
    const comp = strA.localeCompare(strB, undefined, { numeric: true });
    return direction === 'asc' ? comp : -comp;
  });

  return copy;
}

/**
 * Filter and sort records in a single deterministic pass.
 */
export function filterAndSortRecords(
  rows: Array<Record<string, unknown>>,
  filter: ColumnFilterCriteria,
  sort?: SortCriteria | null
): Array<Record<string, unknown>> {
  const filtered = filterRecords(rows, filter);
  return sort ? sortRecords(filtered, sort) : filtered;
}

