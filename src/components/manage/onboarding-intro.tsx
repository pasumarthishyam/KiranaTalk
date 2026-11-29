"use client";

import { Store } from "lucide-react";
import { DotField } from "@/components/ui";
import { useT } from "@/i18n/client";

/**
 * Before anything changes: one sentence on what setting up clears. A welcome on the night, like
 * Home's band: the shop in a brass-ringed lamp glow among resting dots, filling the screen down to
 * the action bar.
 */
export function OnboardingIntro({ isDemo }: { isDemo: boolean }) {
  const t = useT();
  return (
    <div
      data-surface="night"
      className="night-band relative -mx-4 -mt-4 -mb-8 flex flex-1 flex-col items-center px-6 pt-16 pb-12 text-center"
    >
      {/* The icon's centre: 64 px of padding plus half of its 80 px. */}
      <DotField
        tone="night"
        mode="rest"
        centerY={104}
        clear={56}
        className="absolute inset-x-0 top-0 h-64 w-full"
      />
      <span
        aria-hidden
        className="relative flex size-20 items-center justify-center rounded-full border border-gold/55 bg-white/[0.06] text-brass-light shadow-[0_0_44px_rgb(255_150_40/0.28)]"
      >
        <Store size={34} strokeWidth={1.75} />
      </span>
      <p className="relative mt-8 text-title font-semibold text-balance text-night-ink">
        {t("onboarding.introTitle")}
      </p>
      <p className="relative mt-2 max-w-[34ch] text-body text-balance text-night-mute">
        {isDemo ? t("onboarding.introDemo") : t("onboarding.introOwn")}
      </p>
    </div>
  );
}
