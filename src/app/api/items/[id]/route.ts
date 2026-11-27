import { updateItem } from "@/server/catalogue";
import { idParam, ok, readJson, route } from "@/server/http";
import { itemPatchSchema, type IdContext } from "@/server/requests";

export const dynamic = "force-dynamic";

/** Edits names, unit, rate or rate type. A rate change stamps the rate date. */
export const PATCH = route(async (request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  const body = await readJson(request, itemPatchSchema);
  return ok(updateItem(id, body));
});
