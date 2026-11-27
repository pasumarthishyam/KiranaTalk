import { SearchX } from "lucide-react";
import { AppShell, Button, EmptyState, Header } from "@/components/ui";
import type { Lang } from "@/engine/types";
import { translator } from "@/i18n";
import { BackLink } from "@/components/shared/back-link";

/** What an order screen shows for an id that does not exist (or no longer does). */
export function OrderMissing({ lang }: { lang: Lang }) {
  const t = translator(lang);
  return (
    <AppShell
      header={<Header title={t("nav.orders")} leading={<BackLink href="/" label={t("common.back")} />} />}
    >
      <EmptyState
        icon={SearchX}
        headline={t("flowCommon.missingTitle")}
        body={t("flowCommon.missingBody")}
        action={
          <Button href="/" variant="primary">
            {t("flowCommon.backToOrders")}
          </Button>
        }
      />
    </AppShell>
  );
}
