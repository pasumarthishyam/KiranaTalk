"use client";

/**
 * Dev gallery for the Bill book kit: every component in every state, for visual review.
 * Sample copy is hardcoded on purpose; product screens take copy from src/i18n.
 */
import {
  ArrowLeft,
  ClipboardList,
  FileText,
  Inbox,
  Mic,
  PenLine,
  Receipt,
  Settings,
  Share2,
  Store,
  Upload,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AppShell,
  Banner,
  BottomBar,
  Button,
  Card,
  Chip,
  DotField,
  EmptyState,
  Header,
  IconButton,
  Kolam,
  ListeningStrip,
  ListRow,
  MicButton,
  NumberField,
  ProgressSteps,
  QtyStepper,
  Rule,
  SectionLabel,
  Segmented,
  Sheet,
  Skeleton,
  SkeletonRows,
  Spinner,
  StatusChip,
  TextField,
  ToastProvider,
  useToast,
  type MicState,
  type QtyStep,
  type StepState,
} from "@/components/ui";
import { HomeDemo } from "@/components/flow/home-demo";
import type { Lang } from "@/engine/types";
import { LANG_NAMES } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { formatQty, formatRupees } from "@/lib/money";
import { useVoiceInput, type VoiceMode, type VoiceResult } from "@/voice/use-voice-input";

const LANG_OPTIONS = (["te", "hi", "en"] as const).map((lang) => ({
  value: lang,
  label: LANG_NAMES[lang],
  lang,
}));

const MIC_LABELS: Record<Lang, { idle: string; listening: string; working: string }> = {
  te: { idle: "ఆర్డర్ చెప్పండి", listening: "ఆపడానికి నొక్కండి", working: "రాస్తున్నాం…" },
  hi: { idle: "ऑर्डर बोलिए", listening: "रोकने के लिए दबाएँ", working: "लिख रहे हैं…" },
  en: { idle: "Say the order", listening: "Tap to stop", working: "Writing it down…" },
};

const STEP_LABELS: Record<Lang, [string, string, string]> = {
  te: ["వింటున్నాం", "సరుకులు వెతుకుతున్నాం", "ధరలు వేస్తున్నాం"],
  hi: ["सुन रहे हैं", "सामान ढूँढ रहे हैं", "दाम लगा रहे हैं"],
  en: ["Listening", "Finding items", "Pricing"],
};

const STATUS_LABELS: Record<Lang, { draft: string; sent: string; confirmed: string; packed: string }> = {
  te: { draft: "డ్రాఫ్ట్", sent: "పంపారు", confirmed: "ఖరారు", packed: "ప్యాక్ అయింది" },
  hi: { draft: "ड्राफ़्ट", sent: "भेजा गया", confirmed: "पक्का", packed: "पैक हो गया" },
  en: { draft: "Draft", sent: "Sent", confirmed: "Confirmed", packed: "Packed" },
};

interface BillLine {
  name: string;
  qtyMilli: number;
  unit: string;
  ratePaise: number | null;
  amountPaise: number;
  mark?: "changed" | "rate" | "unclear";
  note?: string;
}

const BILL_LINES: BillLine[] = [
  {
    name: "కంది పప్పు",
    qtyMilli: 2000,
    unit: "kg",
    ratePaise: 14000,
    amountPaise: 28000,
    mark: "changed",
    note: "సాధారణంగా 1",
  },
  { name: "సన్న బియ్యం", qtyMilli: 1000, unit: "bag", ratePaise: 145000, amountPaise: 145000 },
  {
    name: "వంట నూనె",
    qtyMilli: 2000,
    unit: "L",
    ratePaise: 13500,
    amountPaise: 27000,
    mark: "rate",
    note: "పాత ధర",
  },
  { name: "చక్కెర", qtyMilli: 5000, unit: "kg", ratePaise: 4600, amountPaise: 23000 },
  { name: "చింతపండు", qtyMilli: 500, unit: "kg", ratePaise: 24000, amountPaise: 12000 },
  { name: "నెయ్యి", qtyMilli: 1000, unit: "packet", ratePaise: 40000, amountPaise: 40000 },
  {
    name: "“సోంపు కొంచెం”",
    qtyMilli: 0,
    unit: "",
    ratePaise: null,
    amountPaise: 0,
    mark: "unclear",
    note: "విన్నది",
  },
];

