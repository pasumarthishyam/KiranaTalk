import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui";
import { I18nProvider } from "@/i18n/client";
import { LANG_TAGS } from "@/i18n/index";
import { getShopLanguage } from "@/server/shop";
import { fontVariables } from "./fonts";
import "./globals.css";

// The shop's language comes from the database, so no page is prerendered at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Kirana Talk", template: "%s · Kirana Talk" },
  description:
    "Voice-first billing for kirana retailers. A voice note, call recording or typed list in; a priced bill image out, in Telugu, Hindi or English.",
  applicationName: "Kirana Talk",
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#faf6ec",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const lang = getShopLanguage();
  return (
    <html lang={LANG_TAGS[lang]} className={fontVariables}>
      <body>
        <I18nProvider lang={lang}>
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
