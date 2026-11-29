import { REPO_URL, STORY } from "./story";

/**
 * schema.org data for the app, rendered as JSON-LD on every page. It states in a standard,
 * machine-readable form what the visible pages say in prose: what the app is, who it is for,
 * which languages it speaks and where its source is.
 */
export function softwareApplication(origin: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: STORY.name,
    alternateName: STORY.tagline,
    description: STORY.summary,
    url: origin,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Billing for small retailers",
    operatingSystem: "Any modern browser; installable on Android",
    inLanguage: ["te", "hi", "en"],
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
    audience: {
      "@type": "BusinessAudience",
      audienceType:
        "Kirana retailers in India who supply curry points, tiffin centres, small restaurants and caterers",
    },
    featureList: [
      "Turns a WhatsApp voice note, a call recording, a spoken order or a typed list into a priced bill",
      "Understands Telugu, Hindi and English mixed in one sentence",
      "Fills in each buyer's usual quantities, units and rates",
      'Handles "same as yesterday" with spoken changes',
      "Totals computed in code in integer paise, never by a language model",
      "Bill image in the language the order was spoken in, shared through the phone's share sheet",
      "Runs with no API keys",
    ],
    license: "https://opensource.org/license/mit",
    sameAs: [REPO_URL],
    subjectOf: { "@type": "WebPage", name: "About Kirana Talk", url: `${origin}/about` },
  };
}

/** JSON for a `<script type="application/ld+json">`: `<` is escaped so the data cannot close the tag. */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
