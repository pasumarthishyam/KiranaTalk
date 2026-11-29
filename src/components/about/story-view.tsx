import { ArrowRight, AudioLines, ClipboardList, Code, PhoneCall, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, Card, Chip, Rule } from "@/components/ui";
import {
  exampleFigures,
  exampleRemark,
  exampleScore,
  kindName,
  lineInWords,
  runningLines,
  sameOrderRemark,
  sourceLine,
  type Running,
} from "@/content/describe";
import { factsOf } from "@/content/markdown";
import {
  LABELS,
  REPO_URL,
  SAMPLE_NOTES,
  fillFacts,
  parseInline,
  repoLink,
  type Block,
  type Story,
  type StoryFacts,
} from "@/content/story";
import type { Showcase, ShowcaseExample } from "@/server/showcase";

/**
 * The About page body: the story in `src/content/story.ts` set in the Bill book design system.
 * Everything is rendered on the server as plain, semantic HTML (headings, lists, tables), so the
 * page reads the same with JavaScript off. Section titles carry the ledger's gold diamond; the
 * worked bill closes on a double gold rule like a totalled column.
 */

const LINK =
  "font-medium text-pen underline decoration-pen-ring decoration-2 underline-offset-[3px] transition-colors duration-150 hover:decoration-pen";
const CODE =
  "rounded-[5px] border border-rule bg-card px-1 py-px font-mono text-[0.85em] break-words text-ink";
/** Running text keeps to a comfortable measure even where the sheet is wider. */
const MEASURE = "max-w-[68ch]";

const KIND_ICONS: Record<ShowcaseExample["kind"], LucideIcon> = {
  voice_note: AudioLines,
  call: PhoneCall,
  text: ClipboardList,
};

/**
 * A link that stands by itself in a list, not inside a sentence, gets a full-height tap target
 * on touch screens. The mark it draws stays the same size.
 */
const STANDALONE = "inline-flex min-h-11 items-center lg:min-h-0";

/** Pages of the app use the router; files and anything outside the app are plain links. */
function Anchor({
  href,
  standalone = false,
  children,
}: {
  href: string;
  standalone?: boolean;
  children: ReactNode;
}) {
  const classes = standalone ? `${LINK} ${STANDALONE}` : LINK;
  if (href === "/" || href === "/about") {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={classes}>
      {children}
    </a>
  );
}

/** A path in the repository, shown as code and linked to the file on GitHub. */
function CodeRef({ path, standalone = false }: { path: string; standalone?: boolean }) {
  const href = repoLink(path);
  // Standing alone on a touch screen, the tag is a little larger so it reads as something to tap.
  const code = <code className={standalone ? `${CODE} max-lg:px-2 max-lg:py-1.5` : CODE}>{path}</code>;
  return href ? (
    <a
      href={href}
      className={`decoration-pen-ring underline-offset-[3px] hover:underline ${standalone ? STANDALONE : ""}`}
    >
      {code}
    </a>
  ) : (
    code
  );
}

/** The files behind a step or a claim, as a wrapping row of code tags. */
function Files({ paths }: { paths: string[] }) {
  return (
    <span className="flex flex-wrap gap-x-2 text-caption lg:gap-y-1.5">
      {paths.map((path) => (
        <CodeRef key={path} path={path} standalone />
      ))}
    </span>
  );
}

/** A text with its inline marks rendered: **bold**, `code` and [label](url). */
function Rich({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, index) => {
        if (part.kind === "bold") {
          return (
            <strong key={index} className="font-semibold text-ink">
              {part.text}
            </strong>
          );
        }
        if (part.kind === "code") return <CodeRef key={index} path={part.text} />;
        if (part.kind === "link") {
          return (
            <Anchor key={index} href={part.href}>
              {part.text}
            </Anchor>
          );
        }
        return <span key={index}>{part.text}</span>;
      })}
    </>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className={`${MEASURE} border-l-2 border-gold-soft pl-3 text-caption leading-[1.55] text-ink-mute`}>
      {children}
    </p>
  );
}

