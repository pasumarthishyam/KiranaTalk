"use client";

import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import { Card, Chip, IconButton, Sheet } from "@/components/ui";
import type { OrderSource } from "@/db/schema";
import type { MessageKey } from "@/i18n";
import { useT } from "@/i18n/client";
import type { SampleDTO } from "@/lib/api-types";

const KIND_LABELS: Record<OrderSource, MessageKey> = {
  voice_note: "samples.kindVoiceNote",
  call: "samples.kindCall",
  text: "samples.kindText",
  mic: "samples.kindVoiceNote",
  sample: "samples.kindVoiceNote",
};

interface SamplesSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  samples: SampleDTO[];
  onRun: (sample: SampleDTO) => void;
}

/** The four sample orders. One tap on a row makes its bill; the play button plays its recording. */
export function SamplesSheet({ open, onOpenChange, samples, onRun }: SamplesSheetProps) {
  const t = useT();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("samples.title")}
      description={t("samples.description")}
      closeLabel={t("common.close")}
    >
      <Card>
        <ul className="divide-y divide-rule">
          {samples.map((sample) => (
            <li key={sample.id} className="flex items-stretch">
              <button
                type="button"
                onClick={() => onRun(sample)}
                className="flex min-h-16 min-w-0 flex-1 cursor-pointer flex-col gap-1 px-4 py-3 text-left transition-colors duration-150 hover:bg-paper active:bg-paper-deep focus-visible:outline-offset-[-2px]"
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="break-words text-item font-semibold text-ink">{sample.title}</span>
                  <Chip>{t(KIND_LABELS[sample.kind])}</Chip>
                </span>
                <span
                  lang={sample.language}
                  className="line-clamp-2 text-caption leading-relaxed text-ink-mute"
                >
                  {sample.transcript}
                </span>
              </button>
              {sample.audioUrl ? (
                <div className="flex shrink-0 items-center pr-2">
                  <SampleAudio url={sample.audioUrl} title={sample.title} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </Sheet>
  );
}

/** A play / pause button for one sample's recording. Starting one pauses any other. */
function SampleAudio({ url, title }: { url: string; title: string }) {
  const t = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  const toggle = () => {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    document.querySelectorAll<HTMLAudioElement>("audio[data-sample-audio]").forEach((other) => {
      if (other !== element) other.pause();
    });
    void element.play().catch(() => setPlaying(false));
  };

  return (
    <>
      <IconButton
        icon={playing ? Pause : Play}
        variant="secondary"
        aria-label={t(playing ? "samples.pause" : "samples.play", { title })}
        aria-pressed={playing}
        onClick={toggle}
        className="rounded-full"
      />
      <audio
        ref={audio}
        src={url}
        preload="none"
        data-sample-audio=""
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </>
  );
}
