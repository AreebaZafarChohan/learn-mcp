/**
 * The catalog behind `describe_schema`.
 *
 * The tool answers "how is the sales database designed?" from the database's own
 * metadata, not from a copy of the migrations, so it cannot drift from the live
 * schema. It reads only `information_schema` and only these seven tables: the
 * client's two staging tables and the five normalized tables the tools read.
 *
 * Table and schema names travel to Postgres as arrays of literal values (never
 * as SQL text), which keeps the statements fixed and the identifiers out of the
 * query string. Column order follows `SCHEMA_TABLES`, not the alphabet, so the
 * staging design and the normalized design read as two groups.
 *
 * There are no row values here: no samples, no counts, no customer data.
 */

/** The seven tables the tool describes, in output order. */
export const SCHEMA_TABLES = [
  { schema: "staging", name: "flat_sales", design: "staging" },
  { schema: "staging", name: "flat_sales_1nf", design: "staging" },
  { schema: "public", name: "customers", design: "normalized" },
  { schema: "public", name: "categories", design: "normalized" },
  { schema: "public", name: "products", design: "normalized" },
  { schema: "public", name: "orders", design: "normalized" },
  { schema: "public", name: "order_items", design: "normalized" },
] as const;

export type SchemaDesign = (typeof SCHEMA_TABLES)[number]["design"];

const TABLE_SCHEMAS = SCHEMA_TABLES.map((table) => table.schema);
const TABLE_NAMES = SCHEMA_TABLES.map((table) => table.name);
const TABLE_ORDER = SCHEMA_TABLES.map((_table, index) => index);

/** One column, as Postgres describes it. */
export const COLUMNS_SQL = `
SELECT c.table_schema,
       c.table_name,
       c.column_name,
       c.data_type,
       c.is_nullable,
       c.column_default,
       c.ordinal_position
FROM information_schema.columns c
JOIN unnest($1::text[], $2::text[], $3::int[]) AS t(table_schema, table_name, sort_order)
  ON t.table_schema = c.table_schema
 AND t.table_name = c.table_name
ORDER BY t.sort_order, c.ordinal_position
`.trim();

/**
 * Primary keys, unique constraints and foreign keys, one row per column.
 *
 * `referential_constraints` names the referenced key, and matching its
 * `key_column_usage` row by `position_in_unique_constraint` is what keeps a
 * composite foreign key's columns in the right order. Joining through
 * `constraint_column_usage` instead would lose that pairing.
 */
export const CONSTRAINTS_SQL = `
SELECT tc.table_schema,
       tc.table_name,
       tc.constraint_name,
       tc.constraint_type,
       kcu.column_name,
       kcu.ordinal_position,
       ukcu.table_schema AS referenced_schema,
       ukcu.table_name AS referenced_table,
       ukcu.column_name AS referenced_column
FROM information_schema.table_constraints tc
JOIN unnest($1::text[], $2::text[], $3::int[]) AS t(table_schema, table_name, sort_order)
  ON t.table_schema = tc.table_schema
 AND t.table_name = tc.table_name
LEFT JOIN information_schema.key_column_usage kcu
  ON kcu.constraint_catalog = tc.constraint_catalog
 AND kcu.constraint_schema = tc.constraint_schema
 AND kcu.constraint_name = tc.constraint_name
 AND kcu.table_schema = tc.table_schema
 AND kcu.table_name = tc.table_name
LEFT JOIN information_schema.referential_constraints rc
  ON rc.constraint_catalog = tc.constraint_catalog
 AND rc.constraint_schema = tc.constraint_schema
 AND rc.constraint_name = tc.constraint_name
LEFT JOIN information_schema.key_column_usage ukcu
  ON ukcu.constraint_catalog = rc.unique_constraint_catalog
 AND ukcu.constraint_schema = rc.unique_constraint_schema
 AND ukcu.constraint_name = rc.unique_constraint_name
 AND ukcu.ordinal_position = kcu.position_in_unique_constraint
WHERE tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
ORDER BY t.sort_order, tc.constraint_type, tc.constraint_name, kcu.ordinal_position
`.trim();

/** The literal parameters the two catalog queries take. */
export const SCHEMA_CATALOG_PARAMETERS: [string[], string[], number[]] = [
  TABLE_SCHEMAS,
  TABLE_NAMES,
  TABLE_ORDER,
];

export type SchemaColumn = {
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
};

export type SchemaUnique = {
  name: string;
  columns: string[];
};

