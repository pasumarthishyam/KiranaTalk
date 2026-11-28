import { addNamedItem, createItem, listItems } from "@/server/catalogue";
import { ok, readJson, route } from "@/server/http";
import { createItemSchema } from "@/server/requests";

export const dynamic = "force-dynamic";

/** The catalogue in the shop's language; `?q=` filters by any name or alias. */
export const GET = route(async (request: Request) => {
  const query = new URL(request.url).searchParams.get("q") ?? undefined;
  return ok(listItems(query));
});

/** A new item: `{ name, ... }` as the retailer typed it, or all three names spelt out. */
export const POST = route(async (request: Request) => {
  const body = await readJson(request, createItemSchema);
  return ok("name" in body ? addNamedItem(body) : createItem(body));
});
