import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

const suites = [
  "admin_dashboard_aggregates.sql",
  "calculation_history_pagination.sql",
  "staff_first_access.sql",
  "paid_content_environments.sql",
  "independent_recurring_contracts.sql",
  "catchup_recovery_content.sql",
];

for (const suite of suites) {
  const file = new URL(suite, import.meta.url);
  let sql = await readFile(file, "utf8");
  // psql's relative include is expanded locally. The database is in-memory:
  // this runner never consults a database URL or opens the app's database.
  for (const match of sql.matchAll(/^\\ir (\.\.\/\.\.\/drizzle\/migrations\/[\w.-]+\.sql)$/gm)) {
    const migration = await readFile(new URL(match[1], file), "utf8");
    sql = sql.replace(match[0], () => migration);
  }
  const db = await PGlite.create();
  try {
    await db.exec(sql);
    console.log(`OK ${suite}`);
  } catch (error) {
    throw new Error(`Falha em ${suite}`, { cause: error });
  } finally {
    await db.close();
  }
}
