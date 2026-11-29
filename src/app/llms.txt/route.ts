import { llmsIndex } from "@/content/markdown";
import { STORY } from "@/content/story";
import { liveProviders } from "@/server/shop";
import { getShowcase } from "@/server/showcase";
import { siteOrigin } from "@/server/site-url";

export const dynamic = "force-dynamic";

/**
 * `/llms.txt` (llmstxt.org): a short plain-text index of this site for AI agents and other
 * programs. It says what the app is and where to read more, in the same words as the About page.
 * Its links carry this request's address, so it is never stored by a shared cache.
 */
export async function GET(): Promise<Response> {
  const body = llmsIndex(STORY, await getShowcase(), await siteOrigin(), liveProviders());
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}
