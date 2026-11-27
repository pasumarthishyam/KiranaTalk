import { ok, route } from "@/server/http";
import { restoreDemo } from "@/server/onboarding";

export const dynamic = "force-dynamic";

/** Wipes the shop and seeds the demo again. */
export const POST = route(async () => ok(restoreDemo()));
