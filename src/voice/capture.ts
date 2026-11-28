/**
 * The two capture paths behind `useVoiceInput`, written as plain functions so React only sees
 * state updates. Each session reports through `CaptureEvents` and always ends with `onEnd`, after
 * exactly one of `onDone` or `onFail` (or neither, when cancelled). Browser-only: call these from
 * event handlers, never during server rendering.
 */
import {
  MAX_CAPTURE_MS,
  MIN_RECORDING_MS,
  assembleTranscript,
  fakeLevel,
  joinSegments,
  levelFromTimeDomain,
  pickRecorderMimeType,
  smoothLevel,
} from "./helpers";

export type VoiceMode = "browser" | "record";
export type VoiceState = "idle" | "listening" | "working" | "error";
/**
 * `mic_blocked`: the site may not use the microphone. `speech_off`: the microphone is allowed but
 * the browser's own voice typing refuses to run (Android without Google voice typing, Brave, some
 * Edge setups); recording for the speech provider still works there.
 */
export type VoiceError = "not_supported" | "mic_blocked" | "speech_off" | "nothing_heard" | "failed";
export type VoiceResult =
  { kind: "transcript"; text: string } | { kind: "audio"; blob: Blob; mimeType: string; durationMs: number };

export interface CaptureEvents {
  /** "working" after stop, while the last words or bytes arrive. */
  onWorking(): void;
  onLevel(level: number): void;
  onSeconds(seconds: number): void;
  /** Everything heard so far, committed and in progress (browser mode only). */
  onInterim(text: string): void;
  onDone(result: VoiceResult): void;
  onFail(error: VoiceError): void;
  /** Always called last, also after `cancel()`. */
  onEnd(): void;
}

export interface CaptureSession {
  /** Finish and deliver what was captured. */
  stop(): void;
  /** Finish and throw everything away. No `onDone` or `onFail` follows. */
  cancel(): void;
}

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

function recognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

/** False on the server, in insecure contexts (plain-http LAN IPs) and in browsers without the API. */
export function isCaptureSupported(mode: VoiceMode): boolean {
  if (typeof window === "undefined" || !window.isSecureContext) return false;
  if (mode === "browser") return recognitionConstructor() !== undefined;
  return typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined";
}

/**
 * True in a browser page served over plain http from a non-local host (a LAN IP): the microphone
 * and speech recognition are switched off there, so the UI can say "open the https link".
 */
export function isInsecureContext(): boolean {
  return typeof window !== "undefined" && !window.isSecureContext;
}

/**
 * The site's microphone permission ("granted", "denied", "prompt"), or null where the browser
 * cannot say. Speech recognition reports "not-allowed" for its own reasons too, so this tells a
 * blocked microphone apart from voice typing that is switched off.
 */
export async function micPermission(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    return status.state;
  } catch {
    return null;
  }
}

function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

function errorFromMedia(error: unknown): VoiceError {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return "mic_blocked";
  }
  return "failed";
}

interface Meter {
  close(): void;
}

/**
 * Drives `onLevel` from an AnalyserNode on `stream`, or with a gentle fake pulse when there is no
 * stream or the audio graph cannot be built. Sends a value only when it changes by 0.02 or more.
 */
function startMeter(stream: MediaStream | null, onLevel: (level: number) => void): Meter {
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;

  if (stream) {
    try {
      const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
      if (AudioContextCtor) {
        context = new AudioContextCtor();
        source = context.createMediaStreamSource(stream);
        analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.4;
        source.connect(analyser);
        void context.resume().catch(() => undefined);
      }
    } catch {
      source?.disconnect();
      void context?.close().catch(() => undefined);
      context = null;
      source = null;
      analyser = null;
    }
  }

  const buffer = analyser ? new Uint8Array(analyser.fftSize) : null;
  const startedAt = performance.now();
  let level = 0;
  let lastSent = -1;
  let frame = 0;
  let closed = false;

  const tick = () => {
    if (closed) return;
    if (analyser && buffer) {
      analyser.getByteTimeDomainData(buffer);
      level = smoothLevel(level, levelFromTimeDomain(buffer));
    } else {
      level = fakeLevel(performance.now() - startedAt);
    }
    const rounded = Math.round(level * 50) / 50;
    if (rounded !== lastSent) {
      lastSent = rounded;
      onLevel(rounded);
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    close() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      source?.disconnect();
      void context?.close().catch(() => undefined);
      onLevel(0);
    },
  };
}

interface Clock {
  stop(): void;
}

function startClock(onSeconds: (seconds: number) => void): Clock {
  const startedAt = Date.now();
  let last = 0;
  onSeconds(0);
  const id = window.setInterval(() => {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    if (seconds !== last) {
      last = seconds;
      onSeconds(seconds);
    }
  }, 250);
  return { stop: () => window.clearInterval(id) };
}

