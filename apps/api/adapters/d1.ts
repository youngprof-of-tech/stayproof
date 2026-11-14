import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { integer, sqliteTable } from "drizzle-orm/sqlite-core";
import type { DatabaseReadiness } from "../../../packages/application/ports";

const foundationSchema = sqliteTable("foundation_schema", {
  version: integer("version").primaryKey(),
});

export function d1Readiness(binding: D1Database): DatabaseReadiness {
  const db = drizzle(binding);
  return {
    async isReady() {
      const row = await db
        .select({ version: foundationSchema.version })
        .from(foundationSchema)
        .where(eq(foundationSchema.version, 1))
        .get();
      return row?.version === 1;
    },
  };
}
