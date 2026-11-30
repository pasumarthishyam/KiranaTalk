import {
  APIConnectionTimeoutError,
  APIUserAbortError,
  AuthenticationError,
  InternalServerError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { getEnv } from "@/lib/env";
import {
  ClaudeUnderstandingError,
  createClaudeProvider,
  defineTask,
  OUTPUT_FORMATS,
  TASKS,
  type StructuredClient,
} from "@/understanding/claude";
import { createUnderstanding, selectUnderstanding, UnderstandingTimeoutError } from "@/understanding/index";
import { buildSystemText, INSTRUCTIONS, renderCatalogue } from "@/understanding/prompts";
import { toExtractResult } from "@/understanding/schemas";

import { CATALOGUE, fakeClient, fakeRules } from "./helpers";

const env = getEnv({ ANTHROPIC_API_KEY: "sk-ant-test" });

function claudeWith(answer: Parameters<typeof fakeClient>[0]) {
  const { client, parse } = fakeClient(answer);
  return {
    provider: createClaudeProvider({ apiKey: "sk-ant-test", model: env.anthropicModel, client }),
    parse,
  };
}

const ORDER_INPUT = {
  text: "namaste anna. kandi pappu padi kilolu, biyyam rendu, Palukul okati",
  lang: "te" as const,
  catalogue: CATALOGUE,
  buyer: {
    buyerId: 1,
    name: "Lakshmi Stores",
    usual: [
      {
        itemId: 3,
        usualQtyMilli: 2000,
        unit: "kg" as const,
        lastRatePaise: 5400,
        lastRateAt: 1,
        timesOrdered: 6,
      },
    ],
  },
};

describe("Claude provider: the four tasks", () => {
  it("extractOrder maps snake_case output to the engine type", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        relative_to_usual: false,
        lines: [
          {
            item_id: 12,
            heard: "kandi pappu padi kilolu",
            qty: 10,
            unit: "kg",
            confidence: 0.93,
            action: "set",
            price: null,
          },
          { item_id: 3, heard: "biyyam", qty: null, unit: null, confidence: 1.4, action: "set", price: null },
        ],
        unmatched: ["Palukul okati"],
      },
    });
    expect(provider.name).toBe("claude");
    expect(await provider.extractOrder(ORDER_INPUT)).toEqual({
      relativeToUsual: false,
      lines: [
        {
          itemId: 12,
          heard: "kandi pappu padi kilolu",
          qty: 10,
          unit: "kg",
          confidence: 0.93,
          action: "set",
        },
        { itemId: 3, heard: "biyyam", qty: null, unit: null, confidence: 1, action: "set" },
      ],
      unmatched: ["Palukul okati"],
    });
  });

  it("extractOrder nulls an invented item id and zeroes its confidence", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        relative_to_usual: true,
        lines: [
          {
            item_id: 999,
            heard: "Sealar",
            qty: 1,
            unit: "packet",
            confidence: 0.8,
            action: "add",
            price: null,
          },
          { item_id: 3.5, heard: "rice", qty: 1, unit: "kg", confidence: 0.9, action: "remove", price: null },
        ],
        unmatched: [],
      },
    });
    const result = await provider.extractOrder(ORDER_INPUT);
    expect(result.relativeToUsual).toBe(true);
    expect(result.lines.map((l) => [l.itemId, l.confidence])).toEqual([
      [null, 0],
      [null, 0],
    ]);
    expect(result.lines[0]?.heard).toBe("Sealar");
  });

  /** One fix as Claude returns it; every field is always present. */
  const fixOut = (fields: Record<string, unknown>) => ({
    line: null,
    item_id: null,
    name: null,
    qty: null,
    unit: null,
    rate: null,
    heard: "",
    confidence: 0.9,
    ...fields,
  });

  it("interpretFix maps each op, converts rupees to paise and drops ops on unknown items", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        fixes: [
          fixOut({ op: "set_qty", line: 1, item_id: 3, qty: 1, heard: "rice okati" }),
          fixOut({ op: "add", item_id: 7, heard: "oil add cheyyi", confidence: 0.8 }),
          fixOut({ op: "add", item_id: 404, qty: 1, heard: "Mtr", confidence: 0.7 }),
          fixOut({ op: "remove", item_id: 12, heard: "pappu theeseyi" }),
          fixOut({ op: "set_rate", item_id: 12, unit: "kg", rate: 150.5, heard: "pappu rate 150.50" }),
          fixOut({ op: "remove", item_id: 404, heard: "xyz vaddu" }),
          fixOut({ op: "set_qty", item_id: 3, qty: 0, heard: "rice zero" }),
          fixOut({ op: "set_rate", line: 9, item_id: null, rate: 80, heard: "no such line" }),
        ],
      },
    });
    const ops = await provider.interpretFix({
      text: "...",
      lang: "te",
      catalogue: CATALOGUE,
      draft: [{ itemId: 3, heardText: "biyyam", qtyMilli: 2000, unit: "kg" }],
    });
    expect(ops).toEqual([
      { op: "set_qty", itemId: 3, qty: 1, unit: null, heard: "rice okati" },
      { op: "add", itemId: 7, qty: null, unit: null, heard: "oil add cheyyi", confidence: 0.8 },
      { op: "add", itemId: null, qty: 1, unit: null, heard: "Mtr", confidence: 0, name: "Mtr" },
      { op: "remove", itemId: 12, heard: "pappu theeseyi" },
      { op: "set_rate", itemId: 12, ratePaise: 15050, heard: "pappu rate 150.50" },
    ]);
  });

  it("interpretFix reaches a line kept as said through its line number", async () => {
    const { provider, parse } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        fixes: [
          fixOut({ op: "set_qty", line: 2, qty: 2, unit: "packet", heard: "MTR సాంబార్ 2 ప్యాకెట్లు" }),
          fixOut({ op: "set_rate", line: 2, rate: 80, heard: "MTR సాంబార్ రేటు 80" }),
          // A catalogue id beside the number of a line kept as said: the line on the bill wins.
          fixOut({ op: "remove", line: 3, item_id: 12, heard: "palukulu vaddu" }),
          // No real id, but the line has an item: the line's item is used.
          fixOut({ op: "set_qty", line: 1, item_id: 404, qty: 5, unit: "kg", heard: "rice 5 kilo" }),
          fixOut({ op: "add", line: 2, qty: 1, heard: "one more MTR Sambar" }),
        ],
      },
    });
    const ops = await provider.interpretFix({
      text: "...",
      lang: "te",
      catalogue: CATALOGUE,
      draft: [
        { itemId: 3, heardText: "biyyam", qtyMilli: 2000, unit: "kg" },
        { itemId: null, heardText: "MTR Sambar", qtyMilli: 1000, unit: "piece" },
        { itemId: null, heardText: "పలుకులు", qtyMilli: 500, unit: "kg" },
      ],
    });
    expect(ops).toEqual([
      {
        op: "set_qty",
        itemId: null,
        lineName: "MTR Sambar",
        qty: 2,
        unit: "packet",
        heard: "MTR సాంబార్ 2 ప్యాకెట్లు",
      },
      { op: "set_rate", itemId: null, lineName: "MTR Sambar", ratePaise: 8000, heard: "MTR సాంబార్ రేటు 80" },
      { op: "remove", itemId: null, lineName: "పలుకులు", heard: "palukulu vaddu" },
      { op: "set_qty", itemId: 3, qty: 5, unit: "kg", heard: "rice 5 kilo" },
      {
        op: "add",
        itemId: null,
        qty: 1,
        unit: null,
        heard: "one more MTR Sambar",
        confidence: 1,
        name: "MTR Sambar",
      },
    ]);
    // The draft goes to the model with its line numbers.
    const message = parse.mock.calls[0]?.[0].messages[0]?.content;
    expect(message).toContain("line | item_id | heard | qty unit");
    expect(message).toContain("2 | null | MTR Sambar | 1 piece");
  });

  it("interpretFix keeps a draft line's name whole, and trusts a real id that is on the draft", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        fixes: [
          fixOut({ op: "add", line: 2, qty: 1, rate: 99, heard: "one more Dettol at 99" }),
          // The line number and the id disagree: the id is checked and on the draft, so it wins.
          fixOut({ op: "remove", line: 2, item_id: 3, heard: "rice vaddu" }),
          fixOut({ op: "set_qty", line: 2.5, item_id: null, qty: 4, heard: "half a line" }),
        ],
      },
    });
    const ops = await provider.interpretFix({
      text: "...",
      lang: "en",
      catalogue: CATALOGUE,
      draft: [
        { itemId: 3, heardText: "rice", qtyMilli: 2000, unit: "kg" },
        { itemId: null, heardText: "Dettol 500 ml", qtyMilli: 1000, unit: "piece" },
      ],
    });
    expect(ops).toEqual([
      {
        op: "add",
        itemId: null,
        qty: 1,
        unit: null,
        heard: "one more Dettol at 99",
        confidence: 1,
        name: "Dettol 500 ml",
      },
      {
        op: "set_rate",
        itemId: null,
        lineName: "Dettol 500 ml",
        ratePaise: 9900,
        heard: "one more Dettol at 99",
      },
      { op: "remove", itemId: 3, heard: "rice vaddu" },
    ]);
  });

  it("interpretFix names a new item by its name alone and keeps the rate said with it", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        fixes: [
          fixOut({
            op: "add",
            name: "మ్యాగీ",
            qty: 2,
            unit: "packet",
            rate: 14,
            heard: "మ్యాగీ రెండు ప్యాకెట్లు యాడ్ చేయండి, ఒక్కొక్కటి ₹14",
            confidence: 0.8,
          }),
          fixOut({ op: "add", item_id: 7, qty: 1, unit: "l", rate: 140, heard: "oil 1 litre at 140" }),
          // Said without "add": an item on neither the draft nor the catalogue, given with its name.
          fixOut({ op: "set_qty", name: "Good Day", qty: 3, unit: "packet", heard: "Good Day 3 packets" }),
        ],
      },
    });
    const ops = await provider.interpretFix({ text: "...", lang: "te", catalogue: CATALOGUE, draft: [] });
    expect(ops).toEqual([
      {
        op: "add",
        itemId: null,
        qty: 2,
        unit: "packet",
        heard: "మ్యాగీ రెండు ప్యాకెట్లు యాడ్ చేయండి, ఒక్కొక్కటి ₹14",
        confidence: 0.8,
        name: "మ్యాగీ",
      },
      {
        op: "set_rate",
        itemId: null,
        lineName: "మ్యాగీ",
        ratePaise: 1400,
        heard: "మ్యాగీ రెండు ప్యాకెట్లు యాడ్ చేయండి, ఒక్కొక్కటి ₹14",
      },
      { op: "add", itemId: 7, qty: 1, unit: "l", heard: "oil 1 litre at 140", confidence: 0.9 },
      { op: "set_rate", itemId: 7, ratePaise: 14000, heard: "oil 1 litre at 140" },
      {
        op: "add",
        itemId: null,
        qty: 3,
        unit: "packet",
        heard: "Good Day 3 packets",
        confidence: 0.9,
        name: "Good Day",
      },
    ]);
  });

  it("extractRates returns paise and skips unknown items and missing rates", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        rates: [
          { item_id: 12, rate: 150, unit: "kg", heard: "pappu 150" },
          { item_id: 7, rate: 135, unit: null, heard: "oil 135" },
          { item_id: 55, rate: 90, unit: null, heard: "Palukul 90" },
          { item_id: 3, rate: null, unit: null, heard: "rice" },
        ],
      },
    });
    expect(
      await provider.extractRates({ text: "pappu 150, oil 135", lang: "te", catalogue: CATALOGUE }),
    ).toEqual([
      { itemId: 12, ratePaise: 15000, unit: "kg", heard: "pappu 150" },
      { itemId: 7, ratePaise: 13500, unit: null, heard: "oil 135" },
    ]);
  });

  it("extractCatalogueItems keeps new items with a null id", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: {
        items: [
          { item_id: 12, name: "kandi pappu", unit: "kg", rate: 140, confidence: 0.95 },
          { item_id: null, name: "ragi pindi", unit: "kg", rate: null, confidence: 0.9 },
          { item_id: 77, name: "Sealar", unit: null, rate: 20, confidence: 0.6 },
        ],
      },
    });
    expect(
      await provider.extractCatalogueItems({
        text: "kandi pappu kilo 140",
        lang: "te",
        catalogue: CATALOGUE,
      }),
    ).toEqual([
      { itemId: 12, name: "kandi pappu", unit: "kg", ratePaise: 14000, confidence: 0.95 },
      { itemId: null, name: "ragi pindi", unit: "kg", ratePaise: null, confidence: 0.9 },
      { itemId: null, name: "Sealar", unit: null, ratePaise: 2000, confidence: 0 },
    ]);
  });
});

