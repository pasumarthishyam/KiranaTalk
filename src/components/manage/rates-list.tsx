"use client";

import { Clock } from "lucide-react";
import { Card, Chip, ListRow } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { ItemDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";

interface RatesListProps {
  items: ItemDTO[];
  onPick: (item: ItemDTO) => void;
}

/** The ruled catalogue: name in the shop's language, unit, and the rate or its problem mark. */
export function RatesList({ items, onPick }: RatesListProps) {
  const t = useT();
  const lang = useLang();
  return (
    <Card className="divide-y divide-rule">
      {items.map((item) => {
        const unit = t(`units.${item.defaultUnit}`);
        return (
          <ListRow
            key={item.id}
            lang={lang}
            onClick={() => onPick(item)}
            title={item.name}
            subtitle={
              item.rateOld
                ? `${t("rates.perUnit", { unit })} · ${t("rates.oldRate")}`
                : t("rates.perUnit", { unit })
            }
            trailing={
              item.ratePaise === null ? (
                <Chip tone="rate">{t("rates.rateMissing")}</Chip>
              ) : item.rateOld ? (
                <Chip tone="rate" icon={Clock}>
                  <span className="num text-body">{formatRupees(item.ratePaise)}</span>
                </Chip>
              ) : (
                <span className="num text-item font-semibold text-ink">{formatRupees(item.ratePaise)}</span>
              )
            }
          />
        );
      })}
    </Card>
  );
}
