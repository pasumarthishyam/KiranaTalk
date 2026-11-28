import { z } from "zod";
import { ORDER_STATUSES } from "@/db/schema";
import { MAX_LINE_NAME } from "@/engine/line";
import { LANGS, RATE_TYPES, SAID_READS, UNITS, type Lang } from "@/engine/types";
import { AppError } from "@/lib/errors";
import { MAX_UPLOAD_BYTES, SPEECH_KEY_NOT_SET_MESSAGE } from "@/speech";
import { readJson } from "./http";
import type { VoiceInput } from "./orders";
import { getProviders } from "./providers";
import { saveUpload, type UploadKind } from "./uploads";

/** Request parsing shared by the route handlers: zod schemas, multipart audio, route params. */

export interface IdContext {
  params: Promise<{ id: string }>;
}

export const unitSchema = z.enum(UNITS);
export const langSchema = z.enum(LANGS);
const id = z.number().int().positive();
const paise = z.number().int().nonnegative();
const qtyMilli = z.number().int().positive();
/** An item kept as said, not in the shop's list ("oil box", "polukulu"). */
const lineName = z.string().trim().min(1).max(MAX_LINE_NAME);

export const lineEditSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("update"),
    lineId: id,
    itemId: id.optional(),
    name: lineName.optional(),
    qtyMilli: qtyMilli.optional(),
    unit: unitSchema.optional(),
    ratePaise: paise.nullable().optional(),
    rateScope: z.enum(["buyer", "shop"]).optional(),
    saidRead: z.enum(SAID_READS).optional(),
  }),
  z.object({ op: z.literal("add"), itemId: id, qtyMilli, unit: unitSchema.optional() }),
  z.object({
    op: z.literal("addUnlisted"),
    name: lineName,
    qtyMilli,
    unit: unitSchema,
    ratePaise: paise.nullable().optional(),
  }),
  z.object({ op: z.literal("remove"), lineId: id, notAvailable: z.boolean().optional() }),
]);

export const editLinesSchema = z.object({ edits: z.array(lineEditSchema).min(1).max(100) });

/** A typed list or a transcript; a 2-minute call is about 2,000 characters. */
const spokenText = z.string().max(20_000);

export const createOrderJsonSchema = z.union([
  z.object({ sampleId: z.string().min(1).max(64) }),
  z.object({ transcript: spokenText, buyerId: id.nullable().optional() }),
  z.object({ text: spokenText, buyerId: id.nullable().optional() }),
]);

export const patchOrderSchema = z.union([
  z.strictObject({ buyerId: id.nullable() }),
  z.strictObject({ newBuyerName: z.string().trim().min(1).max(80) }),
  z.strictObject({ status: z.enum(ORDER_STATUSES) }),
]);

export const transcriptSchema = z.object({ transcript: spokenText });

export const newItemSchema = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameTe: z.string().max(80).nullable().optional(),
  nameHi: z.string().max(80).nullable().optional(),
  aliases: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
  defaultUnit: unitSchema,
  ratePaise: paise.nullable().optional(),
  rateType: z.enum(RATE_TYPES).optional(),
});

/** "New item" on the Rates tab: one name as typed or said; the server works out its three names. */
export const namedItemSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  defaultUnit: unitSchema,
  ratePaise: paise.nullable().optional(),
  rateType: z.enum(RATE_TYPES).optional(),
});

export const createItemSchema = z.union([namedItemSchema, newItemSchema]);

export const itemPatchSchema = newItemSchema.partial();

export const newBuyerSchema = z.object({ name: z.string().trim().min(1).max(80) });

export const completeOnboardingSchema = z.object({
  shopName: z.string().trim().min(1).max(80),
  language: langSchema,
  phone: z.string().trim().max(20).optional(),
  items: z
    .array(
      z.object({
        itemId: id.nullable(),
        name: z.string().trim().max(80),
        unit: unitSchema,
        ratePaise: paise.nullable(),
      }),
    )
    .max(500),
});

export const shopPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  language: langSchema.optional(),
});

export function isMultipart(request: Request): boolean {
  return (request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
}

/** A form field as an optional positive integer id ("" and absent mean none). */
export function formId(form: FormData, name: string): number | null {
  const value = form.get(name);
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new AppError("INVALID_INPUT", `"${name}" must be a number.`);
  return id.parse(Number(value));
}

/** With no speech key an upload could never be transcribed: answer KEY_NOT_SET (HTTP 200, spec 5). */
export function assertSpeechKey(): void {
  if (getProviders().speech.name === "none") throw new AppError("KEY_NOT_SET", SPEECH_KEY_NOT_SET_MESSAGE);
}

/**
 * Saves the `audio` file of a multipart request. With no speech key, answers KEY_NOT_SET before
 * writing anything: the file could never be transcribed (spec 5).
 */
export async function readAudioField(form: FormData, kind: UploadKind): Promise<string> {
  const file = form.get("audio");
  if (!(file instanceof File)) throw new AppError("INVALID_INPUT", 'Send the recording in an "audio" field.');
  assertSpeechKey();
  return saveUpload(file, kind);
}

/** `{ transcript }` as JSON, or an `audio` file as multipart. */
export async function readVoiceRequest(request: Request, kind: UploadKind): Promise<VoiceInput> {
  if (isMultipart(request)) {
    assertSpeechKey();
    const form = await readForm(request);
    return { filePath: await readAudioField(form, kind) };
  }
  const body = await readJson(request, transcriptSchema);
  return { transcript: body.transcript };
}

const transcriptWithLanguageSchema = transcriptSchema.extend({ language: langSchema.optional() });

/**
 * `{ transcript, language? }` as JSON, or an `audio` file plus an optional `language` field as
 * multipart. `language` is null when not sent ("" counts as not sent).
 */
export async function readVoiceRequestWithLanguage(
  request: Request,
  kind: UploadKind,
): Promise<{ input: VoiceInput; language: Lang | null }> {
  if (isMultipart(request)) {
    assertSpeechKey();
    const form = await readForm(request);
    const raw = form.get("language");
    const language = raw === null || raw === "" ? null : langSchema.safeParse(raw);
    if (language !== null && !language.success)
      throw new AppError("INVALID_INPUT", '"language" must be te, hi or en.');
    return { input: { filePath: await readAudioField(form, kind) }, language: language?.data ?? null };
  }
  const body = await readJson(request, transcriptWithLanguageSchema);
  return { input: { transcript: body.transcript }, language: body.language ?? null };
}

/** Room for the multipart boundaries and the small text fields sent beside the recording. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/**
 * Reads a multipart body. A declared length over the upload limit is refused before a byte of
 * the body is read; without one, `saveUpload` still checks the file's size.
 */
export async function readForm(request: Request): Promise<FormData> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES) {
    throw new AppError("AUDIO_TOO_LARGE", "The audio file is larger than 25 MB.");
  }
  try {
    return await request.formData();
  } catch {
    throw new AppError("INVALID_INPUT", "The upload could not be read.");
  }
}
