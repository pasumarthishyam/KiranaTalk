import { AppShell, Card, Skeleton, SkeletonRows } from "@/components/ui";
import { translator } from "@/i18n";
import { getShopLanguage } from "@/server/shop";

/** Shown while a screen's data loads: the page's frame on paper, with quiet placeholder rows. */
export default function Loading() {
  const lang = getShopLanguage();
  const t = translator(lang);
  return (
    <AppShell
      lang={lang}
      header={
        <div className="flex min-h-16 items-center border-b border-rule px-4">
          <Skeleton className="h-5 w-40" />
        </div>
      }
    >
      <p role="status" className="sr-only">
        {t("system.loading")}
      </p>
      <Card>
        <SkeletonRows rows={4} />
      </Card>
      <Skeleton className="mt-6 mb-2 ml-1 h-3 w-24" />
      <Card>
        <SkeletonRows rows={3} />
      </Card>
    </AppShell>
  );
}
