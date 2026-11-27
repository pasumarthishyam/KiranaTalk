import type { OnboardingItemDTO } from "@/lib/api-types";

/** An item being set up, with a stable id for lists and edits. */
export interface DraftItem extends OnboardingItemDTO {
  uid: number;
}

/** Same catalogue item, or the same spoken name for an item that is not in the catalogue. */
function sameItem(a: OnboardingItemDTO, b: OnboardingItemDTO): boolean {
  if (a.itemId !== null || b.itemId !== null) return a.itemId === b.itemId;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

/**
 * Adds what was just heard to the list. An item said again takes the new unit, and the new rate
 * when one was said; otherwise it keeps the rate it had.
 */
export function mergeItems(
  current: DraftItem[],
  incoming: OnboardingItemDTO[],
  nextUid: () => number,
): DraftItem[] {
  const merged = [...current];
  for (const item of incoming) {
    const index = merged.findIndex((existing) => sameItem(existing, item));
    const existing = index === -1 ? undefined : merged[index];
    if (existing) {
      merged[index] = {
        ...existing,
        ...item,
        uid: existing.uid,
        ratePaise: item.ratePaise ?? existing.ratePaise,
      };
    } else {
      merged.push({ ...item, uid: nextUid() });
    }
  }
  return merged;
}
