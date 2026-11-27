"use client";

import { Card, Chip, ListRow } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import { formatRupees } from "@/lib/money";
import type { DraftItem } from "./onboarding-items";

interface OnboardingItemRowsProps {
  items: DraftItem[];
  /** Makes each row a button that opens the fix sheet. */
  onPick?: (item: DraftItem) => void;
}

/** The items heard so far: name, unit and rate, with a red "Rate?" where none was said. */
export function OnboardingItemRows({ items, onPick }: OnboardingItemRowsProps) {
  const t = useT();
  const lang = useLang();
  return (
    <Card className="divide-y divide-rule">
      {items.map((item) => (
        <ListRow
          key={item.uid}
          lang={lang}
          onClick={onPick ? () => onPick(item) : undefined}
          title={item.name}
          subtitle={t("rates.perUnit", { unit: t(`units.${item.unit}`) })}
          trailing={
            item.ratePaise === null ? (
              <Chip tone="rate">{t("rates.rateMissing")}</Chip>
            ) : (
              <span className="num text-item font-semibold text-ink">{formatRupees(item.ratePaise)}</span>
            )
          }
        />
      ))}
    </Card>
  );
}
