import type { DatabaseConnection } from './migrator.js';

export type WhereOperator = {
  $like?: string;
  $gt?: any;
  $gte?: any;
  $lt?: any;
  $lte?: any;
  $ne?: any;
};

export type WhereValue = any | WhereOperator;

export type WhereCondition = {
  [column: string]: WhereValue;
};

export interface QueryOptions {
  where?: WhereCondition;
  orderBy?: string;
  limit?: number;
  offset?: number;
}

const SAFE_SQL_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

function assertSqlIdent(name: string, kind: string): string {
  if (!SAFE_SQL_IDENT.test(name)) {
    throw new Error(`Invalid SQL ${kind}: "${name}"`);
  }
  return `"${name}"`;
}

function sanitizeOrderBy(orderBy: string): string {
  const parts = orderBy.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Invalid SQL ORDER BY clause');
  return parts
    .map((part) => {
      const tokens = part.split(/\s+/);
      if (tokens.length > 2) throw new Error(`Invalid SQL ORDER BY term: "${part}"`);
      const col = assertSqlIdent(tokens[0].replace(/^"|"$/g, ''), 'column');
      if (tokens.length === 1) return col;
      const dir = tokens[1].toUpperCase();
      if (dir !== 'ASC' && dir !== 'DESC') throw new Error(`Invalid SQL ORDER BY direction: "${tokens[1]}"`);
      return `${col} ${dir}`;
    })
    .join(', ');
}

export class TableRepository<T extends Record<string, any>> {
  constructor(
    protected readonly db: DatabaseConnection,
    public readonly tableName: string
  ) {
    assertSqlIdent(tableName, 'table');
  }

