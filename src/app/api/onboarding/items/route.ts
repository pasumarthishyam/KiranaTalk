import { ok, route } from "@/server/http";
import { parseOnboardingItems } from "@/server/onboarding";
import { readVoiceRequestWithLanguage } from "@/server/requests";

export const dynamic = "force-dynamic";

/**
 * "What do you sell most?": parsed items with units and rates. Nothing is saved yet. An optional
 * `language` (the one picked during onboarding) overrides the saved shop language.
 */
export const POST = route(async (request: Request) => {
  const { input, language } = await readVoiceRequestWithLanguage(request, "onboarding");
  return ok(await parseOnboardingItems(input, undefined, language ?? undefined));
});