describe("Claude provider: prices said in the order", () => {
  const orderLine = (price: unknown) => ({
    item_id: 12,
    heard: "pappu",
    qty: 3,
    unit: "packet",
    confidence: 0.9,
    action: "set",
    price,
  });
  const extractWith = async (...prices: unknown[]) => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: { relative_to_usual: false, lines: prices.map(orderLine), unmatched: [] },
    });
    return (await provider.extractOrder(ORDER_INPUT)).lines;
  };

  it("copies a said price into paise with its wording and unit", async () => {
    const [line] = await extractWith({ rupees: 1000, per: "unit", unit: "packet" });
    expect(line?.price).toEqual({ paise: 100000, basis: "unit", unit: "packet" });
    const [half] = await extractWith({ rupees: 80.5, per: "unsaid", unit: null });
    expect(half?.price).toEqual({ paise: 8050, basis: "unsaid", unit: null });
  });

  it("leaves no price key when none was said", async () => {
    const [line] = await extractWith(null);
    expect(line).not.toHaveProperty("price");
    expect(line).toEqual({
      itemId: 12,
      heard: "pappu",
      qty: 3,
      unit: "packet",
      confidence: 0.9,
      action: "set",
    });
  });

  it("drops a zero, negative or out-of-range price and keeps the line", async () => {
    const lines = await extractWith(
      { rupees: 0, per: "unit", unit: null },
      { rupees: -80, per: "line", unit: null },
      { rupees: 1e9, per: "line", unit: null },
    );
    expect(lines).toHaveLength(3);
    for (const line of lines) expect(line).not.toHaveProperty("price");
  });

  it("drops a price that is not a finite number", () => {
    const result = toExtractResult(
      {
        relative_to_usual: false,
        lines: [Number.NaN, Number.POSITIVE_INFINITY].map((rupees) => ({
          item_id: 12,
          heard: "pappu",
          qty: 1,
          unit: null,
          confidence: 1,
          action: "set" as const,
          price: { rupees, per: "unit" as const, unit: null },
        })),
        unmatched: [],
      },
      CATALOGUE,
    );
    for (const line of result.lines) expect(line).not.toHaveProperty("price");
  });

  it("tells the model to copy a said price and never divide or multiply it", () => {
    expect(INSTRUCTIONS).toContain("Never divide or multiply a number the speaker says");
    expect(INSTRUCTIONS).toContain("never invent one");
    for (const word of ["veyyi", "hazaar", "dedh sau", "Lalitha biyyam", "basta moodu packetlu"]) {
      expect(INSTRUCTIONS).toContain(word);
    }
  });
});

