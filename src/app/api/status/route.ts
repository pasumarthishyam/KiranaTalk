import { ok, route } from "@/server/http";
import { getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

/** Which providers are active, for the demo-mode banner (spec 11). Never exposes a key. */
export const GET = route(async () => ok(getStatus()));
