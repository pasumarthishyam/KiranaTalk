import { ok, route } from "@/server/http";
import { parseOnboardingItems } from "@/server/onboarding";
import { readVoiceRequest } from "@/server/requests";

export const dynamic = "force-dynamic";

/** "What do you sell most?": parsed items with units and rates. Nothing is saved yet. */
export const POST = route(async (request: Request) => {
  const input = await readVoiceRequest(request, "onboarding");
  return ok(await parseOnboardingItems(input));
});
