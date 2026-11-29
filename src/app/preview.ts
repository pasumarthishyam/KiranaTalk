import type { Metadata } from "next";
import { STORY } from "@/content/story";

/** The three-screen picture shown on the About page, also used for link previews. */
const PREVIEW_IMAGE = {
  url: "/about/flow.png",
  width: 1686,
  height: 1112,
  alt: "Kirana Talk in Telugu: the home screen with its microphone, a draft bill, and the bill image.",
};

/**
 * Link-preview tags for one page. A page's own `openGraph` replaces the layout's as a whole (it is
 * not merged field by field), so a page that wants its own address in the preview builds the full
 * set here.
 */
export function linkPreview(title: string, path: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      type: "website",
      siteName: STORY.name,
      title,
      description: STORY.summary,
      url: path,
      locale: "en_IN",
      images: [PREVIEW_IMAGE],
    },
    twitter: { card: "summary_large_image", title, description: STORY.summary, images: [PREVIEW_IMAGE] },
  };
}

/** The plain-text summary for programs, advertised in every page's `<head>`. */
export const LLMS_ALTERNATE = { url: "/llms.txt", title: "Summary for AI agents (llms.txt)" };
