import { ok, route } from "@/server/http";
import { listSamples } from "@/server/samples";

export const dynamic = "force-dynamic";

/** The sample orders for "Try a sample order". */
export const GET = route(async () => ok(listSamples()));