const BILL_TOTAL = BILL_LINES.reduce((sum, line) => sum + line.amountPaise, 0);

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="flex flex-col">
      <SectionLabel trailing={note ? <span className="text-caption text-ink-mute">{note}</span> : undefined}>
        {title}
      </SectionLabel>
      {children}
    </section>
  );
}

/** Small caption naming a state inside a demo card. */
function StateLabel({ children }: { children: ReactNode }) {
  return <span className="text-caption text-ink-mute">{children}</span>;
}

function useSimulatedMic() {
  const [state, setState] = useState<MicState>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (state !== "listening") return;
    const startedAt = performance.now();
    let frame = 0;
    const tick = () => {
      const t = performance.now() - startedAt;
      // Syllable-like bursts inside slower phrases, with a little noise.
      const phrase = 0.55 + 0.45 * Math.sin(t / 1400);
      const syllable = Math.max(0, Math.sin(t / 180));
      const value = Math.min(1, syllable * phrase * 0.95 + Math.random() * 0.08);
      setLevel(Math.round(value * 50) / 50);
      setSeconds(Math.floor(t / 1000));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state]);

  useEffect(() => {
    if (state !== "working") return;
    const id = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(id);
  }, [state]);

  const press = () => {
    if (state === "idle") {
      setSeconds(0);
      setState("listening");
    } else if (state === "listening") {
      setLevel(0);
      setState("working");
    }
  };

  return { state, level, seconds, press };
}

function useCycle(length: number, ms: number) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setIndex((current) => (current + 1) % length), ms);
    return () => window.clearInterval(id);
  }, [length, ms]);
  return index;
}

function MicSection({ lang }: { lang: Lang }) {
  const mic = useSimulatedMic();
  const labels = MIC_LABELS[lang];
  return (
    <Section title="MicButton" note="tap to cycle">
      <Card className="relative flex flex-col items-center px-4 pt-2 pb-6" lang={lang}>
        <DotField
          mode={mic.state === "listening" ? "listening" : mic.state === "idle" ? "idle" : "rest"}
          level={mic.level}
          centerY={88}
          className="absolute inset-x-0 top-0 h-52 w-full"
        />
        <MicButton
          className="relative"
          hint
          state={mic.state}
          level={mic.level}
          seconds={mic.seconds}
          onPress={mic.press}
          labels={labels}
        />
        <p className="mt-3 text-caption text-ink-mute">
          Simulated level <span className="num">{mic.level.toFixed(2)}</span>
        </p>
        {mic.state === "listening" ? (
          <ListeningStrip label={labels.listening} level={mic.level} className="mt-3 w-full text-left" />
        ) : null}
      </Card>
      <Card className="mt-3 divide-y divide-rule" lang={lang}>
        {(["idle", "listening", "working", "disabled"] as const).map((state) => (
          <div key={state} className="flex min-h-20 items-center justify-between gap-4 px-4 py-3">
            <MicButton
              size="compact"
              showLabel
              state={state}
              level={state === "listening" ? 0.45 : 0}
              seconds={state === "listening" ? 74 : 0}
              onPress={() => undefined}
              labels={labels}
            />
            <StateLabel>{state}</StateLabel>
          </div>
        ))}
      </Card>
      <Card className="mt-3 grid grid-cols-2 justify-items-center gap-y-2 px-2 py-4" lang={lang}>
        <MicButton state="listening" level={0.8} seconds={9} onPress={() => undefined} labels={labels} />
        <MicButton state="disabled" onPress={() => undefined} labels={labels} />
        <StateLabel>listening, level 0.8</StateLabel>
        <StateLabel>disabled</StateLabel>
      </Card>
    </Section>
  );
}

