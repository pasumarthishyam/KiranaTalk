import type { Metadata } from "next";
import { StoryView } from "@/components/about/story-view";
import { BackLink } from "@/components/shared/back-link";
import { Button, DESK_WALL, Header } from "@/components/ui";
import { LABELS, STORY } from "@/content/story";
import { translate, translator } from "@/i18n";
import { getShopLanguage, liveProviders } from "@/server/shop";
import { getShowcase } from "@/server/showcase";
import { LLMS_ALTERNATE, linkPreview } from "../preview";

export const dynamic = "force-dynamic";

const TITLE = `About ${STORY.name}: what it does, who it is for and how it is built`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: STORY.summary,
  alternates: {
    canonical: "/about",
    types: {
      "text/markdown": [{ url: "/llms-full.txt", title: "This page as Markdown" }],
      "text/plain": [LLMS_ALTERNATE],
    },
  },
  ...linkPreview(TITLE, "/about"),
};

/**
 * What Kirana Talk is, for someone meeting it for the first time: a judge, a retailer's relative,
 * or an AI agent handed the live link. The words come from `src/content/story.ts` and the worked
 * bills from the engine (`src/server/showcase.ts`); none of it depends on the shop's own data, so
 * the page reads the same however visitors have changed the demo shop.
 *
 * The page is in English whatever the shop's language is. It uses a wider sheet than the app's
 * 480 px column, because it is a document to read, not a screen to work on with one thumb. On a
 * wide screen the sheet hangs on the same light wall as the app's column.
 */
export default async function AboutPage() {
  const lang = getShopLanguage();
  const t = translator(lang);
  const showcase = await getShowcase();
  return (
    <div data-desk={DESK_WALL} className="min-h-dvh bg-paper text-ink lg:desk-wall lg:px-8 lg:py-8">
      <div className="mx-auto flex min-h-dvh w-full max-w-[860px] flex-col bg-paper lg:min-h-0 lg:rounded-card lg:border lg:border-gold/40 lg:shadow-column-desk">
        <Header
          leading={<BackLink href="/" label={t("common.back")} />}
          // The page is in English, so its title is too; a Telugu or Hindi shop is told so in its own language.
          title={<span lang="en">{translate("en", "about.title")}</span>}
          subtitle={lang === "en" ? undefined : t("about.englishNote")}
          actions={
            // On a phone the back arrow and the button under the lead already lead to the app.
            <Button href="/" lang="en" variant="ghost" className="mr-2 max-sm:hidden">
              {LABELS.openApp}
            </Button>
          }
        />
        <main lang="en" className="px-4 pt-6 pb-14 sm:px-8 sm:pt-8 lg:px-12">
          <StoryView story={STORY} showcase={showcase} running={liveProviders()} />
        </main>
      </div>
    </div>
  );
}
