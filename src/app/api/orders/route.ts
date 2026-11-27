import { z } from "zod";
import { ok, readJson, route } from "@/server/http";
import { createOrder, listOrders, type CreateOrderInput } from "@/server/orders";
import {
  assertSpeechKey,
  createOrderJsonSchema,
  formId,
  isMultipart,
  readAudioField,
  readForm,
} from "@/server/requests";

export const dynamic = "force-dynamic";

const audioSource = z.enum(["voice_note", "call", "mic"]);

/** New draft from a recording (multipart `audio`), a browser-mic transcript, a typed list or a sample. */
export const POST = route(async (request: Request) => {
  let input: CreateOrderInput;
  if (isMultipart(request)) {
    // A multipart body is always a recording: answer KEY_NOT_SET before reading it.
    assertSpeechKey();
    const form = await readForm(request);
    const sourceField = form.get("source");
    const source = audioSource.parse(
      typeof sourceField === "string" && sourceField !== "" ? sourceField : "voice_note",
    );
    const buyerId = formId(form, "buyerId");
    const filePath = await readAudioField(form, "order");
    input = { kind: "audio", filePath, source, buyerId };
  } else {
    const body = await readJson(request, createOrderJsonSchema);
    if ("sampleId" in body) input = { kind: "sample", sampleId: body.sampleId };
    else if ("transcript" in body)
      input = {
        kind: "transcript",
        transcript: body.transcript,
        source: "mic",
        buyerId: body.buyerId ?? null,
      };
    else input = { kind: "text", text: body.text, buyerId: body.buyerId ?? null };
  }
  return ok(await createOrder(input));
});

const listQuery = z.object({
  scope: z.enum(["today", "all"]).default("today"),
  buyerId: z.coerce.number().int().positive().optional(),
});

export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const query = listQuery.parse({
    scope: params.get("scope") ?? undefined,
    buyerId: params.get("buyerId") || undefined,
  });
  return ok(listOrders({ scope: query.scope, buyerId: query.buyerId ?? null }));
});
