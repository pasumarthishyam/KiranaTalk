import { AboutLink } from "@/components/about/about-link";
import { HomeAside, HomeIntro } from "@/components/flow/home-aside";
import { HomeCapture } from "@/components/flow/home-capture";
import { LanguageButton } from "@/components/flow/language-button";
import { TodayOrders } from "@/components/flow/today-orders";
import { TabBar } from "@/components/nav/tab-bar";
import { voiceModeFor } from "@/components/shared/voice";
import { AppShell, Header } from "@/components/ui";
import { ERROR_CODES, type ErrorCode } from "@/lib/errors";
import { listOrders } from "@/server/orders";
import { listSamples } from "@/server/samples";
import { getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** `/?shared=<CODE>` comes from the share-in route when a shared file or text failed. */
function sharedErrorOf(value: string | string[] | undefined): ErrorCode | null {
  return ERROR_CODES.find((code) => code === value) ?? null;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const { shared } = await searchParams;
  const status = getStatus();
  const orders = listOrders({ scope: "today" });
  const samples = listSamples();
  const lang = status.shop.language;

  return (
    <AppShell
      lang={lang}
      header={
        <Header
          // Wraps to two lines at most; the taller line box keeps Telugu and Hindi marks unclipped.
          title={<span className="line-clamp-2 leading-[1.6]">{status.shop.name}</span>}
          actions={<LanguageButton current={lang} />}
        />
      }
      intro={<HomeIntro />}
      aside={<HomeAside status={status} />}
      bottomBar={<TabBar active="orders" />}
      contentClassName="flex flex-col"
    >
      <HomeCapture
        captureMode={voiceModeFor(status.speech)}
        demoMode={status.demoMode}
        liveUrl={status.liveUrl}
        samples={samples}
        hasOrders={orders.length > 0}
        sharedError={sharedErrorOf(shared)}
        // Only the demo shop points at the About page: a retailer's own shop keeps Home to his work.
        footer={status.shop.isDemo ? <AboutLink lang={lang} /> : null}
      >
        <TodayOrders orders={orders} lang={lang} />
      </HomeCapture>
    </AppShell>
  );
}
