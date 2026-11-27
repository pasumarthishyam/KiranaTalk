import { redirect } from "next/navigation";
import { BuyerPicker } from "@/components/flow/buyer-picker";
import { OrderMissing } from "@/components/flow/order-missing";
import { voiceModeFor } from "@/components/shared/voice";
import { getShopLanguage, getStatus } from "@/server/shop";
import { loadOrder } from "../load-order";

export const dynamic = "force-dynamic";

interface BuyerPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** "Whose order?": the suggested buyer, recent buyers, a new buyer, or skip. */
export default async function BuyerPage({ params, searchParams }: BuyerPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const loaded = loadOrder(id);
  if (!loaded) return <OrderMissing lang={getShopLanguage()} />;
  const { order, suggestions } = loaded;
  // Only a draft can change hands; a sent order opens as its read-only bill.
  if (order.status !== "draft") redirect(`/orders/${order.id}`);
  return (
    <BuyerPicker
      order={order}
      suggestions={suggestions}
      isNew={query.new === "1"}
      voiceMode={voiceModeFor(getStatus().speech)}
    />
  );
}
