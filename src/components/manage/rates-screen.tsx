"use client";

import { CircleCheck, Plus, Search, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { TabBar } from "@/components/nav/tab-bar";
import { AppShell, Button, EmptyState, Header, Segmented, TextField } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { ItemDTO, RateChangeDTO } from "@/lib/api-types";
import type { VoiceMode } from "@/voice/use-voice-input";
import { NewItemSheet } from "./new-item-sheet";
import { RateSheet } from "./rate-sheet";
import { RatesList } from "./rates-list";
import { RatesVoiceBar } from "./rates-voice-bar";

type Filter = "all" | "missing" | "old";

interface RatesScreenProps {
  initialItems: ItemDTO[];
  voiceMode: VoiceMode;
}

function matches(item: ItemDTO, needle: string): boolean {
  if (needle === "") return true;
  return [item.name, item.nameEn, item.nameTe ?? "", item.nameHi ?? ""].some((name) =>
    name.toLowerCase().includes(needle),
  );
}

/** The list after a spoken rate update, leaving out rates the server reported as not applied. */
function applyChanges(items: ItemDTO[], changes: RateChangeDTO[], now: number): ItemDTO[] {
  const byId = new Map(
    changes.filter((change) => change.applied !== false).map((change) => [change.itemId, change]),
  );
  return items.map((item) => {
    const change = byId.get(item.id);
    if (!change) return item;
    return {
      ...item,
      ratePaise: change.newRatePaise,
      defaultUnit: change.unit,
      rateUpdatedAt: now,
      rateOld: false,
    };
  });
}

/** The Rates tab: search, filter, tap to edit, add a new item, or say several rate changes at once. */
export function RatesScreen({ initialItems, voiceMode }: RatesScreenProps) {
  const t = useT();
  const lang = useLang();
  const [items, setItems] = useState(initialItems);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<ItemDTO | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  /** The "New item" sheet: closed, or open with the name it starts from. */
  const [adding, setAdding] = useState<{ name: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const counts = useMemo(
    () => ({
      all: items.length,
      missing: items.filter((item) => item.ratePaise === null).length,
      old: items.filter((item) => item.rateOld).length,
    }),
    [items],
  );

  const needle = query.trim().toLowerCase();
  const shown = items.filter(
    (item) =>
      matches(item, needle) &&
      (filter === "all" || (filter === "missing" ? item.ratePaise === null : item.rateOld)),
  );

  const filterLabel = (key: "rates.all" | "rates.needsRate" | "rates.old", count: number) => (
    <span>
      {t(key)} <span className="num">{count}</span>
    </span>
  );

  return (
    <AppShell
      lang={lang}
      header={
        <Header
          title={t("nav.rates")}
          actions={
            <Button variant="ghost" icon={Plus} onClick={() => setAdding({ name: "" })}>
              {t("rates.newItem")}
            </Button>
          }
        />
      }
      bottomBar={
        // The voice bar rides on the tab bar, so the pair is pinned together.
        <div className="sticky bottom-0 z-30">
          <RatesVoiceBar
            voiceMode={voiceMode}
            onChanges={(changes) => setItems((current) => applyChanges(current, changes, Date.now()))}
          />
          <TabBar active="rates" />
        </div>
      }
    >
      <div className="sticky top-16 z-20 -mx-4 -mt-4 flex flex-col gap-3 bg-paper px-4 pt-3 pb-3">
        <TextField
          type="search"
          label={<span className="sr-only">{t("rates.searchLabel")}</span>}
          placeholder={t("rates.searchPlaceholder")}
          prefix={<Search size={20} strokeWidth={2} />}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          enterKeyHint="search"
          autoComplete="off"
        />
        <Segmented<Filter>
          aria-label={t("rates.filterLabel")}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: filterLabel("rates.all", counts.all) },
            { value: "missing", label: filterLabel("rates.needsRate", counts.missing) },
            { value: "old", label: filterLabel("rates.old", counts.old) },
          ]}
        />
      </div>

      <p className="sr-only" aria-live="polite">
        {t("rates.shown", { count: shown.length })}
      </p>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {shown.length > 0 ? (
        <div className="mt-1">
          <RatesList
            items={shown}
            onPick={(item) => {
              setEditing(item);
              setSheetOpen(true);
            }}
          />
        </div>
      ) : needle !== "" ? (
        <EmptyState
          icon={SearchX}
          headline={t("rates.noMatchTitle", { query: query.trim() })}
          body={t("rates.noMatchBody")}
          action={
            // Searching for something the shop does not have yet is the moment to add it.
            <div className="flex flex-col items-stretch gap-2">
              <Button variant="primary" icon={Plus} onClick={() => setAdding({ name: query.trim() })}>
                {t("rates.addQuery", { query: query.trim() })}
              </Button>
              <Button variant="secondary" onClick={() => setQuery("")}>
                {t("rates.clearSearch")}
              </Button>
            </div>
          }
        />
      ) : (
        <EmptyState
          icon={CircleCheck}
          headline={filter === "missing" ? t("rates.noneMissing") : t("rates.noneOld")}
          action={
            <Button variant="secondary" onClick={() => setFilter("all")}>
              {t("rates.showAll")}
            </Button>
          }
        />
      )}

      <NewItemSheet
        open={adding !== null}
        onOpenChange={(open) => {
          if (!open) setAdding(null);
        }}
        voiceMode={voiceMode}
        items={items}
        initialName={adding?.name}
        onAdded={(added) => {
          setItems((current) => [...current, added].sort((a, b) => a.name.localeCompare(b.name, lang)));
          setAdding(null);
          // Show the new item: a search or filter that hides it would look like it was not saved.
          setQuery("");
          setFilter("all");
          setAnnouncement(t("rates.itemAdded", { name: added.name }));
        }}
      />

      <RateSheet
        item={editing}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onSaved={(saved) => {
          setItems((current) => current.map((item) => (item.id === saved.id ? saved : item)));
          setSheetOpen(false);
          setAnnouncement(t("rates.saved", { name: saved.name }));
        }}
      />
    </AppShell>
  );
}
