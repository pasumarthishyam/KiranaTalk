"use client";

import { Trash } from "lucide-react";
import { useState, type FormEvent, type RefObject } from "react";
import { parseRupees, rateFieldText } from "@/components/shared/rupees";
import { UnitPicker } from "@/components/shared/unit-picker";
import { Button, Card, NumberField, Sheet, TextField } from "@/components/ui";
import type { Unit } from "@/engine/types";
import { useLang, useT } from "@/i18n/client";
import { Digits } from "./digits";
import { OnboardingItemRows } from "./onboarding-item-rows";
import type { DraftItem } from "./onboarding-items";

interface ReviewStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  items: DraftItem[];
  onItems: (items: DraftItem[]) => void;
}

/** Step 4: the list to check. Tap a row to fix it; "Done" never waits for missing rates. */
export function ReviewStep({ headingRef, items, onItems }: ReviewStepProps) {
  const t = useT();
  const [editing, setEditing] = useState<DraftItem | null>(null);
  const [open, setOpen] = useState(false);
  const missing = items.filter((item) => item.ratePaise === null).length;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-title font-semibold text-ink outline-none">
          {t("onboarding.reviewTitle")}
        </h2>
        <p className="mt-1 text-body text-ink-mute">{t("onboarding.reviewHint")}</p>
      </div>
      {items.length === 0 ? (
        <Card padded>
          <p className="text-body text-ink-mute">{t("onboarding.reviewEmpty")}</p>
        </Card>
      ) : (
        <>
          {missing > 0 ? (
            <p className="text-body font-medium text-stamp">
              <Digits
                text={
                  missing === 1
                    ? t("onboarding.missingRatesOne")
                    : t("onboarding.missingRates", { count: missing })
                }
              />
            </p>
          ) : null}
          <OnboardingItemRows
            items={items}
            onPick={(item) => {
              setEditing(item);
              setOpen(true);
            }}
          />
        </>
      )}
      <ItemSheet
        item={editing}
        open={open}
        onOpenChange={setOpen}
        onSave={(saved) => {
          onItems(items.map((item) => (item.uid === saved.uid ? saved : item)));
          setOpen(false);
        }}
        onRemove={(removed) => {
          onItems(items.filter((item) => item.uid !== removed.uid));
          setOpen(false);
        }}
      />
    </section>
  );
}

interface ItemSheetProps {
  item: DraftItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (item: DraftItem) => void;
  onRemove: (item: DraftItem) => void;
}

function ItemSheet({ item, open, onOpenChange, onSave, onRemove }: ItemSheetProps) {
  const t = useT();
  const lang = useLang();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("onboarding.editTitle")}
      closeLabel={t("common.close")}
      lang={lang}
    >
      {item ? <ItemForm key={item.uid} item={item} onSave={onSave} onRemove={onRemove} /> : null}
    </Sheet>
  );
}

function ItemForm({
  item,
  onSave,
  onRemove,
}: {
  item: DraftItem;
  onSave: (item: DraftItem) => void;
  onRemove: (item: DraftItem) => void;
}) {
  const t = useT();
  const [name, setName] = useState(item.name);
  const [unit, setUnit] = useState<Unit>(item.unit);
  const [rate, setRate] = useState(rateFieldText(item.ratePaise));
  const [invalid, setInvalid] = useState(false);

  const save = (event?: FormEvent) => {
    event?.preventDefault();
    const ratePaise = parseRupees(rate);
    if (ratePaise === undefined) {
      setInvalid(true);
      return;
    }
    const trimmed = name.trim() || item.name;
    // A new name means a different item than the one matched, so it is added as a new item.
    const renamed = trimmed !== item.name;
    onSave({ ...item, name: trimmed, itemId: renamed ? null : item.itemId, unit, ratePaise });
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <TextField
        label={t("onboarding.nameLabel")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        hint={item.itemId !== null ? t("onboarding.newItemHint") : undefined}
        autoComplete="off"
        maxLength={80}
      />
      <UnitPicker label={t("onboarding.unitLabel")} value={unit} onChange={setUnit} />
      <NumberField
        label={t("rates.rateLabel")}
        prefix="₹"
        suffix={t("draft.ratePer", { unit: t(`units.${unit}`) })}
        value={rate}
        onChange={(event) => {
          setRate(event.target.value);
          setInvalid(false);
        }}
        placeholder="0"
        error={invalid ? t("rates.rateInvalid") : undefined}
      />
      <div className="flex flex-col gap-2">
        <Button type="submit" size="lg" fullWidth>
          {t("common.done")}
        </Button>
        <Button variant="ghost" icon={Trash} fullWidth onClick={() => onRemove(item)}>
          {t("common.remove")}
        </Button>
      </div>
    </form>
  );
}
