import type { Metadata } from "next";
import { OnboardingFlow } from "@/components/manage/onboarding-flow";
import { voiceModeFor } from "@/components/shared/voice";
import { translator } from "@/i18n";
import { getShopLanguage, getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return { title: translator(getShopLanguage())("onboarding.title") };
}

export default function OnboardingPage() {
  const { shop, speech } = getStatus();
  return (
    <OnboardingFlow
      initialLang={shop.language}
      isDemo={shop.isDemo}
      currentShopName={shop.name}
      voiceMode={voiceModeFor(speech)}
    />
  );
}