  private buildWhere(where?: WhereCondition): { sql: string; params: any[] } {
    if (!where || Object.keys(where).length === 0) {
      return { sql: '', params: [] };
    }
    const clauses: string[] = [];
    const params: any[] = [];
    for (const [col, val] of Object.entries(where)) {
      const qCol = assertSqlIdent(col, 'column');
      if (val === null) {
        clauses.push(`${qCol} IS NULL`);
      } else if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
        if ('$like' in val && val.$like !== undefined) {
          clauses.push(`${qCol} LIKE ?`);
          params.push(val.$like);
        }
        if ('$gte' in val && val.$gte !== undefined) {
          clauses.push(`${qCol} >= ?`);
          params.push(val.$gte);
        }
        if ('$gt' in val && val.$gt !== undefined) {
          clauses.push(`${qCol} > ?`);
          params.push(val.$gt);
        }
        if ('$lte' in val && val.$lte !== undefined) {
          clauses.push(`${qCol} <= ?`);
          params.push(val.$lte);
        }
        if ('$lt' in val && val.$lt !== undefined) {
          clauses.push(`${qCol} < ?`);
          params.push(val.$lt);
        }
        if ('$ne' in val && val.$ne !== undefined) {
          if (val.$ne === null) {
            clauses.push(`${qCol} IS NOT NULL`);
          } else {
            clauses.push(`${qCol} != ?`);
            params.push(val.$ne);
          }
        }
      } else {
        clauses.push(`${qCol} = ?`);
        params.push(val);
      }
    }
    return { sql: ` WHERE ${clauses.join(' AND ')}`, params };
  }

  find(options: QueryOptions = {}): T[] {
    const { sql: whereSql, params } = this.buildWhere(options.where);
    let query = `SELECT * FROM "${this.tableName}"${whereSql}`;
    if (options.orderBy) {
      query += ` ORDER BY ${sanitizeOrderBy(options.orderBy)}`;
    }
    if (options.limit !== undefined) {
      query += ` LIMIT ${Number(options.limit)}`;
    }
    if (options.offset !== undefined) {
      query += ` OFFSET ${Number(options.offset)}`;
    }
    return this.db.prepare(query).all(...params) as T[];
  }

  findOne(where: WhereCondition): T | null {
    const rows = this.find({ where, limit: 1 });
    return rows.length > 0 ? rows[0] : null;
  }

  findById(id: any, idColumn: string = 'id'): T | null {
    return this.findOne({ [idColumn]: id });
  }

  count(where?: WhereCondition): number {
    const { sql: whereSql, params } = this.buildWhere(where);
    const row = this.db.prepare(`SELECT COUNT(*) AS count FROM "${this.tableName}"${whereSql}`).get(...params) as { count: number };
    return row?.count ?? 0;
  }

  insert(data: Partial<T>): { lastInsertRowid: number | bigint; changes: number } {
    const keys = Object.keys(data);
    if (keys.length === 0) {
      throw new Error(`Cannot insert empty record into ${this.tableName}`);
    }
    const cols = keys.map((k) => assertSqlIdent(k, 'column')).join(', ');
    const placeholders = keys.map(() => '?').join(', ');
    const params = keys.map((k) => data[k]);

    const res = this.db.prepare(`INSERT INTO "${this.tableName}" (${cols}) VALUES (${placeholders})`).run(...params);
    return {
      lastInsertRowid: res.lastInsertRowid,
      changes: Number(res.changes),
    };
  }

  insertMany(records: Partial<T>[]): void {
    if (records.length === 0) return;
    const run = () => {
      for (const rec of records) {
        this.insert(rec);
      }
    };
    if (typeof this.db.transaction === 'function') {
      this.db.transaction(run)();
    } else {
      run();
    }
  }

  upsert(
    data: Partial<T>,
    conflictColumn: string | string[],
    updateColumns?: string[]
  ): { lastInsertRowid: number | bigint; changes: number } {
    const keys = Object.keys(data);
    const cols = keys.map((k) => assertSqlIdent(k, 'column')).join(', ');
    const placeholders = keys.map(() => '?').join(', ');
    const params = keys.map((k) => data[k]);

    const conflictCols = Array.isArray(conflictColumn) ? conflictColumn : [conflictColumn];
    const conflictTarget = conflictCols.map((c) => `"${c}"`).join(', ');

    const updatesList = (updateColumns ?? keys.filter((k) => !conflictCols.includes(k)))
      .map((k) => `"${k}" = excluded."${k}"`);

    const sql = updatesList.length > 0
      ? `INSERT INTO "${this.tableName}" (${cols}) VALUES (${placeholders}) ON CONFLICT(${conflictTarget}) DO UPDATE SET ${updatesList.join(', ')}`
      : `INSERT INTO "${this.tableName}" (${cols}) VALUES (${placeholders}) ON CONFLICT(${conflictTarget}) DO NOTHING`;

    const res = this.db.prepare(sql).run(...params);
    return {
      lastInsertRowid: res.lastInsertRowid,
      changes: Number(res.changes),
    };
  }

  update(where: WhereCondition, data: Partial<T>): number {
    const updateKeys = Object.keys(data);
    if (updateKeys.length === 0) return 0;

    const setClauses = updateKeys.map((k) => `"${k}" = ?`).join(', ');
    const setParams = updateKeys.map((k) => data[k]);

    const { sql: whereSql, params: whereParams } = this.buildWhere(where);
    if (!whereSql) {
      throw new Error(`Update requires where condition on ${this.tableName}`);
    }

    const res = this.db.prepare(`UPDATE "${this.tableName}" SET ${setClauses}${whereSql}`).run(...setParams, ...whereParams);
    return Number(res.changes);
  }

  delete(where: WhereCondition): number {
    const { sql: whereSql, params } = this.buildWhere(where);
    if (!whereSql) {
      throw new Error(`Delete requires where condition on ${this.tableName}`);
    }
    const res = this.db.prepare(`DELETE FROM "${this.tableName}"${whereSql}`).run(...params);
    return Number(res.changes);
  }

  deleteById(id: any, idColumn: string = 'id'): boolean {
    return this.delete({ [idColumn]: id }) > 0;
  }
}