const ENDED: CaptureSession = { stop: () => undefined, cancel: () => undefined };

/**
 * Browser speech recognition. Android ends a session on every pause, so while the user has not
 * tapped stop a fresh recogniser is started and its final text appended. A separate microphone
 * stream feeds the level meter only; if it cannot open, or the recogniser complains that the
 * microphone is busy, the meter falls back to a fake pulse.
 */
export function startBrowserSession(langTag: string, events: CaptureEvents): CaptureSession {
  const MaybeRecognition = recognitionConstructor();
  if (!MaybeRecognition) {
    events.onFail("not_supported");
    events.onEnd();
    return ENDED;
  }
  const Recognition: SpeechRecognitionConstructor = MaybeRecognition;

  let committed = "";
  let sessionFinal = "";
  let sessionInterim = "";
  let heardInSession = false;
  let wanted = true;
  let finished = false;
  let fatal: VoiceError | null = null;
  let recognition: SpeechRecognition | null = null;
  let sessionStartedAt = 0;
  let quickEnds = 0;
  let silentSessions = 0;

  let meter = startMeter(null, events.onLevel);
  let meterStream: MediaStream | null = null;
  let meterActive = false;
  let meterDropped = false;

  let restartTimer: number | undefined;
  let stopTimer: number | undefined;
  const capTimer = window.setTimeout(() => session.stop(), MAX_CAPTURE_MS);
  const clock = startClock(events.onSeconds);

  const liveText = () => joinSegments(committed, joinSegments(sessionFinal, sessionInterim));

  /** Swap the real meter for the fake pulse and release the microphone stream. */
  function dropMeterStream() {
    meterActive = false;
    meterDropped = true;
    stopTracks(meterStream);
    meterStream = null;
    if (!finished) {
      meter.close();
      meter = startMeter(null, events.onLevel);
    }
  }

  function openMeterStream() {
    if (typeof navigator.mediaDevices?.getUserMedia !== "function") return;
    meterActive = true;
    navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS }).then(
      (stream) => {
        if (!meterActive || finished || !wanted) {
          stopTracks(stream);
          return;
        }
        meterStream = stream;
        meter.close();
        meter = startMeter(stream, events.onLevel);
      },
      () => {
        meterActive = false;
      },
    );
  }

  function teardown() {
    finished = true;
    wanted = false;
    window.clearTimeout(capTimer);
    window.clearTimeout(restartTimer);
    window.clearTimeout(stopTimer);
    clock.stop();
    meterActive = false;
    meter.close();
    stopTracks(meterStream);
    meterStream = null;
    const current = recognition;
    recognition = null;
    if (current) {
      current.onresult = null;
      current.onerror = null;
      current.onend = null;
      try {
        current.abort();
      } catch {
        // Already stopped.
      }
    }
  }

  function finish() {
    if (finished) return;
    const text = joinSegments(committed, sessionFinal || sessionInterim);
    teardown();
    if (text && fatal !== "mic_blocked" && fatal !== "speech_off" && fatal !== "not_supported") {
      events.onDone({ kind: "transcript", text });
    } else {
      events.onFail(fatal ?? "nothing_heard");
    }
    events.onEnd();
  }

  function listen() {
    if (finished) return;
    const rec = new Recognition();
    rec.lang = langTag;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    heardInSession = false;

    rec.onresult = (event) => {
      if (recognition !== rec) return;
      const { final, interim } = assembleTranscript(event.results);
      sessionFinal = final;
      sessionInterim = interim;
      if (final || interim) heardInSession = true;
      events.onInterim(liveText());
    };

    rec.onerror = (event) => {
      if (recognition !== rec) return;
      switch (event.error) {
        case "no-speech":
        case "aborted":
          return;
        case "not-allowed":
          // Also sent when the mic is allowed but the speech service is not; the hook checks.
          fatal = "mic_blocked";
          return;
        case "service-not-allowed":
          fatal = "speech_off";
          return;
        case "audio-capture":
          // The meter's stream may be holding the microphone on some phones: give it up and retry.
          if (!meterDropped && (meterActive || meterStream)) {
            dropMeterStream();
            return;
          }
          fatal = "failed";
          return;
        case "language-not-supported":
          fatal = "not_supported";
          return;
        default:
          fatal = "failed";
      }
    };

    rec.onend = () => {
      if (recognition !== rec) return;
      recognition = null;
      committed = joinSegments(committed, sessionFinal || sessionInterim);
      sessionFinal = "";
      sessionInterim = "";

      if (!wanted || fatal) {
        finish();
        return;
      }

      const lasted = Date.now() - sessionStartedAt;
      quickEnds = lasted < 700 && !heardInSession ? quickEnds + 1 : 0;
      silentSessions = heardInSession ? 0 : silentSessions + 1;
      if (quickEnds >= 6) {
        fatal = "failed";
        finish();
        return;
      }
      // Nothing heard twice in a row while the meter holds a stream: the stream may be starving the
      // recogniser, so trade the real meter for the fake pulse.
      if (silentSessions >= 2 && !committed && meterStream && !meterDropped) dropMeterStream();

      restartTimer = window.setTimeout(
        () => {
          if (wanted && !finished) listen();
          else finish();
        },
        lasted < 700 ? 300 : 0,
      );
    };

    recognition = rec;
    sessionStartedAt = Date.now();
    try {
      rec.start();
    } catch {
      recognition = null;
      fatal = "failed";
      finish();
    }
  }

  const session: CaptureSession = {
    stop() {
      if (finished || !wanted) return;
      wanted = false;
      events.onWorking();
      clock.stop();
      window.clearTimeout(restartTimer);
      meterActive = false;
      meter.close();
      stopTracks(meterStream);
      meterStream = null;
      if (!recognition) {
        finish();
        return;
      }
      try {
        recognition.stop();
      } catch {
        finish();
        return;
      }
      // If the recogniser never reports its end, deliver what we have.
      stopTimer = window.setTimeout(finish, 3000);
    },
    cancel() {
      if (finished) return;
      teardown();
      events.onEnd();
    },
  };

  listen();
  if (!finished) openMeterStream();
  return session;
}

