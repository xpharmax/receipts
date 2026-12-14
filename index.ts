import { getDatabase as getNetlifyDatabase } from "@netlify/database";
import { drizzle } from "drizzle-orm/netlify-db";
import * as schema from "./schema.ts";

export function getDatabase() {
  return drizzle({ client: getNetlifyDatabase(), schema });
}
