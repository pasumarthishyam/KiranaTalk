import type { MetadataRoute } from "next";
import { siteOrigin } from "@/server/site-url";

/**
 * Everything a visitor can read is open to crawlers and AI agents alike. Only the component
 * gallery and the share-in endpoint (a form target with nothing to read) are left out.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dev/", "/share"] },
    sitemap: `${origin}/sitemap.xml`,
  };
}
