import { Card, ListRow, StatusChip } from "@/components/ui";
import type { Lang } from "@/engine/types";
import { translator } from "@/i18n";
import type { OrderSummaryDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { countText, formatTime } from "./text";

/** Today's orders on Home: buyer, "9 items · ₹2,750", status and time. Rendered on the server. */
export function TodayOrders({ orders, lang }: { orders: OrderSummaryDTO[]; lang: Lang }) {
  const t = translator(lang);
  return (
    <Card className="divide-y divide-rule">
      {orders.map((order) => (
        <ListRow
          key={order.id}
          href={`/orders/${order.id}`}
          title={order.buyerName ?? <span className="text-ink-soft">{t("home.noBuyerYet")}</span>}
          subtitle={
            <>
              {countText(t, order.itemCount, "flowCommon.itemsOne", "flowCommon.items")}
              {" · "}
              <span className="num">{formatRupees(order.totalPaise)}</span>
            </>
          }
          trailing={
            <span className="flex flex-col items-end gap-1">
              <StatusChip status={order.status} label={t(`status.${order.status}`)} />
              <span className="num text-caption text-ink-mute">{formatTime(order.createdAt)}</span>
            </span>
          }
        />
      ))}
    </Card>
  );
}