function LiveVoiceSection({ lang }: { lang: Lang }) {
  const [mode, setMode] = useState<VoiceMode>("browser");
  const [result, setResult] = useState<VoiceResult | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  const voice = useVoiceInput({
    lang,
    mode,
    onResult: (next) => {
      setResult(next);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = next.kind === "audio" ? URL.createObjectURL(next.blob) : null;
      setAudioUrl(urlRef.current);
    },
  });

  useEffect(() => {
    const urls = urlRef;
    return () => {
      if (urls.current) URL.revokeObjectURL(urls.current);
    };
  }, []);

  const micState: MicState = !voice.supported
    ? "disabled"
    : voice.state === "listening"
      ? "listening"
      : voice.state === "working"
        ? "working"
        : "idle";

  return (
    <Section title="useVoiceInput (live)" note="needs a mic">
      <Card padded className="flex flex-col gap-4" lang={lang}>
        <Segmented
          aria-label="Capture mode"
          value={mode}
          onChange={(next) => {
            voice.reset();
            setMode(next);
          }}
          options={[
            { value: "browser", label: "Browser speech" },
            { value: "record", label: "Record audio" },
          ]}
        />
        <MicButton
          size="compact"
          showLabel
          state={micState}
          level={voice.level}
          seconds={voice.seconds}
          labels={MIC_LABELS[lang]}
          onPress={() => (voice.state === "listening" ? voice.stop() : voice.start())}
        />
        {voice.interimText ? (
          <p className="rounded-control border border-rule bg-paper px-3 py-2 text-item text-ink">
            {voice.interimText}
          </p>
        ) : null}
        {voice.error ? (
          <Banner
            tone={voice.error === "nothing_heard" ? "warning" : "error"}
            action={{ label: "Reset", onClick: voice.reset }}
          >
            <span className="num">error: {voice.error}</span>
          </Banner>
        ) : null}
        {result?.kind === "audio" ? (
          <div className="flex flex-col gap-2 text-caption text-ink-mute">
            <span className="num">
              {result.mimeType} · {(result.blob.size / 1024).toFixed(1)} KB ·{" "}
              {(result.durationMs / 1000).toFixed(1)} s
            </span>
            {audioUrl ? <audio controls src={audioUrl} className="w-full" /> : null}
          </div>
        ) : null}
        <p className="num text-caption text-ink-mute">
          supported: {String(voice.supported)} · insecure: {String(voice.insecureContext)} · state:{" "}
          {voice.state}
        </p>
      </Card>
    </Section>
  );
}

