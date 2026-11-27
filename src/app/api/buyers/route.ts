import { createBuyer, listBuyers } from "@/server/buyers";
import { ok, readJson, route } from "@/server/http";
import { newBuyerSchema } from "@/server/requests";

export const dynamic = "force-dynamic";

/** Buyers, most recently active first. */
export const GET = route(async () => ok(listBuyers()));

export const POST = route(async (request: Request) => {
  const body = await readJson(request, newBuyerSchema);
  return ok(createBuyer(body.name));
});
