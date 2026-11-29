import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui";
import { STORY } from "@/content/story";
import { jsonLdText, softwareApplication } from "@/content/structured-data";
import { I18nProvider } from "@/i18n/client";
import { LANG_TAGS } from "@/i18n/index";
import { getShopLanguage } from "@/server/shop";
import { siteOrigin } from "@/server/site-url";
import { fontVariables } from "./fonts";
import { LLMS_ALTERNATE, linkPreview } from "./preview";
import "./globals.css";

// The shop's language comes from the database, so no page is prerendered at build time.
export const dynamic = "force-dynamic";

/**
 * What a link preview, a search engine or an AI agent learns before reading any page: the same
 * summary the About page opens with. Absolute links are built from the address the request came in
 * on (or `PUBLIC_BASE_URL`), so they are right on any host with nothing configured.
 */
export async function generateMetadata(): Promise<Metadata> {
  const title = `${STORY.name}: voice orders to priced bills for kirana shops`;
  return {
    metadataBase: new URL(await siteOrigin()),
    title: { default: title, template: `%s · ${STORY.name}` },
    description: STORY.summary,
    applicationName: STORY.name,
    formatDetection: { telephone: false },
    alternates: { types: { "text/plain": [LLMS_ALTERNATE] } },
    ...linkPreview(title, "/"),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#faf6ec",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = getShopLanguage();
  const structuredData = jsonLdText(softwareApplication(await siteOrigin()));
  return (
    <html lang={LANG_TAGS[lang]} className={fontVariables}>
      <body>
        <I18nProvider lang={lang}>
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />
      </body>
    </html>
  );
}
