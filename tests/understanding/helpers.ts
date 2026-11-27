import { vi } from "vitest";

import type { CatalogueItem, UnderstandingProvider } from "@/engine/types";
import type { StructuredClient } from "@/understanding/claude";

export const CATALOGUE: CatalogueItem[] = [
  {
    id: 12,
    nameEn: "Toor dal",
    nameTe: "కంది పప్పు",
    nameHi: "अरहर दाल",
    aliases: ["kandi pappu", "pappu"],
    defaultUnit: "kg",
    ratePaise: 14000,
    rateUpdatedAt: 1,
    rateType: "changing",
  },
  {
    id: 3,
    nameEn: "Rice",
    nameTe: "బియ్యం",
    nameHi: "चावल",
    aliases: ["biyyam"],
    defaultUnit: "kg",
    ratePaise: 5550,
    rateUpdatedAt: 1,
    rateType: "fixed",
  },
  {
    id: 7,
    nameEn: "Sunflower oil",
    nameTe: null,
    nameHi: null,
    aliases: [],
    defaultUnit: "l",
    ratePaise: null,
    rateUpdatedAt: null,
    rateType: "changing",
  },
];

export type ParseMock = ReturnType<typeof vi.fn<StructuredClient["messages"]["parse"]>>;

/** A fake Anthropic client whose `messages.parse` answers with the given result or throws. */
export function fakeClient(answer: { stop_reason: string; parsed_output: unknown } | Error): {
  client: StructuredClient;
  parse: ParseMock;
} {
  const parse = vi.fn<StructuredClient["messages"]["parse"]>(async () => {
    if (answer instanceof Error) throw answer;
    return answer as { stop_reason: "end_turn"; parsed_output: unknown };
  });
  return { client: { messages: { parse } }, parse };
}

/** A stand-in for the engine's rules provider, which another agent builds. */
export function fakeRules(): UnderstandingProvider {
  return {
    name: "rules",
    extractOrder: vi.fn(async () => ({ relativeToUsual: false, lines: [], unmatched: ["from rules"] })),
    interpretFix: vi.fn(async () => []),
    extractRates: vi.fn(async () => []),
    extractCatalogueItems: vi.fn(async () => []),
  };
}
