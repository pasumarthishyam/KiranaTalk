"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Lang } from "@/engine/types";
import { LANG_TAGS } from "@/i18n";
import {
  isCaptureSupported,
  isInsecureContext,
  micPermission,
  startBrowserSession,
  startRecordSession,
  type CaptureSession,
  type VoiceError,
  type VoiceMode,
  type VoiceResult,
  type VoiceState,
} from "./capture";

export type { VoiceError, VoiceMode, VoiceResult, VoiceState } from "./capture";

export interface UseVoiceInputOptions {
  lang: Lang;
  /** "browser": the browser's own speech recognition, gives text. "record": MediaRecorder, gives audio. */
  mode: VoiceMode;
  /** Called once per successful capture, after the user taps stop (or the 5 minute cap). */
  onResult?: (result: VoiceResult) => void;
}

export interface VoiceInput {
  /** False on the server and in browsers that cannot capture in this mode. */
  supported: boolean;
  /**
   * True when capture is off only because the page is not a secure context (plain-http LAN IP).
   * `error` is still "not_supported" then; use this to show "open the https link" instead.
   */
  insecureContext: boolean;
  state: VoiceState;
  /** Microphone loudness 0..1, smoothed, for the mic ring. */
  level: number;
  /** Whole seconds since listening began. */
  seconds: number;
  /** Browser mode: everything heard so far, for live display. Empty in record mode. */
  interimText: string;
  error: VoiceError | null;
  start: () => void;
  stop: () => void;
  /** Stop and discard; no result and no error. */
  cancel: () => void;
  /** Back to idle with no error, cancelling any capture in progress. */
  reset: () => void;
}

const noopSubscribe = () => () => undefined;

/**
 * One hook for both voice capture paths. Tap to start, tap to stop; the result arrives through
 * `onResult`. Everything (tracks, audio contexts, timers, recognisers) is released on stop,
 * cancel and unmount. Safe to render on the server: `supported` is false there and nothing runs.
 */
export function useVoiceInput({ lang, mode, onResult }: UseVoiceInputOptions): VoiceInput {
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => isCaptureSupported(mode),
    () => false,
  );
  const insecureContext = useSyncExternalStore(noopSubscribe, isInsecureContext, () => false);

  const [state, setState] = useState<VoiceState>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState<VoiceError | null>(null);

  const sessionRef = useRef<CaptureSession | null>(null);
  /** Identifies the live session so late events from a cancelled one are ignored. */
  const tokenRef = useRef<object | null>(null);
  /** The session whose "not-allowed" is being checked against the mic permission, if any. */
  const checkingRef = useRef<object | null>(null);
  const onResultRef = useRef(onResult);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const start = useCallback(() => {
    if (sessionRef.current) return;
    checkingRef.current = null;
    setError(null);
    setInterimText("");
    setSeconds(0);
    setLevel(0);

    if (!isCaptureSupported(mode)) {
      setError("not_supported");
      setState("error");
      return;
    }

    const token = {};
    tokenRef.current = token;
    const live = () => tokenRef.current === token;
    setState("listening");

    const events = {
      onWorking: () => {
        if (live()) setState("working");
      },
      onLevel: (value: number) => {
        if (live()) setLevel(value);
      },
      onSeconds: (value: number) => {
        if (live()) setSeconds(value);
      },
      onInterim: (text: string) => {
        if (live()) setInterimText(text);
      },
      onDone: (result: VoiceResult) => {
        if (!live()) return;
        setState("idle");
        if (result.kind === "transcript") setInterimText(result.text);
        onResultRef.current?.(result);
      },
      onFail: (failure: VoiceError) => {
        if (!live()) return;
        if (failure === "mic_blocked" && mode === "browser") {
          // Voice typing says "not-allowed" also when the site has the microphone but the
          // browser's speech service is off: only a refused permission is a blocked mic.
          checkingRef.current = token;
          setState("working");
          void micPermission().then((permission) => {
            if (checkingRef.current !== token) return;
            checkingRef.current = null;
            setError(permission === "granted" ? "speech_off" : "mic_blocked");
            setState("error");
          });
          return;
        }
        setError(failure);
        setState("error");
      },
      onEnd: () => {
        if (!live()) return;
        tokenRef.current = null;
        sessionRef.current = null;
        setLevel(0);
      },
    };

    const session =
      mode === "browser" ? startBrowserSession(LANG_TAGS[lang], events) : startRecordSession(events);
    // The session may already have ended synchronously (no recogniser, start() threw).
    if (live()) sessionRef.current = session;
  }, [lang, mode]);

  const stop = useCallback(() => {
    sessionRef.current?.stop();
  }, []);

  const cancel = useCallback(() => {
    const session = sessionRef.current;
    checkingRef.current = null;
    tokenRef.current = null;
    sessionRef.current = null;
    session?.cancel();
    setState((current) => (current === "error" ? current : "idle"));
    setLevel(0);
  }, []);

  const reset = useCallback(() => {
    const session = sessionRef.current;
    checkingRef.current = null;
    tokenRef.current = null;
    sessionRef.current = null;
    session?.cancel();
    setState("idle");
    setError(null);
    setInterimText("");
    setSeconds(0);
    setLevel(0);
  }, []);

  useEffect(() => {
    const sessions = sessionRef;
    const tokens = tokenRef;
    return () => {
      tokens.current = null;
      sessions.current?.cancel();
      sessions.current = null;
    };
  }, []);

  return {
    supported,
    insecureContext,
    state,
    level,
    seconds,
    interimText,
    error,
    start,
    stop,
    cancel,
    reset,
  };
}
