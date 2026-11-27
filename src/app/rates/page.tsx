import type { Metadata } from "next";
import { RatesScreen } from "@/components/manage/rates-screen";
import { voiceModeFor } from "@/components/shared/voice";
import { translator } from "@/i18n";
import { listItems } from "@/server/catalogue";
import { getShopLanguage, getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return { title: translator(getShopLanguage())("nav.rates") };
}

export default function RatesPage() {
  const status = getStatus();
  return <RatesScreen initialItems={listItems()} voiceMode={voiceModeFor(status.speech)} />;
}
