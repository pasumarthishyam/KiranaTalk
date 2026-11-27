import { idParam, ok, route } from "@/server/http";
import { applyVoiceFix } from "@/server/orders";
import { readVoiceRequest, type IdContext } from "@/server/requests";

export const dynamic = "force-dynamic";

/** A spoken fix on a draft: JSON `{ transcript }` or multipart `audio`. */
export const POST = route(async (request: Request, context: IdContext) => {
  const id = idParam((await context.params).id);
  const input = await readVoiceRequest(request, "fix");
  return ok(await applyVoiceFix(id, input));
});
