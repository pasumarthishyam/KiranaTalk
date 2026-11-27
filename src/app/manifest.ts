import type { MetadataRoute } from "next";

/**
 * Installable app. On the deployed HTTPS link, the share target lets the retailer share a WhatsApp
 * voice note, a call recording or a typed list straight into a new draft (spec 8, "Sharing in").
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kirana Talk",
    short_name: "Kirana Talk",
    description: "Say the order. Send the bill.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf6ec",
    theme_color: "#faf6ec",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "audio",
            accept: ["audio/*", ".opus", ".ogg", ".m4a", ".mp3", ".amr", ".wav", ".aac", ".3gp"],
          },
        ],
      },
    },
  };
}
