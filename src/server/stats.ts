import { eq, inArray } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { corrections, orderLines, orders } from "@/db/schema";
import type { StatsDayDTO, StatsDTO } from "@/lib/api-types";
import { getShop } from "./shop";
import { DAY_MS, istDayKey, istDayStart, median } from "./time";

/** `/stats`: real numbers only, from the orders this installation has processed (spec 8). */

const DAYS = 14;
const SENT = ["sent", "confirmed", "packed"] as const;

export function getStats(db: Db = getDb(), now: number = Date.now()): StatsDTO {
  const shop = getShop(db);
  const orderRows = db
    .select({
      id: orders.id,
      status: orders.status,
      processingMs: orders.processingMs,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.shopId, shop.id))
    .all();
  const sentIds = orderRows
    .filter((row) => (SENT as readonly string[]).includes(row.status))
    .map((row) => row.id);

  const lineRows =
    sentIds.length === 0
      ? []
      : db
          .select({ id: orderLines.id, orderId: orderLines.orderId })
          .from(orderLines)
          .where(inArray(orderLines.orderId, sentIds))
          .all();
  const edited = new Set(
    sentIds.length === 0
      ? []
      : db
          .select({ lineId: corrections.orderLineId })
          .from(corrections)
          .where(inArray(corrections.orderId, sentIds))
          .all()
          .map((row) => row.lineId)
          .filter((id): id is number => id !== null),
  );

  const linesByOrder = new Map<number, { lines: number; unedited: number }>();
  for (const line of lineRows) {
    const tally = linesByOrder.get(line.orderId) ?? { lines: 0, unedited: 0 };
    tally.lines += 1;
    if (!edited.has(line.id)) tally.unedited += 1;
    linesByOrder.set(line.orderId, tally);
  }

  const totalLines = lineRows.length;
  const totalUnedited = lineRows.filter((line) => !edited.has(line.id)).length;

  const today = istDayStart(now);
  const days: StatsDayDTO[] = [];
  for (let back = DAYS - 1; back >= 0; back -= 1) {
    const start = today - back * DAY_MS;
    const dayOrders = orderRows.filter((row) => row.createdAt >= start && row.createdAt < start + DAY_MS);
    let lines = 0;
    let unedited = 0;
    for (const row of dayOrders) {
      const tally = linesByOrder.get(row.id);
      if (tally) {
        lines += tally.lines;
        unedited += tally.unedited;
      }
    }
    days.push({
      day: istDayKey(start),
      orders: dayOrders.length,
      medianProcessingMs: median(dayOrders.map((row) => row.processingMs)),
      lines,
      linesUnedited: unedited,
    });
  }

  return {
    ordersTotal: orderRows.length,
    ordersSent: sentIds.length,
    medianProcessingMs: median(orderRows.map((row) => row.processingMs)),
    linesUneditedShare: totalLines === 0 ? null : totalUnedited / totalLines,
    days,
  };
}
