import { createItem, listItems } from "@/server/catalogue";
import { ok, readJson, route } from "@/server/http";
import { newItemSchema } from "@/server/requests";

export const dynamic = "force-dynamic";

/** The catalogue in the shop's language; `?q=` filters by any name or alias. */
export const GET = route(async (request: Request) => {
  const query = new URL(request.url).searchParams.get("q") ?? undefined;
  return ok(listItems(query));
});

export const POST = route(async (request: Request) => {
  const body = await readJson(request, newItemSchema);
  return ok(createItem(body));
});
