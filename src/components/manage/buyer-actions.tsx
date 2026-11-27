"use client";

import { Mic, Repeat } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { VoiceMode } from "@/voice/use-voice-input";
import { NewOrderSheet } from "./new-order-sheet";
import { failureKey } from "@/components/shared/voice";

interface BuyerActionsProps {
  buyerId: number;
  buyerName: string;
  /** False when the buyer has neither a sent bill nor a usual list to repeat. */
  canRepeat: boolean;
  voiceMode: VoiceMode;
}

/** "Repeat last order" and "New order" at the top of a buyer's page. */
export function BuyerActions({ buyerId, buyerName, canRepeat, voiceMode }: BuyerActionsProps) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [repeating, setRepeating] = useState(false);
  const [ordering, setOrdering] = useState(false);

  const repeat = async () => {
    setRepeating(true);
    const result = await api.repeatLastOrder(buyerId);
    if (!result.ok) {
      setRepeating(false);
      toast.show(t(failureKey(result)), { tone: "error" });
      return;
    }
    router.push(`/orders/${result.data.id}?new=1`);
  };

  return (
    <>
      {/* Stacked, full width: side by side, Telugu and Hindi labels broke over two or three lines. */}
      <div className="flex flex-col gap-3">
        {canRepeat ? (
          <Button size="lg" fullWidth icon={Repeat} loading={repeating} onClick={() => void repeat()}>
            {t("buyers.repeatLast")}
          </Button>
        ) : null}
        <Button
          size="lg"
          fullWidth
          variant={canRepeat ? "secondary" : "primary"}
          icon={Mic}
          disabled={repeating}
          onClick={() => setOrdering(true)}
        >
          {t("buyers.newOrder")}
        </Button>
      </div>
      <NewOrderSheet
        open={ordering}
        onOpenChange={setOrdering}
        buyerId={buyerId}
        buyerName={buyerName}
        voiceMode={voiceMode}
      />
    </>
  );
}
