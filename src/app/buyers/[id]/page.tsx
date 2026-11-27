import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, Card, Chip, Header, ListRow, SectionLabel, StatusChip } from "@/components/ui";
import { BackLink } from "@/components/shared/back-link";
import { BuyerActions } from "@/components/manage/buyer-actions";
import { dayLabel } from "@/components/manage/dates";
import { Digits } from "@/components/manage/digits";
import { voiceModeFor } from "@/components/shared/voice";
import type { Lang } from "@/engine/types";
import { translator, type Translator } from "@/i18n";
import type { BuyerDTO } from "@/lib/api-types";
import { isAppError } from "@/lib/errors";
import { formatQty, formatRupees } from "@/lib/money";
import { getBuyer } from "@/server/buyers";
import { getShopLanguage, getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

interface BuyerPageProps {
  params: Promise<{ id: string }>;
}

function loadBuyer(raw: string): BuyerDTO {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0 || String(id) !== raw) notFound();
  try {
    return getBuyer(id);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

/** "Today · 9 items" for each past bill. */
function billCaptionsOf(buyer: BuyerDTO, lang: Lang, t: Translator): Map<number, string> {
  const now = Date.now();
  return new Map(
    buyer.orders.map((order) => {
      const items =
        order.itemCount === 1 ? t("buyers.itemsOne") : t("buyers.itemsMany", { count: order.itemCount });
      return [order.id, `${dayLabel(order.createdAt, now, lang, t)} · ${items}`];
    }),
  );
}

export async function generateMetadata({ params }: BuyerPageProps): Promise<Metadata> {
  const { id } = await params;
  const t = translator(getShopLanguage());
  try {
    return { title: getBuyer(Number(id)).name };
  } catch {
    return { title: t("nav.buyers") };
  }
}

export default async function BuyerPage({ params }: BuyerPageProps) {
  const { id } = await params;
  const buyer = loadBuyer(id);
  const status = getStatus();
  const lang = status.shop.language;
  const t = translator(lang);
  const billCaptions = billCaptionsOf(buyer, lang, t);
  const canRepeat = buyer.usual.length > 0 || buyer.orders.some((order) => order.status !== "draft");

  return (
    <AppShell
      lang={lang}
      header={<Header leading={<BackLink href="/buyers" label={t("common.back")} />} title={buyer.name} />}
    >
      <BuyerActions
        buyerId={buyer.id}
        buyerName={buyer.name}
        canRepeat={canRepeat}
        voiceMode={voiceModeFor(status.speech)}
      />

      <section className="mt-6">
        <SectionLabel>{t("buyers.usualList")}</SectionLabel>
        {buyer.usual.length === 0 ? (
          <Card padded>
            <p className="text-body text-ink-mute">{t("buyers.usualEmpty")}</p>
          </Card>
        ) : (
          <Card className="divide-y divide-rule">
            {buyer.usual.map((item) => (
              <ListRow
                key={item.itemId}
                lang={lang}
                title={item.name}
                subtitle={
                  item.lastRatePaise !== null ? (
                    <Chip tone="changed" className="mt-1">
                      <Digits text={t("buyers.specialRate", { rate: formatRupees(item.lastRatePaise) })} />
                    </Chip>
                  ) : undefined
                }
                trailing={
                  <span className="text-item font-semibold text-ink">
                    <span className="num">{formatQty(item.usualQtyMilli)}</span>{" "}
                    <span className="text-body font-medium text-ink-soft">{t(`units.${item.unit}`)}</span>
                  </span>
                }
              />
            ))}
          </Card>
        )}
      </section>

      <section className="mt-6">
        <SectionLabel>{t("buyers.pastBills")}</SectionLabel>
        {buyer.orders.length === 0 ? (
          <Card padded>
            <p className="text-body text-ink-mute">{t("buyers.billsEmpty")}</p>
          </Card>
        ) : (
          <Card className="divide-y divide-rule">
            {buyer.orders.map((order) => (
              <ListRow
                key={order.id}
                href={`/orders/${order.id}`}
                lang={lang}
                title={<span className="num font-semibold text-stamp">{order.billNo}</span>}
                subtitle={<Digits text={billCaptions.get(order.id) ?? ""} />}
                trailing={
                  <span className="flex flex-col items-end gap-1">
                    <span className="num text-item font-semibold text-ink">
                      {formatRupees(order.totalPaise)}
                    </span>
                    <StatusChip status={order.status} label={t(`status.${order.status}`)} />
                  </span>
                }
              />
            ))}
          </Card>
        )}
      </section>
    </AppShell>
  );
}
