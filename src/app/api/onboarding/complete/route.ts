import { ok, readJson, route } from "@/server/http";
import { completeOnboarding } from "@/server/onboarding";
import { completeOnboardingSchema } from "@/server/requests";

export const dynamic = "force-dynamic";

/** Replaces the demo shop with the retailer's own: name, language, items and rates. */
export const POST = route(async (request: Request) => {
  const body = await readJson(request, completeOnboardingSchema);
  return ok(completeOnboarding(body));
});
