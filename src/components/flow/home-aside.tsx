import { translator } from "@/i18n";
import type { StatusDTO } from "@/lib/api-types";

/** The desktop note beside Home: what this is, the three-tap demo, and which providers are live. */
export function HomeAside({ status }: { status: StatusDTO }) {
  const t = translator(status.shop.language);
  const steps = [t("home.asideStep1"), t("home.asideStep2"), t("home.asideStep3")];
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-title font-semibold text-ink">{t("app.name")}</p>
        <p>{t("home.asideIntro")}</p>
      </div>
      <div className="flex flex-col gap-3">
        <p className="font-semibold text-ink">{t("home.asideTry")}</p>
        <ol className="flex flex-col gap-3">
          {steps.map((step, index) => (
            <li key={index} className="flex items-start gap-3">
              <span
                aria-hidden
                className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-pen text-caption font-semibold text-white"
              >
                {index + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-col gap-2">
        <p className="font-semibold text-ink">{t("home.asideStatus")}</p>
        <ul className="flex flex-col gap-1.5 text-caption">
          <li>{status.speech === "sarvam" ? t("home.statusSpeechSarvam") : t("home.statusSpeechBrowser")}</li>
          <li>
            {status.understanding === "claude" ? t("home.statusMatchClaude") : t("home.statusMatchRules")}
          </li>
        </ul>
      </div>
    </div>
  );
}
