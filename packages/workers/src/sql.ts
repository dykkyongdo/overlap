// One SQL statement against the database in DATABASE_URL, printed as one JSON row per line.
// For the owner's one-off task in production (infra/prod-sql.sh): RDS is private, so psql from
// a laptop can't reach it. Everything printed lands in the /overlap/migrate log, so never select
// a text's body or a phone number.

import postgres from "postgres";

const statement = process.env.SQL;
if (!statement) throw new Error("SQL is required");

const sql = postgres(
  process.env.DATABASE_URL ?? "postgres://overlap:overlap@localhost:5433/overlap",
  { max: 1 },
);
try {
  const rows = await sql.unsafe(statement);
  for (const row of rows) console.log(JSON.stringify(row));
  console.log(`${rows.count ?? rows.length} row(s)`);
} finally {
  await sql.end();
}
