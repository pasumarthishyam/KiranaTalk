import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { ok, route } from "@/server/http";

export const dynamic = "force-dynamic";

/** Liveness check used by Docker, CI and the deploy host. Needs no keys. */
export const GET = route(async () => {
  getDb().run(sql`select 1`);
  return ok({ status: "ok", time: new Date().toISOString() });
});
