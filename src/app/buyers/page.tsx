import type { Metadata } from "next";
import { Users } from "lucide-react";
import { TabBar } from "@/components/nav/tab-bar";
import { AppShell, Card, EmptyState, Header, ListRow } from "@/components/ui";
import { NewBuyerButton } from "@/components/manage/new-buyer-sheet";
import { daysAgo, formatShortDate } from "@/components/manage/dates";
import { Digits } from "@/components/manage/digits";
import { voiceModeFor } from "@/components/shared/voice";
import type { Lang } from "@/engine/types";
import { translator, type Translator } from "@/i18n";
import type { BuyerDTO } from "@/lib/api-types";
import { getBuyer, listBuyers } from "@/server/buyers";
import { getShopLanguage, getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return { title: translator(getShopLanguage())("nav.buyers") };
}

function caption(buyer: BuyerDTO, now: number, lang: Lang, t: Translator): string {
  const parts: string[] = [];
  const usual = buyer.usual.length;
  if (usual > 0) parts.push(usual === 1 ? t("buyers.usualOne") : t("buyers.usualMany", { count: usual }));
  const last = buyer.orders[0];
  if (!last) {
    parts.push(t("buyers.noOrders"));
  } else {
    const ago = daysAgo(last.createdAt, now);
    if (ago <= 0) parts.push(t("buyers.lastToday"));
    else if (ago === 1) parts.push(t("buyers.lastYesterday"));
    else if (ago < 30) parts.push(t("buyers.lastDaysAgo", { count: ago }));
    else parts.push(t("buyers.lastOn", { date: formatShortDate(last.createdAt, lang) }));
  }
  return parts.join(" · ");
}

/** Each buyer with its caption. The list service has no counts, so each buyer is read in full. */
function buyerRows(lang: Lang, t: Translator): { id: number; name: string; caption: string }[] {
  const now = Date.now();
  return listBuyers().map((ref) => {
    const buyer = getBuyer(ref.id);
    return { id: buyer.id, name: buyer.name, caption: caption(buyer, now, lang, t) };
  });
}

export default function BuyersPage() {
  const status = getStatus();
  const lang = status.shop.language;
  const t = translator(lang);
  const buyers = buyerRows(lang, t);

  return (
    <AppShell
      lang={lang}
      header={
        <Header
          title={t("nav.buyers")}
          actions={<NewBuyerButton voiceMode={voiceModeFor(status.speech)} />}
        />
      }
      bottomBar={<TabBar active="buyers" />}
    >
      {buyers.length === 0 ? (
        <EmptyState
          icon={Users}
          headline={t("buyers.emptyTitle")}
          body={t("buyers.emptyBody")}
          action={<NewBuyerButton voiceMode={voiceModeFor(status.speech)} prominent />}
        />
      ) : (
        <Card className="divide-y divide-rule">
          {buyers.map((buyer) => (
            <ListRow
              key={buyer.id}
              href={`/buyers/${buyer.id}`}
              title={buyer.name}
              subtitle={<Digits text={buyer.caption} />}
              lang={lang}
            />
          ))}
        </Card>
      )}
    </AppShell>
  );
}
