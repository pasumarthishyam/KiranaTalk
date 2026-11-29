import { storyMarkdown } from "@/content/markdown";
import { STORY } from "@/content/story";
import { liveProviders } from "@/server/shop";
import { getShowcase } from "@/server/showcase";
import { siteOrigin } from "@/server/site-url";

export const dynamic = "force-dynamic";

/** `/llms-full.txt`: the whole About page as Markdown, with every sample order worked in full. */
export async function GET(): Promise<Response> {
  const body = storyMarkdown(STORY, await getShowcase(), await siteOrigin(), liveProviders());
  return new Response(body, {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store" },
  });
}