/** MediaRecorder capture for the speech-to-text provider. Stops by itself after 5 minutes. */
export function startRecordSession(events: CaptureEvents): CaptureSession {
  let finished = false;
  let wanted = true;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let meter: Meter | null = null;
  let clock: Clock | null = null;
  let capTimer: number | undefined;
  let startedAt = 0;
  let stoppedAt = 0;
  const chunks: Blob[] = [];

  function teardown() {
    finished = true;
    wanted = false;
    window.clearTimeout(capTimer);
    clock?.stop();
    meter?.close();
    const current = recorder;
    recorder = null;
    if (current) {
      current.ondataavailable = null;
      current.onstop = null;
      current.onerror = null;
      if (current.state !== "inactive") {
        try {
          current.stop();
        } catch {
          // Already stopped.
        }
      }
    }
    stopTracks(stream);
    stream = null;
  }

  function fail(error: VoiceError) {
    if (finished) return;
    teardown();
    events.onFail(error);
    events.onEnd();
  }

  const session: CaptureSession = {
    stop() {
      if (finished || !wanted) return;
      wanted = false;
      stoppedAt = Date.now();
      events.onWorking();
      clock?.stop();
      meter?.close();
      window.clearTimeout(capTimer);
      // Before the stream exists (permission prompt still open) the resolve handler finishes up.
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          fail("failed");
        }
      }
    },
    cancel() {
      if (finished) return;
      teardown();
      events.onEnd();
    },
  };

  if (typeof navigator.mediaDevices?.getUserMedia !== "function" || typeof MediaRecorder === "undefined") {
    fail("not_supported");
    return ENDED;
  }

  navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS }).then(
    (acquired) => {
      if (finished) {
        stopTracks(acquired);
        return;
      }
      stream = acquired;
      if (!wanted) {
        fail("nothing_heard");
        return;
      }

      const preferred = pickRecorderMimeType((type) => MediaRecorder.isTypeSupported(type));
      let created: MediaRecorder;
      try {
        created = preferred
          ? new MediaRecorder(acquired, { mimeType: preferred })
          : new MediaRecorder(acquired);
      } catch {
        try {
          created = new MediaRecorder(acquired);
        } catch {
          fail("failed");
          return;
        }
      }
      recorder = created;

      created.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      created.onerror = () => fail("failed");
      created.onstop = () => {
        if (finished) return;
        // Read the real type at runtime: Safari records audio/mp4 whatever was asked for.
        const mimeType = created.mimeType || preferred || "audio/webm";
        const durationMs = (stoppedAt || Date.now()) - startedAt;
        teardown();
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size === 0 || durationMs < MIN_RECORDING_MS) events.onFail("nothing_heard");
        else events.onDone({ kind: "audio", blob, mimeType, durationMs });
        events.onEnd();
      };

      try {
        created.start(1000);
      } catch {
        fail("failed");
        return;
      }
      startedAt = Date.now();
      clock = startClock(events.onSeconds);
      meter = startMeter(acquired, events.onLevel);
      capTimer = window.setTimeout(() => session.stop(), MAX_CAPTURE_MS);
    },
    (error: unknown) => fail(errorFromMedia(error)),
  );

  return session;
}
