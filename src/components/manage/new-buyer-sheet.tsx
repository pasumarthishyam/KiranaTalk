"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NewBuyerSheet } from "@/components/shared/new-buyer-sheet";
import { failureText } from "@/components/shared/voice";
import { Button } from "@/components/ui";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { VoiceMode } from "@/voice/use-voice-input";

interface NewBuyerButtonProps {
  voiceMode: VoiceMode;
  /** A full-width primary button (empty state) instead of the quiet header action. */
  prominent?: boolean;
}

/** "New buyer" on the Buyers tab: the shared sheet, then the new buyer's page. */
export function NewBuyerButton({ voiceMode, prominent = false }: NewBuyerButtonProps) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const add = async (name: string): Promise<string | null> => {
    const result = await api.createBuyer(name);
    if (!result.ok) return failureText(t, result);
    router.push(`/buyers/${result.data.id}`);
    return null;
  };

  return (
    <>
      <Button
        variant={prominent ? "primary" : "ghost"}
        size={prominent ? "lg" : "md"}
        icon={Plus}
        fullWidth={prominent}
        onClick={() => setOpen(true)}
      >
        {t("buyers.newBuyer")}
      </Button>
      <NewBuyerSheet open={open} onOpenChange={setOpen} voiceMode={voiceMode} onAdd={add} />
    </>
  );
}
