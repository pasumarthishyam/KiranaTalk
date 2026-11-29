import { factsOf } from "@/content/markdown";
import { REPO_URL, SAMPLE_NOTES, STORY } from "@/content/story";
import { ok, route } from "@/server/http";
import { liveProviders } from "@/server/shop";
import { getShowcase } from "@/server/showcase";
import { siteOrigin } from "@/server/site-url";

export const dynamic = "force-dynamic";

/**
 * `GET /api/about`: what this app is, and each sample order with the bill the engine computes for
 * it, as JSON. It is the data behind the About page, for a reader that prefers structure to prose.
 * Read-only: it runs the engine on the seed samples and never touches the shop's data.
 */
export const GET = route(async () => {
  const showcase = await getShowcase();
  const origin = await siteOrigin();
  return ok({
    name: STORY.name,
    tagline: STORY.tagline,
    summary: STORY.summary,
    links: {
      app: origin,
      about: `${origin}/about`,
      markdown: `${origin}/llms-full.txt`,
      source: REPO_URL,
    },
    facts: factsOf(showcase),
    /** What this server uses for new orders: speech is "sarvam" or "browser", understanding "claude" or "rules". */
    running: liveProviders(),
    /** The bills below are computed with the no-key rules provider, so they are the same on every deployment. */
    provider: "rules",
    examples: showcase.examples.map((example) => ({ ...example, notes: SAMPLE_NOTES[example.id] ?? null })),
    /** One short order written in each language and script; `agrees` is true when all come to one bill. */
    sameOrder: { agrees: showcase.sameOrderAgrees, variants: showcase.sameOrder },
  });
});
