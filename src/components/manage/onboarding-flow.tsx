"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppShell, Banner, BottomBar, Button, Header, IconButton } from "@/components/ui";
import type { Lang } from "@/engine/types";
import { I18nProvider, useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n";
import { api } from "@/lib/api-client";
import type { OnboardingItemDTO } from "@/lib/api-types";
import type { VoiceMode } from "@/voice/use-voice-input";
import { BackLink } from "@/components/shared/back-link";
import { HowToSendCard } from "./how-to-send-card";
import { mergeItems, type DraftItem } from "./onboarding-items";
import { OnboardingIntro } from "./onboarding-intro";
import { ItemsStep } from "./onboarding-items-step";
import { LanguageStep } from "./onboarding-language-step";
import { NameStep } from "./onboarding-name-step";
import { ReviewStep } from "./onboarding-review-step";
import { StepDots } from "./step-dots";
import { failureKey } from "@/components/shared/voice";

const STEPS = 5;

interface OnboardingFlowProps {
  initialLang: Lang;
  isDemo: boolean;
  currentShopName: string;
  voiceMode: VoiceMode;
}

/**
 * "Set up my own shop": language, shop name, items and rates by voice, a review, and how to send
 * an order. The chosen language takes over the flow at once and is saved with everything at the end.
 */
export function OnboardingFlow({ initialLang, ...rest }: OnboardingFlowProps) {
  const [lang, setLang] = useState<Lang>(initialLang);
  return (
    <I18nProvider lang={lang}>
      <Flow lang={lang} onLang={setLang} {...rest} />
    </I18nProvider>
  );
}

interface FlowProps extends Omit<OnboardingFlowProps, "initialLang"> {
  lang: Lang;
  onLang: (lang: Lang) => void;
}

function Flow({ lang, onLang, isDemo, currentShopName, voiceMode }: FlowProps) {
  const t = useT();
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [step, setStep] = useState(0);
  const [shopName, setShopName] = useState(isDemo ? "" : currentShopName);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [finishing, setFinishing] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const uid = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (confirmed) headingRef.current?.focus();
  }, [step, confirmed]);

  const addItems = (incoming: OnboardingItemDTO[]) =>
    setItems((current) =>
      mergeItems(current, incoming, () => {
        uid.current += 1;
        return uid.current;
      }),
    );

  const finish = async () => {
    setFinishing(true);
    setProblem(null);
    const name = shopName.trim() || (isDemo ? t("onboarding.defaultShopName") : currentShopName);
    const result = await api.completeOnboarding({
      shopName: name,
      language: lang,
      items: items.map(({ itemId, name: itemName, unit, ratePaise }) => ({
        itemId,
        name: itemName,
        unit,
        ratePaise,
      })),
    });
    if (!result.ok) {
      setFinishing(false);
      setProblem(failureKey(result));
      return;
    }
    router.replace("/");
    router.refresh();
  };

  const next = () => {
    if (step < STEPS - 1) setStep(step + 1);
    else void finish();
  };

  if (!confirmed) {
    return (
      <AppShell
        lang={lang}
        contentClassName="flex flex-col"
        header={
          <Header
            leading={<BackLink href="/more" label={t("common.back")} />}
            title={t("onboarding.title")}
          />
        }
        bottomBar={
          <BottomBar>
            <div className="flex flex-col gap-2">
              <Button size="lg" fullWidth onClick={() => setConfirmed(true)}>
                {t("onboarding.continue")}
              </Button>
              <Button variant="ghost" fullWidth href="/more">
                {t("common.cancel")}
              </Button>
            </div>
          </BottomBar>
        }
      >
        <OnboardingIntro isDemo={isDemo} />
      </AppShell>
    );
  }

  const primaryLabel: MessageKey =
    step === STEPS - 1 ? "onboarding.start" : step === 3 ? "common.done" : "onboarding.next";

  return (
    <AppShell
      lang={lang}
      header={
        <Header
          leading={
            <IconButton
              icon={ArrowLeft}
              aria-label={t("common.back")}
              disabled={finishing}
              onClick={() => (step === 0 ? setConfirmed(false) : setStep(step - 1))}
            />
          }
          title={t("onboarding.title")}
          actions={
            <Button variant="ghost" disabled={finishing} onClick={next}>
              {t("common.skip")}
            </Button>
          }
        />
      }
      bottomBar={
        <BottomBar>
          {problem ? (
            <Banner tone="error" className="mb-3">
              {t(problem)}
            </Banner>
          ) : null}
          <Button size="lg" fullWidth loading={finishing} onClick={next}>
            {t(primaryLabel)}
          </Button>
        </BottomBar>
      }
    >
      <StepDots step={step} total={STEPS} />
      <div className="mt-6">
        {step === 0 ? (
          <LanguageStep headingRef={headingRef} lang={lang} onLang={onLang} />
        ) : step === 1 ? (
          <NameStep headingRef={headingRef} name={shopName} onName={setShopName} voiceMode={voiceMode} />
        ) : step === 2 ? (
          <ItemsStep headingRef={headingRef} items={items} onAdd={addItems} voiceMode={voiceMode} />
        ) : step === 3 ? (
          <ReviewStep headingRef={headingRef} items={items} onItems={setItems} />
        ) : (
          <section className="flex flex-col gap-4">
            <h2 ref={headingRef} tabIndex={-1} className="text-title font-semibold text-ink outline-none">
              {t("more.howTo")}
            </h2>
            <HowToSendCard showTitle={false} />
          </section>
        )}
      </div>
    </AppShell>
  );
}