describe("Claude request", () => {
  it("uses the env model, effort low, a cached system block, no sampling params and no prefill", async () => {
    const { provider, parse } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: { relative_to_usual: false, lines: [], unmatched: [] },
    });
    await provider.extractOrder(ORDER_INPUT);
    const [params, options] = parse.mock.calls[0]!;

    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.max_tokens).toBe(8000);
    expect(params.output_config?.effort).toBe("low");
    expect(params.output_config?.format).toBe(OUTPUT_FORMATS.order);
    expect(params).not.toHaveProperty("temperature");
    expect(params).not.toHaveProperty("top_p");
    expect(params).not.toHaveProperty("top_k");
    expect(params).not.toHaveProperty("tool_choice");
    expect(params).not.toHaveProperty("tools");
    expect(options).toEqual({ timeout: 20_000, maxRetries: 1 });

    expect(params.system).toEqual([
      { type: "text", text: buildSystemText(CATALOGUE), cache_control: { type: "ephemeral" } },
    ]);
    expect(params.messages).toHaveLength(1);
    expect(params.messages[0]?.role).toBe("user");
    const user = params.messages[0]?.content as string;
    expect(user).toContain("Task: extract_order");
    expect(user).toContain("Palukul okati");
    expect(user).toContain("3 | Rice | usually 2 kg | ordered 6 times");
    // The per-request data stays out of the cached system block.
    expect(buildSystemText(CATALOGUE)).not.toContain("Lakshmi");
  });

  it("follows ANTHROPIC_MODEL when set", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: { rates: [] } });
    const custom = getEnv({ ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "claude-sonnet-5-5" });
    await createClaudeProvider({ apiKey: "k", model: custom.anthropicModel, client }).extractRates({
      text: "pappu 150",
      lang: "te",
      catalogue: CATALOGUE,
    });
    expect(parse.mock.calls[0]?.[0].model).toBe("claude-sonnet-5-5");
  });

  it("keeps prices out of the prompt and the catalogue rendering stable", () => {
    const rendered = renderCatalogue(CATALOGUE);
    expect(rendered).not.toMatch(/14000|5550|140\b|55\.5/);
    expect(rendered.split("\n")[1]).toBe("3 | Rice | బియ్యం | चावल | biyyam | kg");
    expect(rendered).toContain("7 | Sunflower oil | - | - | - | l");
    expect(renderCatalogue([...CATALOGUE].reverse())).toBe(rendered);
    for (const word of ["Palukul", "Sealar", "Mtr", "two speakers", "parts of about 25 seconds"]) {
      expect(INSTRUCTIONS).toContain(word);
    }
  });

  it("sends JSON schemas without keywords Structured Outputs rejects", () => {
    const wire = JSON.stringify(Object.values(OUTPUT_FORMATS).map((f) => f.schema));
    expect(wire).not.toMatch(
      /"(oneOf|not|minimum|maximum|exclusiveMinimum|exclusiveMaximum|minLength|maxLength|multipleOf|pattern)"/,
    );
    expect(wire).toContain('"additionalProperties":false');
  });
});

