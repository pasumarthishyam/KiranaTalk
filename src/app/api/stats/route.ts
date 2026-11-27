import { ok, route } from "@/server/http";
import { getStats } from "@/server/stats";

export const dynamic = "force-dynamic";

/** Orders processed, median time to draft, share of lines sent without edits, by day. */
export const GET = route(async () => ok(getStats()));
