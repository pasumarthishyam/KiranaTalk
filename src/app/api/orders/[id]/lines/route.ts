import { idParam, ok, readJson, route } from "@/server/http";
import { editLines } from "@/server/orders";
import { editLinesSchema, type IdContext } from "@/server/requests";

export const dynamic = "force-dynamic";

/** Manual edits on a draft: update, add or remove lines. Answers with the re-priced order. */
export const PATCH = route(async (request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  const body = await readJson(request, editLinesSchema);
  return ok(editLines(id, body.edits));
});
