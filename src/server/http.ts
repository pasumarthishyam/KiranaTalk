import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, isAppError, type ApiFailure, type ApiSuccess } from "@/lib/errors";

/** Helpers that keep every route handler thin: validate, call a service, answer in one envelope. */

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(error: unknown): NextResponse<ApiFailure> {
  if (isAppError(error)) {
    return NextResponse.json(
      { ok: false, error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: z.prettifyError(error) } },
      { status: 400 },
    );
  }
  // Never leak a stack trace to the screen (spec 5); the detail goes to the server log.
  console.error("[api] unexpected error", error);
  return NextResponse.json(
    { ok: false, error: { code: "INTERNAL", message: "Something went wrong." } },
    { status: 500 },
  );
}

/** Wraps a handler so every thrown error becomes a typed JSON answer. */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<NextResponse> | NextResponse,
): (...args: Args) => Promise<NextResponse> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      return fail(error);
    }
  };
}

/** Reads and validates a JSON body. */
export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("INVALID_INPUT", "The request body is not valid JSON.");
  }
  return schema.parse(body);
}

/** Parses a numeric route parameter such as `/api/orders/12`. */
export function idParam(value: string): number {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || id <= 0 || String(id) !== value) {
    throw new AppError("NOT_FOUND", "No such record.");
  }
  return id;
}