/** A small label above a value: "In the code", "How to check". */
function Label({ children }: { children: ReactNode }) {
  return <span className="text-caption font-semibold text-ink-mute">{children}</span>;
}

/** The bill the engine drafted, as a table that closes on a double gold rule. */
function BillTable({ example }: { example: ShowcaseExample }) {
  // When part of the bill came from the usual list, mark the lines the buyer actually named.
  const markSaid = example.usualCount > 0;
  const headingId = `bill-${example.id}`;
  return (
    <Card>
      <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
        <div className="min-w-0">
          <p className="text-caption font-semibold text-ink-mute">{LABELS.bill}</p>
          <h3 id={headingId} className="text-item font-semibold text-ink">
            {example.buyer?.name ?? example.title}
          </h3>
          {example.buyer ? (
            <p lang="te" className="text-caption leading-[1.6] text-ink-mute">
              {example.buyer.nameTe}
            </p>
          ) : null}
        </div>
        <Chip className="shrink-0">
          <span className="num">{example.lines.length}</span> {LABELS.lines}
        </Chip>
      </div>
      <table aria-labelledby={headingId} className="w-full border-collapse text-left">
        <thead>
          <tr className="border-y border-rule text-caption text-ink-mute">
            <th scope="col" className="py-2 pr-1.5 pl-4 font-medium">
              {LABELS.item}
            </th>
            <th scope="col" className="px-1.5 py-2 text-right font-medium">
              {LABELS.quantity}
            </th>
            <th scope="col" className="px-1.5 py-2 text-right font-medium">
              {LABELS.rate}
            </th>
            <th scope="col" className="py-2 pr-4 pl-1.5 text-right font-medium">
              {LABELS.amount}
            </th>
          </tr>
        </thead>
        <tbody>
          {example.lines.map((line, index) => (
            <tr key={index} className="border-b border-rule align-top">
              <th scope="row" className="py-2.5 pr-1.5 pl-4 font-normal">
                <span className="block text-body font-medium text-ink">{line.name}</span>
                {/* The buyer's own words for this line, in pen blue like a "changed" mark on a draft. */}
                {markSaid && line.source === "said" ? (
                  <span className="mt-0.5 block text-caption leading-[1.6] font-medium text-pen">
                    {LABELS.saidTag}: <q lang={example.language}>{line.heard}</q>
                  </span>
                ) : null}
              </th>
              <td className="num px-1.5 py-2.5 text-right text-caption leading-6 whitespace-nowrap text-ink-soft sm:text-body">
                {line.qty} {line.unitLabel}
              </td>
              <td className="num px-1.5 py-2.5 text-right text-caption leading-6 whitespace-nowrap text-ink-mute sm:text-body">
                {line.rate ?? LABELS.rateNotSet}
              </td>
              <td className="num py-2.5 pr-4 pl-1.5 text-right text-body font-semibold whitespace-nowrap text-ink">
                {line.amount}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-[3px] border-double border-gold-soft">
            <th scope="row" colSpan={3} className="py-3 pl-4 text-left text-item font-semibold text-ink">
              {LABELS.total}
            </th>
            <td className="num py-3 pr-4 text-right text-title font-bold whitespace-nowrap text-ink sm:text-total">
              {example.total}
            </td>
          </tr>
        </tfoot>
      </table>
      {example.removed.length > 0 ? (
        <p className="border-t border-rule px-4 py-3 text-caption text-ink-mute">
          {LABELS.leftOut}:{" "}
          {example.removed.map((item, index) => (
            <span key={item.name}>
              {index > 0 ? ", " : null}
              <span className="font-medium text-ink-soft">{item.name}</span> (
              <q lang={example.language}>{item.heard}</q>)
            </span>
          ))}
          .
        </p>
      ) : null}
    </Card>
  );
}

/** One order in full: what was said, in its own script and in English, beside the bill it becomes. */
function Example({ example }: { example: ShowcaseExample }) {
  const notes = SAMPLE_NOTES[example.id];
  const Icon = KIND_ICONS[example.kind];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        {/* On a wide screen the order stays in view beside its bill while the bill scrolls. */}
        <Card padded className="lg:sticky lg:top-24">
          <p className="text-caption font-semibold text-ink-mute">{LABELS.sent}</p>
          <p className="mt-1 flex items-start gap-2 text-item font-semibold text-ink">
            <Icon size={20} strokeWidth={2.1} aria-hidden className="mt-0.5 shrink-0 text-pen" />
            {sourceLine(example)}
          </p>
          <blockquote lang={example.language} className="mt-3 text-item leading-[1.75] text-ink">
            {example.transcript}
          </blockquote>
          {notes?.english ? (
            <>
              <Rule tone="dashed" className="my-4" />
              <p className="text-caption font-semibold text-ink-mute">{LABELS.english}</p>
              <p className="mt-1 text-body text-ink-soft">{notes.english}</p>
            </>
          ) : null}
        </Card>
        <BillTable example={example} />
      </div>
      {/* On a phone the figures are rows, label then value; from 640 px up, three cards. */}
      <dl className="grid gap-3 sm:grid-cols-3">
        {exampleFigures(example).map((figure) => (
          <Card
            key={figure.label}
            padded
            className="flex items-baseline justify-between gap-4 sm:flex-col-reverse sm:justify-end sm:gap-1"
          >
            <dt className="text-caption leading-[1.45] text-ink-mute">{figure.label}</dt>
            <dd className="num shrink-0 text-title font-bold text-ink">{figure.value}</dd>
          </Card>
        ))}
      </dl>
      <p className={`${MEASURE} font-medium text-ink`}>{exampleRemark(example)}</p>
    </div>
  );
}

/** Every sample order in brief: what makes it hard, what the engine does, and the result. */
function Samples({ examples }: { examples: ShowcaseExample[] }) {
  return (
    <Card>
      <ul className="divide-y divide-rule">
        {examples.map((example) => {
          const notes = SAMPLE_NOTES[example.id];
          return (
            <li key={example.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <h3 className="text-item font-semibold text-ink">{example.title}</h3>
                <Chip icon={KIND_ICONS[example.kind]}>{kindName(example.kind)}</Chip>
              </div>
              {notes ? (
                <dl className="flex flex-col gap-2">
                  <div>
                    <dt>
                      <Label>{LABELS.hard}</Label>
                    </dt>
                    <dd>{notes.hard}</dd>
                  </div>
                  <div>
                    <dt>
                      <Label>{LABELS.does}</Label>
                    </dt>
                    <dd>{notes.does}</dd>
                  </div>
                </dl>
              ) : null}
              <p>
                <span className="num font-semibold text-ink">
                  {example.lines.length} {LABELS.lines} · {example.total}
                </span>
                <span className="text-ink-mute"> · {exampleScore(example)}</span>
              </p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** One short order written in each language and script, and the bill every wording becomes. */
function Languages({ showcase }: { showcase: Showcase }) {
  const first = showcase.sameOrder[0];
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <ul className="divide-y divide-rule">
          {showcase.sameOrder.map((variant) => (
            <li key={variant.label} className="flex flex-col gap-1 p-4">
              <Label>{variant.label}</Label>
              <q lang={variant.language} className="text-item leading-[1.7] text-ink">
                {variant.text}
              </q>
              {/* Shown per wording only when they disagree; otherwise the one bill below speaks for all. */}
              {showcase.sameOrderAgrees ? null : (
                <span className="num text-caption text-ink-mute">
                  {variant.lines.map(lineInWords).join(" · ")} · {variant.total}
                </span>
              )}
            </li>
          ))}
        </ul>
        {showcase.sameOrderAgrees && first ? (
          <div className="border-t-[3px] border-double border-gold-soft px-4 py-3">
            <p className="text-caption font-semibold text-ink-mute">{LABELS.becomes}</p>
            <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="num text-body text-ink">{first.lines.map(lineInWords).join(" · ")}</span>
              <span className="num text-title font-bold text-ink">{first.total}</span>
            </p>
          </div>
        ) : null}
      </Card>
      <p className={`${MEASURE} font-medium text-ink`}>{sameOrderRemark(showcase)}</p>
    </div>
  );
}

/** What this deployment is running: said plainly, so nobody has to guess what a shared voice note will do here. */
function RunningNow({ running }: { running: Running }) {
  return (
    <Card padded>
      <h3 className="text-caption font-semibold text-ink-mute">{LABELS.running}</h3>
      <ul className="mt-2 flex flex-col gap-2">
        {runningLines(running).map((line, index) => (
          <li key={index} className={MEASURE}>
            <Rich text={line} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BlockView({
  block,
  showcase,
  facts,
  running,
}: {
  block: Block;
  showcase: Showcase;
  facts: StoryFacts;
  running: Running;
}) {
  const fill = (text: string) => fillFacts(text, facts);
  switch (block.kind) {
    case "p":
      return (
        <p className={MEASURE}>
          <Rich text={fill(block.text)} />
        </p>
      );
    case "note":
      return (
        <Note>
          <Rich text={fill(block.text)} />
        </Note>
      );
    case "list": {
      const items = block.items.map((item, index) => (
        <li key={index} className="flex gap-3">
          {block.ordered ? (
            <span
              aria-hidden
              className="num mt-px flex size-6 shrink-0 items-center justify-center rounded-full border border-rule-strong bg-card text-caption font-semibold text-ink-soft"
            >
              {index + 1}
            </span>
          ) : (
            <span aria-hidden className="mt-[0.6em] size-1.5 shrink-0 rotate-45 bg-gold" />
          )}
          <span className="min-w-0">
            <Rich text={fill(item)} />
          </span>
        </li>
      ));
      const classes = `${MEASURE} flex flex-col gap-2.5`;
      return block.ordered ? <ol className={classes}>{items}</ol> : <ul className={classes}>{items}</ul>;
    }
    case "steps":
      return (
        <Card>
          <ol className="divide-y divide-rule">
            {block.items.map((step, index) => (
              // On a phone the text runs the full width under the numbered title; from 640 px up
              // it hangs beside the number.
              <li key={step.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-4">
                <span
                  aria-hidden
                  className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-pen text-caption font-semibold text-white"
                >
                  {index + 1}
                </span>
                <h3 className="self-center text-item font-semibold text-ink">{step.title}</h3>
                <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:col-span-1 sm:col-start-2">
                  <p className={MEASURE}>
                    <Rich text={fill(step.text)} />
                  </p>
                  <Files paths={step.code} />
                </div>
              </li>
            ))}
          </ol>
        </Card>
      );
    case "claims":
      return (
        <Card>
          <ul className="divide-y divide-rule">
            {block.items.map((item) => (
              <li key={item.claim} className="flex flex-col gap-2 p-4">
                <h3 className="text-item font-semibold text-ink">
                  <Rich text={fill(item.claim)} />
                </h3>
                <dl className="flex flex-col gap-2">
                  <div className="flex flex-col gap-1">
                    <dt>
                      <Label>{LABELS.inCode}</Label>
                    </dt>
                    <dd>
                      <Files paths={item.where} />
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <Label>{LABELS.check}</Label>
                    </dt>
                    <dd className={MEASURE}>
                      <Rich text={fill(item.check)} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </Card>
      );
    case "example": {
      const example = showcase.examples.find((candidate) => candidate.id === block.sampleId);
      return example ? <Example example={example} /> : null;
    }
    case "samples":
      return <Samples examples={showcase.examples} />;
    case "languages":
      return <Languages showcase={showcase} />;
    case "running":
      return <RunningNow running={running} />;
  }
}

export function StoryView({
  story,
  showcase,
  running,
}: {
  story: Story;
  showcase: Showcase;
  running: Running;
}) {
  const facts = factsOf(showcase);
  return (
    <article className="flex flex-col gap-12">
      <header className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <p className="text-caption font-semibold text-ink-mute">{story.kicker}</p>
          <p className="text-total font-bold text-balance text-ink">{story.tagline}</p>
        </div>
        <div className="flex flex-col gap-3 text-item text-ink-soft">
          {story.lead.map((paragraph, index) => (
            <p
              key={index}
              className={index === story.lead.length - 1 ? `${MEASURE} font-medium text-ink` : MEASURE}
            >
              <Rich text={fillFacts(paragraph, facts)} />
            </p>
          ))}
        </div>
        <ul className="flex flex-wrap gap-2">
          {story.facts.map((fact) => (
            <li key={fact}>
              <Chip>{fact}</Chip>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button href="/" size="lg" icon={ArrowRight}>
            {LABELS.openApp}
          </Button>
          <Button href={REPO_URL} variant="secondary" size="lg" icon={Code}>
            {LABELS.readSource}
          </Button>
        </div>
      </header>

      <figure className="flex flex-col gap-2">
        <div className="overflow-hidden rounded-card border border-rule shadow-card">
          <Image
            src="/about/flow.png"
            width={1686}
            height={1112}
            unoptimized
            priority
            sizes="(min-width: 1024px) 760px, 100vw"
            className="h-auto w-full"
            alt={LABELS.figureAlt}
          />
        </div>
        <figcaption className="text-caption text-ink-mute">{LABELS.figureCaption}</figcaption>
      </figure>

      <nav aria-labelledby="contents-title">
        <Card padded>
          <h2 id="contents-title" className="text-caption font-semibold text-ink-mute">
            {LABELS.contents}
          </h2>
          <ol className="mt-2 grid gap-x-6 sm:grid-cols-2">
            {story.sections.map((section, index) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="flex min-h-11 items-center gap-2.5 text-body font-medium text-pen hover:underline"
                >
                  <span aria-hidden className="num w-5 shrink-0 text-right text-caption text-ink-mute">
                    {index + 1}
                  </span>
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </Card>
      </nav>

      {story.sections.map((section) => (
        <section
          key={section.id}
          id={section.id}
          aria-labelledby={`${section.id}-title`}
          className="scroll-mt-24"
        >
          <h2
            id={`${section.id}-title`}
            className="flex items-center gap-2.5 text-title font-semibold text-ink"
          >
            <span aria-hidden className="size-2 shrink-0 rotate-45 bg-gold" />
            {section.title}
          </h2>
          <div className="mt-4 flex flex-col gap-4 text-body text-ink-soft">
            {section.blocks.map((block, index) => (
              <BlockView key={index} block={block} showcase={showcase} facts={facts} running={running} />
            ))}
          </div>
        </section>
      ))}

      <footer className="flex flex-col gap-3 border-t-[3px] border-double border-gold-soft pt-5 text-caption text-ink-mute">
        <p>{LABELS.builtFor}</p>
        <p className="flex flex-wrap gap-x-5 lg:gap-y-2">
          <Anchor standalone href="/">
            {LABELS.openApp}
          </Anchor>
          <Anchor standalone href={REPO_URL}>
            {LABELS.source}
          </Anchor>
          <Anchor standalone href={`${REPO_URL}/blob/main/README.md`}>
            {LABELS.readme}
          </Anchor>
          <Anchor standalone href={`${REPO_URL}/blob/main/docs/ARCHITECTURE.md`}>
            {LABELS.architecture}
          </Anchor>
          <Anchor standalone href="/llms.txt">
            {LABELS.llms}
          </Anchor>
        </p>
      </footer>
    </article>
  );
}
