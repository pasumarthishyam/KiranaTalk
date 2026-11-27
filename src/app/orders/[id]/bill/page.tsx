import { FilePenLine } from "lucide-react";
import { BackLink } from "@/components/shared/back-link";
import { BillNumber } from "@/components/flow/bill-number";
import { BillScreen } from "@/components/flow/bill-screen";
import { OrderMissing } from "@/components/flow/order-missing";
import { AppShell, Button, EmptyState, Header } from "@/components/ui";
import { translator } from "@/i18n";
import { getShop, toShopDTO } from "@/server/shop";
import { loadOrder } from "../load-order";

export const dynamic = "force-dynamic";

interface BillPageProps {
  params: Promise<{ id: string }>;
}

/** The bill image as the buyer will get it, with Share and Download. */
export default async function BillPage({ params }: BillPageProps) {
  const { id } = await params;
  const shop = toShopDTO(getShop());
  const loaded = loadOrder(id);
  if (!loaded) return <OrderMissing lang={shop.language} />;
  const { order } = loaded;

  if (order.status === "draft" && !order.canShare) {
    const t = translator(shop.language);
    const draftHref = `/orders/${order.id}`;
    return (
      <AppShell
        header={
          <Header
            title={t("bill.title")}
            leading={<BackLink href={draftHref} label={t("common.back")} />}
            actions={
              <BillNumber billNo={order.billNo} label={t("flowCommon.billNumber", { no: order.billNo })} />
            }
          />
        }
      >
        <EmptyState
          icon={FilePenLine}
          headline={t("billScreen.notReadyTitle")}
          body={t("billScreen.notReadyBody")}
          action={
            <Button href={draftHref} variant="primary">
              {t("billScreen.backToDraft")}
            </Button>
          }
        />
      </AppShell>
    );
  }

  return <BillScreen initialOrder={order} shop={shop} />;
}
