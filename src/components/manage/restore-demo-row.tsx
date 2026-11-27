"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner, Button, ListRow, Sheet } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n";
import { api } from "@/lib/api-client";
import { failureKey } from "@/components/shared/voice";

/** "Restore the demo shop", behind a confirm sheet because it wipes the shop's data. */
export function RestoreDemoRow() {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const restore = async () => {
    setRestoring(true);
    setProblem(null);
    const result = await api.restoreDemo();
    if (!result.ok) {
      setRestoring(false);
      setProblem(failureKey(result));
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <>
      <ListRow
        icon={RotateCcw}
        title={t("more.restore")}
        subtitle={t("more.restoreHint")}
        onClick={() => setOpen(true)}
        lang={lang}
      />
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (restoring) return;
          setOpen(next);
          if (!next) setProblem(null);
        }}
        title={t("more.restoreTitle")}
        description={t("more.restoreBody")}
        lang={lang}
        actions={
          <>
            <Button variant="danger" size="lg" fullWidth loading={restoring} onClick={() => void restore()}>
              {t("more.restoreConfirm")}
            </Button>
            <Button variant="ghost" fullWidth disabled={restoring} onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </>
        }
      >
        {problem ? <Banner tone="error">{t(problem)}</Banner> : null}
      </Sheet>
    </>
  );
}
