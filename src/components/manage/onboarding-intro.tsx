"use client";

import { Store } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { useT } from "@/i18n/client";

/** Before anything changes: one sentence on what setting up clears. */
export function OnboardingIntro({ isDemo }: { isDemo: boolean }) {
  const t = useT();
  return (
    <div className="pt-8">
      <EmptyState
        icon={Store}
        headline={t("onboarding.introTitle")}
        body={isDemo ? t("onboarding.introDemo") : t("onboarding.introOwn")}
      />
    </div>
  );
}
