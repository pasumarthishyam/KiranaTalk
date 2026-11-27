"use client";

import { CloudOff, RotateCcw } from "lucide-react";
import { AppShell, Button, EmptyState } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/** Any screen that failed to render. Never shows the error itself: only what to do next. */
export default function ErrorPage({ reset }: ErrorPageProps) {
  const t = useT();
  const lang = useLang();
  return (
    <AppShell lang={lang} contentClassName="flex items-center justify-center">
      <EmptyState
        icon={CloudOff}
        headline={t("system.errorTitle")}
        body={t("system.errorBody")}
        action={
          <>
            <Button size="lg" fullWidth icon={RotateCcw} onClick={reset}>
              {t("common.retry")}
            </Button>
            <Button variant="ghost" size="lg" fullWidth href="/">
              {t("system.goHome")}
            </Button>
          </>
        }
      />
    </AppShell>
  );
}
