/**
 * The Web Speech API recogniser is not in TypeScript's DOM library (its events and results are).
 * Chrome ships it as `webkitSpeechRecognition`; newer browsers also expose `SpeechRecognition`.
 */
export {};

declare global {
  interface SpeechRecognition extends EventTarget {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    onstart: ((this: SpeechRecognition, event: Event) => void) | null;
    onend: ((this: SpeechRecognition, event: Event) => void) | null;
    onresult: ((this: SpeechRecognition, event: SpeechRecognitionEvent) => void) | null;
    onnomatch: ((this: SpeechRecognition, event: SpeechRecognitionEvent) => void) | null;
    onerror: ((this: SpeechRecognition, event: SpeechRecognitionErrorEvent) => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
  }

  interface SpeechRecognitionConstructor {
    new (): SpeechRecognition;
    readonly prototype: SpeechRecognition;
  }

  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
    /** Older Safari. */
    webkitAudioContext?: typeof AudioContext;
  }
}
