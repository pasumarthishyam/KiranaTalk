import { FileQuestionMark } from "lucide-react";
import { AppShell, Button, EmptyState } from "@/components/ui";
import { translator } from "@/i18n";
import { getShopLanguage } from "@/server/shop";

export default function NotFound() {
  const lang = getShopLanguage();
  const t = translator(lang);
  return (
    <AppShell lang={lang} contentClassName="flex items-center justify-center">
      <EmptyState
        icon={FileQuestionMark}
        headline={t("system.notFoundTitle")}
        body={t("system.notFoundBody")}
        action={
          <Button href="/" size="lg" fullWidth>
            {t("system.goHome")}
          </Button>
        }
      />
    </AppShell>
  );
}
