/**
 * "Whose order?" (spec 7.7): ranks buyers by Jaccard overlap between the order's items and each
 * buyer's usual list. Ties go to the buyer with the larger usual list, then the lower id.
 */
import type { BuyerContext, BuyerSuggestion } from "./types";

/** Every buyer with its overlap score, best first. */
export function suggestBuyers(itemIds: number[], buyers: BuyerContext[]): BuyerSuggestion[] {
  const order = new Set(itemIds);
  return buyers
    .map((buyer) => {
      const usual = new Set(buyer.usual.map((row) => row.itemId));
      const shared = [...order].filter((id) => usual.has(id)).length;
      const union = order.size + usual.size - shared;
      return {
        buyerId: buyer.buyerId,
        score: union === 0 ? 0 : shared / union,
        matchedCount: shared,
        size: usual.size,
      };
    })
    .sort((a, b) => b.score - a.score || b.size - a.size || a.buyerId - b.buyerId)
    .map(({ buyerId, score, matchedCount }) => ({ buyerId, score, matchedCount }));
}
