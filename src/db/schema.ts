import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { AppliedSaidPrice, ExtractResult, Lang, LineFlag, RateType, Unit } from "@/engine/types";

/**
 * Data model from spec section 6.
 * Money is integer paise; quantity is integer thousandths; timestamps are epoch milliseconds.
 */

const now = sql`(unixepoch() * 1000)`;

export const shops = sqliteTable("shops", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** The name as the retailer typed it. */
  name: text("name").notNull(),
  /** Proofread forms of the name per language; when blank the typed name is transliterated. */
  nameTe: text("name_te"),
  nameHi: text("name_hi"),
  nameEn: text("name_en"),
  phone: text("phone").notNull().default(""),
  language: text("language", { enum: ["te", "hi", "en"] })
    .notNull()
    .default("te"),
  /** True for the seeded demo shop; onboarding replaces its name and rates. */
  isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
  /** Last bill sequence handed out; `bill_no` is sequential per shop. */
  lastBillSeq: integer("last_bill_seq").notNull().default(0),
  createdAt: integer("created_at").notNull().default(now),
});

export const items = sqliteTable(
  "items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shopId: integer("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    nameEn: text("name_en").notNull(),
    nameTe: text("name_te"),
    nameHi: text("name_hi"),
    aliases: text("aliases", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    defaultUnit: text("default_unit").$type<Unit>().notNull(),
    ratePaise: integer("rate_paise"),
    rateUpdatedAt: integer("rate_updated_at"),
    rateType: text("rate_type").$type<RateType>().notNull().default("fixed"),
    isStarter: integer("is_starter", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [index("items_shop_idx").on(table.shopId)],
);

export const buyers = sqliteTable(
  "buyers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shopId: integer("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    /** The name as typed; `nameTe`, `nameHi`, `nameEn` are proofread forms, as on `shops`. */
    name: text("name").notNull(),
    nameTe: text("name_te"),
    nameHi: text("name_hi"),
    nameEn: text("name_en"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (table) => [index("buyers_shop_idx").on(table.shopId)],
);

export const buyerItems = sqliteTable(
  "buyer_items",
  {
    buyerId: integer("buyer_id")
      .notNull()
      .references(() => buyers.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    usualQtyMilli: integer("usual_qty_milli").notNull(),
    unit: text("unit").$type<Unit>().notNull(),
    lastRatePaise: integer("last_rate_paise"),
    lastRateAt: integer("last_rate_at"),
    timesOrdered: integer("times_ordered").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.buyerId, table.itemId] })],
);

export const ORDER_SOURCES = ["mic", "voice_note", "call", "text", "sample"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const ORDER_STATUSES = ["draft", "sent", "confirmed", "packed"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** How an order got its buyer: the name was heard in the recording, or the retailer picked it. */
export const BUYER_SOURCES = ["heard", "picked"] as const;
export type BuyerSource = (typeof BUYER_SOURCES)[number];

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    shopId: integer("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    /** Null while the order has no buyer. A buyer is optional: the bill works without one. */
    buyerId: integer("buyer_id").references(() => buyers.id, { onDelete: "set null" }),
    /** Null when there is no buyer. */
    buyerSource: text("buyer_source").$type<BuyerSource>(),
    billNo: integer("bill_no").notNull(),
    source: text("source").$type<OrderSource>().notNull(),
    audioPath: text("audio_path"),
    transcript: text("transcript"),
    /**
     * The language the order was spoken or typed in; the draft list and the bill are written in
     * it. Null when it could not be told (and on orders from before this column): the shop's
     * language is used then.
     */
    language: text("language").$type<Lang>(),
    /** What the understanding provider returned, kept so the draft can be rebuilt when the buyer is picked. */
    extract: text("extract", { mode: "json" }).$type<ExtractResult>(),
    status: text("status").$type<OrderStatus>().notNull().default("draft"),
    totalPaise: integer("total_paise").notNull().default(0),
    speechProvider: text("speech_provider").notNull(),
    understandingProvider: text("understanding_provider").notNull(),
    /** Milliseconds from input received to draft saved. */
    processingMs: integer("processing_ms").notNull().default(0),
    /** Item names the retailer marked "not available", printed on the bill. */
    notAvailable: text("not_available", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    createdAt: integer("created_at").notNull().default(now),
    sentAt: integer("sent_at"),
  },
  (table) => [
    uniqueIndex("orders_shop_bill_idx").on(table.shopId, table.billNo),
    index("orders_shop_created_idx").on(table.shopId, table.createdAt),
    index("orders_buyer_idx").on(table.buyerId),
  ],
);

export const orderLines = sqliteTable(
  "order_lines",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    itemId: integer("item_id").references(() => items.id, { onDelete: "set null" }),
    heardText: text("heard_text").notNull().default(""),
    qtyMilli: integer("qty_milli").notNull(),
    unit: text("unit").$type<Unit>().notNull(),
    ratePaise: integer("rate_paise"),
    amountPaise: integer("amount_paise").notNull().default(0),
    confidence: real("confidence").notNull().default(1),
    flags: text("flags", { mode: "json" })
      .$type<LineFlag[]>()
      .notNull()
      .default(sql`'[]'`),
    /** The buyer's usual quantity when the line was priced, for "usually 2". */
    usualQtyMilli: integer("usual_qty_milli"),
    position: integer("position").notNull(),
    /** The price said in the order for this line, when its rate comes from one. */
    saidPrice: text("said_price", { mode: "json" }).$type<AppliedSaidPrice>(),
  },
  (table) => [index("order_lines_order_idx").on(table.orderId)],
);

export const CORRECTION_FIELDS = ["item", "qty", "unit", "rate", "added", "removed"] as const;
export type CorrectionField = (typeof CORRECTION_FIELDS)[number];

/** Every edit the retailer makes on a draft. Feeds the accuracy numbers on /stats. */
export const corrections = sqliteTable(
  "corrections",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** Null when the line was removed. */
    orderLineId: integer("order_line_id"),
    field: text("field").$type<CorrectionField>().notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    createdAt: integer("created_at").notNull().default(now),
  },
  (table) => [index("corrections_order_idx").on(table.orderId)],
);

export type ShopRow = typeof shops.$inferSelect;
export type ItemRow = typeof items.$inferSelect;
export type BuyerRow = typeof buyers.$inferSelect;
export type BuyerItemRow = typeof buyerItems.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderLineRow = typeof orderLines.$inferSelect;
export type CorrectionRow = typeof corrections.$inferSelect;
