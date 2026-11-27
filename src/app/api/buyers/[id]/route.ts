import { getBuyer } from "@/server/buyers";
import { idParam, ok, route } from "@/server/http";
import type { IdContext } from "@/server/requests";

export const dynamic = "force-dynamic";

/** A buyer with their usual list and past bills. */
export const GET = route(async (_request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  return ok(getBuyer(id));
});
