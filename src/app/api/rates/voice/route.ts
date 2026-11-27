import { ok, route } from "@/server/http";
import { applyRatesByVoice } from "@/server/rates";
import { readVoiceRequest } from "@/server/requests";

export const dynamic = "force-dynamic";

/** "pappu 150, oil 135": JSON `{ transcript }` or multipart `audio`. */
export const POST = route(async (request: Request) => {
  const input = await readVoiceRequest(request, "rates");
  return ok(await applyRatesByVoice(input));
});
