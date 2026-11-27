import { ok, readJson, route } from "@/server/http";
import { shopPatchSchema } from "@/server/requests";
import { toShopDTO, updateShop } from "@/server/shop";

export const dynamic = "force-dynamic";

/** Shop name, phone or language (the language switch in the header). */
export const PATCH = route(async (request: Request) => {
  const body = await readJson(request, shopPatchSchema);
  return ok(toShopDTO(updateShop(body)));
});