describe("Claude failures", () => {
  it.each([
    ["refusal", { stop_reason: "refusal", parsed_output: null }],
    [
      "max_tokens",
      { stop_reason: "max_tokens", parsed_output: { relative_to_usual: false, lines: [], unmatched: [] } },
    ],
    ["no_output", { stop_reason: "end_turn", parsed_output: null }],
  ] as const)("throws %s before reading parsed_output", async (reason, answer) => {
    const { provider } = claudeWith(answer);
    await expect(provider.extractOrder(ORDER_INPUT)).rejects.toMatchObject({ reason });
  });

  it.each([
    ["rate_limited", new RateLimitError(429, { type: "error" }, "rate limited", new Headers())],
    ["auth", new AuthenticationError(401, { type: "error" }, "bad key", new Headers())],
    ["server", new InternalServerError(529, { type: "error" }, "overloaded", new Headers())],
    ["timeout", new APIConnectionTimeoutError()],
  ] as const)("classifies a thrown SDK error as %s", async (reason, error) => {
    const { provider } = claudeWith(error);
    const thrown = await provider
      .extractRates({ text: "x", lang: "en", catalogue: CATALOGUE })
      .catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(ClaudeUnderstandingError);
    expect(thrown).toMatchObject({ reason });
  });
});

describe("createUnderstanding fallback to rules", () => {
  it.each([
    ["refusal", { stop_reason: "refusal", parsed_output: null }],
    ["max_tokens", { stop_reason: "max_tokens", parsed_output: null }],
    ["a thrown API error", new RateLimitError(429, { type: "error" }, "rate limited", new Headers())],
  ] as const)("falls back on %s with providerUsed rules", async (_label, answer) => {
    const { provider } = claudeWith(answer);
    const rules = fakeRules();
    const onFallback = vi.fn();
    const understanding = createUnderstanding({ primary: provider, fallback: rules, onFallback });
    const result = await understanding.extractOrder(ORDER_INPUT);
    expect(result).toEqual({
      value: { relativeToUsual: false, lines: [], unmatched: ["from rules"] },
      providerUsed: "rules",
    });
    expect(rules.extractOrder).toHaveBeenCalledWith(ORDER_INPUT);
    expect(onFallback).toHaveBeenCalledWith(
      expect.objectContaining({ task: "extractOrder", primary: "claude" }),
    );
  });

  it("falls back for every task", async () => {
    const { provider } = claudeWith(new Error("boom"));
    const u = createUnderstanding({ primary: provider, fallback: fakeRules() });
    const spoken = { text: "x", lang: "en" as const, catalogue: CATALOGUE };
    expect((await u.interpretFix({ ...spoken, draft: [] })).providerUsed).toBe("rules");
    expect((await u.extractRates(spoken)).providerUsed).toBe("rules");
    expect((await u.extractCatalogueItems(spoken)).providerUsed).toBe("rules");
  });

  it("falls back when the primary hangs past the deadline", async () => {
    const rules = fakeRules();
    const hanging = {
      ...fakeRules(),
      name: "claude" as const,
      extractOrder: () => new Promise<never>(() => {}),
    };
    const u = createUnderstanding({ primary: hanging, fallback: rules, deadlineMs: 10 });
    expect((await u.extractOrder(ORDER_INPUT)).providerUsed).toBe("rules");
  });

  it("uses Claude when it answers", async () => {
    const { provider } = claudeWith({
      stop_reason: "end_turn",
      parsed_output: { relative_to_usual: false, lines: [], unmatched: [] },
    });
    const rules = fakeRules();
    const result = await createUnderstanding({ primary: provider, fallback: rules }).extractOrder(
      ORDER_INPUT,
    );
    expect(result.providerUsed).toBe("claude");
    expect(rules.extractOrder).not.toHaveBeenCalled();
  });

  it("selectUnderstanding wires Claude only when ANTHROPIC_API_KEY is set", async () => {
    expect(selectUnderstanding(getEnv({}), fakeRules()).primaryName).toBe("rules");
    expect(selectUnderstanding(env, fakeRules()).primaryName).toBe("claude");
    const result = await selectUnderstanding(getEnv({}), fakeRules()).extractOrder(ORDER_INPUT);
    expect(result.providerUsed).toBe("rules");
  });
});

