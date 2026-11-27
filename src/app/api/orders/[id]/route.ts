import { idParam, ok, readJson, route } from "@/server/http";
import { getOrder, setOrderBuyer, setOrderStatus } from "@/server/orders";
import { patchOrderSchema, type IdContext } from "@/server/requests";

export const dynamic = "force-dynamic";

export const GET = route(async (_request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  return ok(getOrder(id));
});

/** One change at a time: `{ buyerId }`, `{ newBuyerName }` or `{ status }`. Answers like GET. */
export const PATCH = route(async (request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  const body = await readJson(request, patchOrderSchema);
  if ("status" in body) {
    setOrderStatus(id, body.status);
    return ok(getOrder(id));
  }
  return ok(setOrderBuyer(id, body));
});
