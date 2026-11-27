/** Typed errors shared by the server and the client. A missing key is a normal answer, never a 500. */
export const ERROR_CODES = [
  "KEY_NOT_SET",
  "NOTHING_HEARD",
  "AUDIO_TOO_LARGE",
  "AUDIO_UNSUPPORTED",
  "AUDIO_FAILED",
  "SPEECH_FAILED",
  "NOT_FOUND",
  "INVALID_INPUT",
  "RATE_MISSING",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const STATUS: Record<ErrorCode, number> = {
  KEY_NOT_SET: 200,
  NOTHING_HEARD: 200,
  AUDIO_TOO_LARGE: 413,
  AUDIO_UNSUPPORTED: 415,
  AUDIO_FAILED: 200,
  SPEECH_FAILED: 200,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  RATE_MISSING: 409,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AppError";
    this.code = code;
  }

  get status(): number {
    return STATUS[this.code];
  }
}

export interface ApiFailure {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

/** Every API route answers with this envelope. */
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}
