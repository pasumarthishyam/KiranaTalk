import { DraftBill } from "@/components/flow/draft-bill";
import { OrderMissing } from "@/components/flow/order-missing";
import { voiceModeFor } from "@/components/shared/voice";
import { getShopLanguage, getStatus } from "@/server/shop";
import { loadOrder } from "./load-order";

export const dynamic = "force-dynamic";

interface DraftPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The draft bill: every line with its marks, edits by tap or by voice, then Share bill. */
export default async function DraftPage({ params, searchParams }: DraftPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const loaded = loadOrder(id);
  if (!loaded) return <OrderMissing lang={getShopLanguage()} />;
  const status = getStatus();
  return (
    <DraftBill
      key={loaded.order.id}
      initialOrder={loaded.order}
      initialSuggestions={loaded.suggestions}
      captureMode={voiceModeFor(status.speech)}
      arrive={query.new === "1"}
    />
  );
}