describe("Deadline aborts the Claude request", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A client that hangs like a slow API call and rejects the way the SDK does once its signal aborts. */
  function hangingClient() {
    const parse = vi.fn<StructuredClient["messages"]["parse"]>(
      (_params, options) =>
        new Promise((_, reject) => {
          options?.signal?.addEventListener("abort", () => reject(new APIUserAbortError()), { once: true });
        }),
    );
    return { client: { messages: { parse } } satisfies StructuredClient, parse };
  }

  it("aborts the signal passed to the Claude client and returns the rules result", async () => {
    const { client, parse } = hangingClient();
    const provider = createClaudeProvider({ apiKey: "sk-ant-test", model: env.anthropicModel, client });
    const rules = fakeRules();
    const onFallback = vi.fn();
    const understanding = createUnderstanding({
      primary: provider,
      fallback: rules,
      onFallback,
      deadlineMs: 10,
    });

    const result = await understanding.extractOrder(ORDER_INPUT);

    expect(result).toEqual({
      value: { relativeToUsual: false, lines: [], unmatched: ["from rules"] },
      providerUsed: "rules",
    });
    const signal = parse.mock.calls[0]?.[1]?.signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toBeInstanceOf(UnderstandingTimeoutError);
    expect(onFallback).toHaveBeenCalledWith(
      expect.objectContaining({ task: "extractOrder", error: expect.any(UnderstandingTimeoutError) }),
    );
  });

  it("clears the deadline timer and leaves the signal alone when Claude answers in time", async () => {
    vi.useFakeTimers();
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: { rates: [] } });
    const provider = createClaudeProvider({ apiKey: "sk-ant-test", model: env.anthropicModel, client });
    const understanding = createUnderstanding({ primary: provider, fallback: fakeRules() });

    const result = await understanding.extractRates({ text: "pappu 150", lang: "te", catalogue: CATALOGUE });

    expect(result.providerUsed).toBe("claude");
    expect(vi.getTimerCount()).toBe(0);
    expect(parse.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
  });

  it("classifies a cancelled request as aborted", async () => {
    const { provider } = claudeWith(new APIUserAbortError());
    await expect(
      provider.extractRates({ text: "x", lang: "en", catalogue: CATALOGUE }),
    ).rejects.toMatchObject({
      reason: "aborted",
    });
  });
});

