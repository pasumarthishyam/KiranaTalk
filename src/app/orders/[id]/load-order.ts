import type { OrderWithSuggestions } from "@/lib/api-client";
import { isAppError } from "@/lib/errors";
import { getOrder } from "@/server/orders";

/** The order behind an `/orders/[id]` URL, or null when the id is not a number or not found. */
export function loadOrder(id: string): OrderWithSuggestions | null {
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) return null;
  try {
    return getOrder(orderId);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") return null;
    throw error;
  }
}
