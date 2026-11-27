"use client";

import { ClipboardPaste } from "lucide-react";
import { useId, useSyncExternalStore } from "react";
import { Button, Sheet } from "@/components/ui";
import { useT } from "@/i18n/client";

interface PasteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list text; kept by the caller so an error does not lose it. */
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string) => void;
}

const noopSubscribe = () => () => undefined;

function canReadClipboard(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";
}

/** A typed or copied order list (the "Rice 2 / Oil / Batani 6" kind) becomes a bill. */
export function PasteSheet({ open, onOpenChange, value, onChange, onSubmit }: PasteSheetProps) {
  const t = useT();
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  const clipboard = useSyncExternalStore(noopSubscribe, canReadClipboard, () => false);
  const text = value.trim();

  const paste = async () => {
    try {
      const pasted = await navigator.clipboard.readText();
      if (pasted.trim() !== "") onChange(value.trim() === "" ? pasted : `${value.trimEnd()}\n${pasted}`);
    } catch {
      // Permission refused: the field is still there to long-press and paste into.
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("home.pasteTitle")}
      closeLabel={t("common.close")}
      actions={
        <Button variant="primary" size="lg" fullWidth disabled={text === ""} onClick={() => onSubmit(text)}>
          {t("home.makeBill")}
        </Button>
      }
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (text !== "") onSubmit(text);
        }}
      >
        <div className="flex min-h-12 items-center justify-between gap-3">
          <label htmlFor={fieldId} className="text-body font-medium text-ink">
            {t("home.pasteLabel")}
          </label>
          {clipboard ? (
            <Button variant="ghost" icon={ClipboardPaste} onClick={() => void paste()} className="-mr-3">
              {t("home.pasteFromClipboard")}
            </Button>
          ) : null}
        </div>
        <textarea
          id={fieldId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={t("home.pastePlaceholder")}
          aria-describedby={hintId}
          rows={9}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          className="min-h-56 w-full resize-y rounded-control border border-rule-strong bg-card px-4 py-3 text-item text-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-ink-mute/70 focus:border-pen focus:ring-2 focus:ring-pen-ring"
        />
        <p id={hintId} className="text-caption text-ink-mute">
          {t("home.pasteHint")}
        </p>
      </form>
    </Sheet>
  );
}
