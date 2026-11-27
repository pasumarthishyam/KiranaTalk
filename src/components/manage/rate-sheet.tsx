"use client";

import { useState, type FormEvent } from "react";
import { parseRupees, rateFieldText } from "@/components/shared/rupees";
import { failureKey } from "@/components/shared/voice";
import { Banner, Button, NumberField, Segmented, Sheet } from "@/components/ui";
import type { RateType } from "@/engine/types";
import type { MessageKey } from "@/i18n";
import { useLang, useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { ItemDTO } from "@/lib/api-types";

interface RateSheetProps {
  /** The item being edited; kept while the sheet animates closed. */
  item: ItemDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (item: ItemDTO) => void;
}

/** Edit one item's shop rate and whether it is fixed or changes often. */
export function RateSheet({ item, open, onOpenChange, onSaved }: RateSheetProps) {
  const t = useT();
  const lang = useLang();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={item?.name ?? ""}
      description={item && item.nameEn !== item.name ? item.nameEn : undefined}
      closeLabel={t("common.close")}
      lang={lang}
    >
      {item ? <RateForm key={item.id} item={item} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function RateForm({ item, onSaved }: { item: ItemDTO; onSaved: (item: ItemDTO) => void }) {
  const t = useT();
  const [rate, setRate] = useState(rateFieldText(item.ratePaise));
  const [rateType, setRateType] = useState<RateType>(item.rateType);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const ratePaise = parseRupees(rate);
    if (ratePaise === undefined) {
      setInvalid(true);
      return;
    }
    setSaving(true);
    setProblem(null);
    const result = await api.updateItem(item.id, { ratePaise, rateType });
    setSaving(false);
    if (!result.ok) {
      setProblem(failureKey(result));
      return;
    }
    onSaved(result.data);
  };

  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
      <NumberField
        label={t("rates.rateLabel")}
        prefix="₹"
        suffix={t("draft.ratePer", { unit: t(`units.${item.defaultUnit}`) })}
        value={rate}
        onChange={(event) => {
          setRate(event.target.value);
          setInvalid(false);
        }}
        placeholder="0"
        hint={t("rates.rateHint")}
        error={invalid ? t("rates.rateInvalid") : undefined}
        autoFocus
      />
      <div className="flex flex-col gap-2">
        <span className="text-body font-medium text-ink">{t("rates.rateTypeLabel")}</span>
        <Segmented<RateType>
          aria-label={t("rates.rateTypeLabel")}
          value={rateType}
          onChange={setRateType}
          options={[
            { value: "fixed", label: t("rates.fixed") },
            { value: "changing", label: t("rates.changing") },
          ]}
        />
        <p className="text-caption text-ink-mute">{t("rates.changingHint")}</p>
      </div>
      {problem ? <Banner tone="error">{t(problem)}</Banner> : null}
      <Button type="submit" size="lg" fullWidth loading={saving}>
        {t("common.save")}
      </Button>
    </form>
  );
}