describe("Task definitions: one schema per task", () => {
  const VALID_OUTPUT = {
    extractOrder: { relative_to_usual: false, lines: [], unmatched: ["x"] },
    interpretFix: { fixes: [] },
    extractRates: { rates: [{ item_id: 12, rate: 150, unit: "kg", heard: "pappu 150" }] },
    extractCatalogueItems: { items: [] },
  } satisfies Record<keyof typeof TASKS, unknown>;

  it.each(Object.keys(TASKS) as (keyof typeof TASKS)[])(
    "%s sends an output format built from the schema it validates with",
    async (name) => {
      const task = TASKS[name];
      // Same JSON schema as a format freshly derived from the task's schema.
      const derived = zodOutputFormat(task.schema);
      expect(task.format.type).toBe(derived.type);
      expect(task.format.schema).toEqual(derived.schema);
      // The format's own parser is the task schema: a valid answer round-trips, an invalid one throws.
      const valid = VALID_OUTPUT[name];
      expect(task.format.parse(JSON.stringify(valid))).toEqual(task.schema.parse(valid));
      expect(() => task.format.parse(JSON.stringify({ wrong: true }))).toThrow();

      // The provider method sends exactly this task's format.
      const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: valid });
      const provider = createClaudeProvider({ apiKey: "k", model: env.anthropicModel, client });
      const spoken = { text: "x", lang: "te" as const, catalogue: CATALOGUE };
      const input =
        name === "extractOrder" ? ORDER_INPUT : name === "interpretFix" ? { ...spoken, draft: [] } : spoken;
      await (provider[name] as (i: typeof input) => Promise<unknown>)(input);
      expect(parse.mock.calls[0]?.[0].output_config?.format).toBe(task.format);
    },
  );

  it("keeps OUTPUT_FORMATS as views of the task formats", () => {
    expect(OUTPUT_FORMATS).toEqual({
      order: TASKS.extractOrder.format,
      fix: TASKS.interpretFix.format,
      rates: TASKS.extractRates.format,
      catalogueItems: TASKS.extractCatalogueItems.format,
    });
    expect(OUTPUT_FORMATS.order).toBe(TASKS.extractOrder.format);
  });

  it("defineTask derives the format from the schema it is given", () => {
    const schema = z.object({ answer: z.string() });
    const task = defineTask({ schema, buildMessage: () => "m", toResult: (output) => output.answer });
    expect(task.schema).toBe(schema);
    expect(task.format.schema).toEqual(zodOutputFormat(schema).schema);
    expect(task.format.parse('{"answer":"yes"}')).toEqual({ answer: "yes" });
  });
});
