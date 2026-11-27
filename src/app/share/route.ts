import path from "node:path";
import { AppError, isAppError, type ErrorCode } from "@/lib/errors";
import { createOrder, type CreateOrderInput } from "@/server/orders";
import { getProviders } from "@/server/providers";
import { saveUpload } from "@/server/uploads";
import { ALLOWED_AUDIO_EXTENSIONS, SPEECH_KEY_NOT_SET_MESSAGE } from "@/speech";

export const dynamic = "force-dynamic";

/**
 * The installed app's share target (spec 8, "Sharing in"). A shared voice note or call recording,
 * or a shared typed list, becomes a draft and the phone lands on "Whose order?". Every failure
 * lands on Home with the error code instead, so sharing never ends on an error page.
 */

/** Extensions for shared files that arrive without one (some recorders name files "audio"). */
const EXTENSION_BY_MIME: Record<string, string> = {
  "audio/ogg": ".ogg",
  "audio/opus": ".opus",
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/aac": ".aac",
  "audio/amr": ".amr",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/3gpp": ".3gp",
  "audio/webm": ".webm",
};

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location } });
}

/** The file as shared, renamed with an extension from its type when its name has none we accept. */
function withExtension(file: File): File {
  const ext = path.extname(file.name).toLowerCase();
  if ((ALLOWED_AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return file;
  const mime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const guessed = EXTENSION_BY_MIME[mime];
  if (!guessed) return file;
  return new File([file], `${path.basename(file.name, ext) || "shared"}${guessed}`, { type: file.type });
}

function sharedText(form: FormData): string {
  for (const field of ["text", "title", "url"]) {
    const value = form.get(field);
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return "";
}

async function orderFromShare(form: FormData): Promise<number> {
  const audio = form.get("audio");
  let input: CreateOrderInput;
  if (audio instanceof File && audio.size > 0) {
    if (getProviders().speech.name === "none") throw new AppError("KEY_NOT_SET", SPEECH_KEY_NOT_SET_MESSAGE);
    const filePath = await saveUpload(withExtension(audio), "order");
    input = { kind: "audio", filePath, source: "voice_note" };
  } else {
    const text = sharedText(form);
    if (text === "") throw new AppError("INVALID_INPUT", "Nothing was shared.");
    input = { kind: "text", text };
  }
  const { order } = await createOrder(input);
  return order.id;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const form = await request.formData();
    const orderId = await orderFromShare(form);
    return redirect(`/orders/${orderId}/buyer?new=1`);
  } catch (error) {
    const code: ErrorCode = isAppError(error) ? error.code : "INTERNAL";
    if (!isAppError(error)) console.error("[share] could not make an order from a share", error);
    return redirect(`/?shared=${code}`);
  }
}

export function GET(): Response {
  return redirect("/");
}
