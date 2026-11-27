import { repeatLastOrder } from "@/server/buyers";
import { idParam, ok, route } from "@/server/http";
import type { IdContext } from "@/server/requests";

export const dynamic = "force-dynamic";

/** "Repeat last order": a new draft from the last sent bill (or the usual list) at today's rates. */
export const POST = route(async (_request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  return ok(repeatLastOrder(id));
});
