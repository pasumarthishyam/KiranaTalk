import type { MetadataRoute } from "next";
import { siteOrigin } from "@/server/site-url";

/** The pages worth reading first: the app, the About page and its plain-text forms. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await siteOrigin();
  return [
    { url: origin, changeFrequency: "daily", priority: 1 },
    { url: `${origin}/about`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${origin}/llms.txt`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${origin}/llms-full.txt`, changeFrequency: "weekly", priority: 0.5 },
  ];
}