function BillPreview() {
  return (
    <Card lang="te">
      <div className="flex items-start justify-between gap-4 px-4 pt-4 pb-3">
        <div className="min-w-0">
          <p className="text-item font-semibold text-ink">లక్ష్మి కిరాణా</p>
          <p className="text-caption text-ink-mute">రమేష్ గారు · 28 Nov</p>
        </div>
        <span className="num shrink-0 rounded-md border-2 border-stamp px-2 py-0.5 text-body font-bold text-stamp">
          KT-0042
        </span>
      </div>
      <Rule />
      <ul className="divide-y divide-rule">
        {BILL_LINES.map((line) => (
          <li key={line.name} className={line.mark === "unclear" ? "bg-marker" : undefined}>
            <div className="flex min-h-14 items-start gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className={line.mark === "unclear" ? "text-item text-marker-ink" : "text-item text-ink"}>
                  {line.name}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-mute">
                  {line.qtyMilli ? (
                    <span className="num">
                      {formatQty(line.qtyMilli)} {line.unit}
                      {line.ratePaise !== null && line.mark !== "rate"
                        ? ` × ${formatRupees(line.ratePaise)}`
                        : ""}
                    </span>
                  ) : null}
                  {line.mark === "rate" && line.ratePaise !== null ? (
                    <Chip tone="rate">
                      <span className="num">{formatRupees(line.ratePaise)}</span> · {line.note}
                    </Chip>
                  ) : null}
                  {line.mark === "changed" ? <Chip tone="changed">{line.note}</Chip> : null}
                  {line.mark === "unclear" ? <Chip tone="unclear">{line.note}</Chip> : null}
                </p>
              </div>
              <span className="num shrink-0 pt-px text-item font-semibold text-ink">
                {line.amountPaise ? formatRupees(line.amountPaise) : "—"}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <Rule tone="dashed" inset />
      <div className="flex items-baseline justify-between px-4 pt-3 pb-4">
        <span className="text-body font-medium text-ink-soft">మొత్తం</span>
        <span className="num text-total font-bold text-ink">{formatRupees(BILL_TOTAL)}</span>
      </div>
    </Card>
  );
}

function KitGallery() {
  const toast = useToast();
  const [lang, setLang] = useState<Lang>("te");
  const [loading, setLoading] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [scope, setScope] = useState<"buyer" | "everyone">("buyer");
  const [step, setStep] = useState<QtyStep>(500);
  const [qty, setQty] = useState(1500);
  const [qtyWhole, setQtyWhole] = useState(2000);
  const [name, setName] = useState("రమేష్");
  const [rate, setRate] = useState("140");
  const activeStep = useCycle(4, 1300);

  useEffect(() => {
    if (!loading) return;
    const id = window.setTimeout(() => setLoading(false), 1600);
    return () => window.clearTimeout(id);
  }, [loading]);

  const stepStates = (active: number): StepState[] =>
    [0, 1, 2].map((index) => (index < active ? "done" : index === active ? "active" : "pending"));

  return (
    <AppShell
      header={
        <Header
          leading={<IconButton icon={ArrowLeft} aria-label="Back" />}
          title="Component kit"
          subtitle="Bill book · dev"
          actions={<IconButton icon={Settings} aria-label="Settings" />}
        />
      }
      aside={
        <div className="flex flex-col gap-2">
          <p className="font-semibold text-ink on-night:text-night-ink">Bill book kit</p>
          <p>
            Every component in every state, on the paper background. Phone width is the real target; this
            column is 480 px wide on desktop.
          </p>
          <p className="text-caption text-ink-mute on-night:text-night-mute">src/components/ui · src/voice</p>
        </div>
      }
      bottomBar={
        <BottomBar>
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" icon={PenLine} className="shrink-0">
              Edit
            </Button>
            <Button variant="send" size="lg" icon={Share2} fullWidth>
              <span lang="hi">बिल भेजें</span> · <span className="num">{formatRupees(BILL_TOTAL)}</span>
            </Button>
          </div>
        </BottomBar>
      }
      contentClassName="flex flex-col gap-8"
    >
      <Section title="Language">
        <Segmented aria-label="Language" value={lang} onChange={setLang} options={LANG_OPTIONS} />
      </Section>

      <MicSection lang={lang} />

      <Section title="HomeDemo · Kolam · stamp" note="loops">
        <div className="flex flex-col gap-3">
          {/* In the gallery's own language, not the shop's. */}
          <I18nProvider lang={lang}>
            <div lang={lang}>
              <HomeDemo />
            </div>
          </I18nProvider>
          <Card padded className="flex items-center justify-between gap-4">
            <Kolam />
            <Kolam drawing={false} size={48} />
            <span className="num -rotate-[8deg] rounded-[6px] border-2 border-stamp px-2.5 py-1 text-caption font-bold text-stamp motion-safe:animate-stamp">
              KT-0042
            </span>
          </Card>
        </div>
      </Section>

      <Section title="ProgressSteps" note="cycles">
        <Card padded lang={lang} className="flex flex-col gap-6">
          <ProgressSteps
            aria-label="Writing the bill"
            steps={STEP_LABELS[lang].map((label, index) => ({
              label,
              state: stepStates(activeStep)[index] ?? "pending",
              detail: index === 1 && activeStep > 1 ? "7" : undefined,
            }))}
          />
          <Rule />
          <ProgressSteps
            steps={[
              { label: "Listening", state: "done", detail: "00:18" },
              { label: "Finding items", state: "done", detail: "7 items" },
              { label: "Pricing", state: "active" },
              { label: "Bill ready", state: "pending" },
            ]}
          />
        </Card>
      </Section>

      <Section title="Button">
        <Card padded className="flex flex-col gap-3">
          <Button variant="primary" size="lg" icon={Mic} fullWidth>
            <span lang="te">ఆర్డర్ చెప్పండి</span>
          </Button>
          <Button variant="send" size="lg" icon={Share2} fullWidth>
            Share bill
          </Button>
          <Button variant="send" size="lg" icon={Share2} fullWidth>
            <span lang="hi">बिल भेजें</span>
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Remove</Button>
          </div>
          <Rule className="my-1" />
          <StateLabel>Loading keeps its size (tap)</StateLabel>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="primary" loading={loading} onClick={() => setLoading(true)}>
              Save rates
            </Button>
            <Button variant="secondary" loading={loading} onClick={() => setLoading(true)}>
              <span lang="te">సేవ్</span>
            </Button>
          </div>
          <StateLabel>Disabled</StateLabel>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="send" icon={Share2} disabled>
              Share bill
            </Button>
            <Button variant="secondary" disabled>
              Secondary
            </Button>
            <Button variant="primary" disabled>
              Primary
            </Button>
            <Button variant="ghost" disabled>
              Ghost
            </Button>
          </div>
          <StateLabel>Links and md size with icons</StateLabel>
          <div className="flex flex-wrap gap-3">
            <Button href="/" variant="secondary" icon={Store}>
              Home
            </Button>
            <Button href="/" variant="ghost" icon={Upload}>
              <span lang="te">వాయిస్ నోట్ జత చేయండి</span>
            </Button>
          </div>
        </Card>
      </Section>

      <Section title="IconButton">
        <Card padded className="flex items-center gap-3">
          <IconButton icon={ArrowLeft} aria-label="Back" />
          <IconButton icon={Settings} aria-label="Settings" variant="secondary" />
          <IconButton icon={Mic} aria-label="Speak" variant="primary" />
          <IconButton icon={Users} aria-label="Buyers" disabled />
        </Card>
      </Section>

      <Section title="Chip">
        <Card padded className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Chip>Neutral</Chip>
            <Chip tone="changed">usually 2</Chip>
            <Chip tone="unclear">Heard: “sompu”</Chip>
            <Chip tone="rate">Rate missing</Chip>
            <Chip tone="sent">Sent</Chip>
            <Chip tone="draft">Draft</Chip>
          </div>
          <div className="flex flex-wrap gap-2" lang="te">
            <Chip tone="changed">సాధారణంగా 2</Chip>
            <Chip tone="unclear">విన్నది: “సోంపు”</Chip>
            <Chip tone="rate">ధర లేదు</Chip>
          </div>
          <Rule />
          {(["te", "hi", "en"] as const).map((chipLang) => (
            <div key={chipLang} className="flex flex-wrap gap-2" lang={chipLang}>
              {(["draft", "sent", "confirmed", "packed"] as const).map((status) => (
                <StatusChip key={status} status={status} label={STATUS_LABELS[chipLang][status]} />
              ))}
            </div>
          ))}
        </Card>
      </Section>

      <Section title="Banner">
        <div className="flex flex-col gap-3">
          <Banner tone="info">Demo mode: sample orders, typed lists and mic work.</Banner>
          <Banner tone="warning" action={{ label: "Fix", onClick: () => toast.show("Opening rates") }}>
            <span lang="te">2 సరుకులకు ధర లేదు.</span>
          </Banner>
          <Banner
            tone="warning"
            action={{ label: "Try again", onClick: () => toast.show("Listening") }}
            onClose={() => toast.show("Closed")}
            closeLabel="Close"
          >
            No change understood in “<span lang="te">చిన్నపప్పు కాదు అది శనగపప్పు</span>”. Say it again.
          </Banner>
          <Banner
            tone="error"
            action={{ label: "Retry", onClick: () => toast.show("Retrying", { tone: "error" }) }}
          >
            Listening failed just now. Try again.
          </Banner>
          <Banner tone="info">
            <span lang="te">డెమో మోడ్: నమూనా ఆర్డర్లు, టైప్ చేసిన జాబితాలు, మైక్ పని చేస్తాయి.</span>
          </Banner>
        </div>
      </Section>

      <Section title="ListRow">
        <Card className="divide-y divide-rule">
          <ListRow
            icon={UserRound}
            title="రమేష్ గారు"
            lang="te"
            subtitle={<span className="num">KT-0042 · 10:24</span>}
            trailing={<span className="num text-item font-semibold text-ink">{formatRupees(275000)}</span>}
            onClick={() => toast.show("Opened Ramesh")}
          />
          <ListRow
            icon={UserRound}
            title="सुनीता जी"
            lang="hi"
            subtitle="कल · 6 सामान"
            trailing={<StatusChip status="draft" label="ड्राफ़्ट" />}
            onClick={() => undefined}
          />
          <ListRow
            icon={Mic}
            iconTone="pen"
            title="Say rate changes"
            subtitle="pappu 150, oil 135"
            href="/"
          />
          <ListRow icon={ClipboardList} title="Paste a list" onClick={() => undefined} />
          <ListRow icon={FileText} title="Disabled row" subtitle="Not available yet" disabled />
          <ListRow
            title="Toor dal"
            subtitle="Rate changed 3 days ago"
            trailing={
              <span className="num text-item font-semibold text-stamp">
                {formatRupees(14000)}
                <span className="text-caption font-normal text-ink-mute">/kg</span>
              </span>
            }
          />
        </Card>
      </Section>

      <Section title="Card · Rule · bill">
        <BillPreview />
      </Section>

      <Section title="TextField · NumberField">
        <Card padded className="flex flex-col gap-5">
          <TextField
            label={<span lang="te">కొనుగోలుదారు పేరు</span>}
            value={name}
            onChange={(event) => setName(event.target.value)}
            lang="te"
            hint="As it should appear on the bill"
          />
          <NumberField
            label="Rate"
            prefix="₹"
            suffix="/kg"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
          <NumberField
            label="Phone"
            inputMode="numeric"
            value="98480"
            onChange={() => undefined}
            error="Enter 10 digits"
          />
          <TextField label="Shop name" value="Lakshmi Kirana" disabled onChange={() => undefined} />
        </Card>
      </Section>

      <Section title="QtyStepper">
        <Card padded className="flex flex-col gap-4">
          <Segmented
            aria-label="Step"
            value={String(step) as "250" | "500" | "1000"}
            onChange={(next) => setStep(Number(next) as QtyStep)}
            options={[
              { value: "250", label: <span className="num">¼</span> },
              { value: "500", label: <span className="num">½</span> },
              { value: "1000", label: <span className="num">1</span> },
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <QtyStepper
              valueMilli={qty}
              onChange={setQty}
              step={step}
              unit="kg"
              labels={{ decrease: "Less", increase: "More", group: "Quantity" }}
            />
            <QtyStepper
              valueMilli={qtyWhole}
              onChange={setQtyWhole}
              step={1000}
              unit="packet"
              maxMilli={5000}
              labels={{ decrease: "Less", increase: "More", group: "Packets" }}
            />
          </div>
          <QtyStepper
            valueMilli={250}
            onChange={() => undefined}
            step={250}
            unit="kg"
            disabled
            labels={{ decrease: "Less", increase: "More", group: "Quantity" }}
            className="self-start"
          />
        </Card>
      </Section>

      <Section title="Segmented">
        <Card padded className="flex flex-col gap-4">
          <Segmented aria-label="Language" value={lang} onChange={setLang} options={LANG_OPTIONS} />
          <Segmented
            aria-label="Rate applies to"
            value={scope}
            onChange={setScope}
            options={[
              { value: "buyer", label: "Only this buyer" },
              { value: "everyone", label: "Everyone" },
            ]}
          />
          <Segmented
            aria-label="రేటు ఎవరికి"
            value={scope}
            onChange={setScope}
            options={[
              { value: "buyer", label: "ఈ కొనుగోలుదారుకే", lang: "te" },
              { value: "everyone", label: "అందరికీ", lang: "te" },
            ]}
          />
        </Card>
      </Section>

      <Section title="Sheet · Toast">
        <Card padded className="flex flex-col gap-3">
          <Button variant="secondary" icon={PenLine} fullWidth onClick={() => setSheetOpen(true)}>
            Open edit sheet
          </Button>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" onClick={() => toast.show("Rates saved")}>
              Toast
            </Button>
            <Button
              variant="secondary"
              onClick={() => toast.show(<span lang="te">బిల్లు పంపారు</span>, { tone: "success" })}
            >
              Success
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                toast.show("Line removed", {
                  tone: "error",
                  action: { label: "Undo", onClick: () => undefined },
                })
              }
            >
              Undo
            </Button>
          </div>
        </Card>
        <Sheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={<span lang="te">కంది పప్పు</span>}
          description="Usually 1 kg for Ramesh"
          closeLabel="Close"
          actions={
            <>
              <Button size="lg" fullWidth onClick={() => setSheetOpen(false)}>
                Save line
              </Button>
              <Button variant="ghost" fullWidth onClick={() => setSheetOpen(false)}>
                Remove from bill
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4">
              <span className="text-body font-medium text-ink">Quantity</span>
              <QtyStepper
                valueMilli={qty}
                onChange={setQty}
                step={step}
                unit="kg"
                labels={{ decrease: "Less", increase: "More", group: "Quantity" }}
              />
            </div>
            <NumberField
              label="Rate"
              prefix="₹"
              suffix="/kg"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
            <Segmented
              aria-label="Rate applies to"
              value={scope}
              onChange={setScope}
              options={[
                { value: "buyer", label: "Only this buyer" },
                { value: "everyone", label: "Everyone" },
              ]}
            />
            <MicButton
              size="compact"
              showLabel
              state="idle"
              onPress={() => undefined}
              labels={MIC_LABELS[lang]}
            />
          </div>
        </Sheet>
      </Section>

      <Section title="EmptyState">
        <Card>
          <EmptyState
            icon={Inbox}
            headline={<span lang="te">ఈ రోజు ఆర్డర్లు లేవు</span>}
            body="Say an order or try the sample to see a bill."
            action={
              <Button variant="primary" icon={Receipt} fullWidth>
                Try a sample order
              </Button>
            }
          />
        </Card>
      </Section>

      <Section title="Skeleton · Spinner">
        <Card>
          <SkeletonRows rows={3} />
        </Card>
        <Card padded className="mt-3 flex items-center gap-6">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Spinner size={20} className="text-pen" />
          <Spinner size={28} className="text-ink-soft" label="Loading" />
        </Card>
      </Section>

      <LiveVoiceSection lang={lang} />
    </AppShell>
  );
}

/** The gallery itself. `page.tsx` renders it only outside production. */
export function KitGalleryPage() {
  return (
    <ToastProvider>
      <KitGallery />
    </ToastProvider>
  );
}