export type SchemaForeignKey = {
  name: string;
  columns: string[];
  referencedSchema: string;
  referencedTable: string;
  referencedColumns: string[];
};

export type SchemaTable = {
  schema: string;
  name: string;
  design: SchemaDesign;
  columns: SchemaColumn[];
  primaryKey: string[];
  uniqueConstraints: SchemaUnique[];
  foreignKeys: SchemaForeignKey[];
};

/** One row from `COLUMNS_SQL`. */
type ColumnRecord = {
  table_schema: string;
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
};

/** One row from `CONSTRAINTS_SQL`. */
type ConstraintRecord = {
  table_schema: string;
  table_name: string;
  constraint_name: string;
  constraint_type: string;
  column_name: string | null;
  referenced_schema: string | null;
  referenced_table: string | null;
  referenced_column: string | null;
};

/** A constraint assembled from its per-column rows. */
type ConstraintGroup = {
  type: string;
  name: string;
  columns: string[];
  referencedSchema: string | null;
  referencedTable: string | null;
  referencedColumns: string[];
};

function tableKey(schema: string, name: string): string {
  return schema + "." + name;
}

/**
 * Turns the catalog rows into one entry per table, in `SCHEMA_TABLES` order.
 *
 * A table that is missing from the database still gets an entry with no columns,
 * so the model can say the migrations have not run instead of silently losing a
 * table from the answer.
 */
export function buildSchemaTables(
  columns: ColumnRecord[],
  constraints: ConstraintRecord[],
): SchemaTable[] {
  const tables = new Map<string, SchemaTable>();

  for (const definition of SCHEMA_TABLES) {
    tables.set(tableKey(definition.schema, definition.name), {
      schema: definition.schema,
      name: definition.name,
      design: definition.design,
      columns: [],
      primaryKey: [],
      uniqueConstraints: [],
      foreignKeys: [],
    });
  }

  for (const column of columns) {
    const table = tables.get(tableKey(column.table_schema, column.table_name));
    if (table === undefined) continue;

    table.columns.push({
      name: column.column_name,
      dataType: column.data_type,
      nullable: column.is_nullable === "YES",
      defaultValue: column.column_default,
    });
  }

  const groups = new Map<string, Map<string, ConstraintGroup>>();

  for (const row of constraints) {
    if (row.column_name === null) continue;

    const table = tables.get(tableKey(row.table_schema, row.table_name));
    if (table === undefined) continue;

    const key = tableKey(row.table_schema, row.table_name);
    let byConstraint = groups.get(key);
    if (byConstraint === undefined) {
      byConstraint = new Map();
      groups.set(key, byConstraint);
    }

    let group = byConstraint.get(row.constraint_name);
    if (group === undefined) {
      group = {
        type: row.constraint_type,
        name: row.constraint_name,
        columns: [],
        referencedSchema: row.referenced_schema,
        referencedTable: row.referenced_table,
        referencedColumns: [],
      };
      byConstraint.set(row.constraint_name, group);
    }

    group.columns.push(row.column_name);
    if (
      row.referenced_column !== null &&
      !group.referencedColumns.includes(row.referenced_column)
    ) {
      group.referencedColumns.push(row.referenced_column);
    }
  }

  for (const definition of SCHEMA_TABLES) {
    const table = tables.get(tableKey(definition.schema, definition.name));
    if (table === undefined) continue;

    const byConstraint = groups.get(tableKey(definition.schema, definition.name));
    if (byConstraint === undefined) continue;

    for (const group of byConstraint.values()) {
      if (group.type === "PRIMARY KEY") {
        table.primaryKey = group.columns;
        continue;
      }

      if (group.type === "UNIQUE") {
        table.uniqueConstraints.push({
          name: group.name,
          columns: group.columns,
        });
        continue;
      }

      if (group.type === "FOREIGN KEY") {
        table.foreignKeys.push({
          name: group.name,
          columns: group.columns,
          referencedSchema: group.referencedSchema ?? "",
          referencedTable: group.referencedTable ?? "",
          referencedColumns: group.referencedColumns,
        });
      }
    }

    table.uniqueConstraints.sort((left, right) =>
      left.name.localeCompare(right.name),
    );
    table.foreignKeys.sort((left, right) => left.name.localeCompare(right.name));
  }

  return SCHEMA_TABLES.map(
    (definition) => tables.get(tableKey(definition.schema, definition.name))!,
  );
}
