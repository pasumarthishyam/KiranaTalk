import { cx } from "./cx";

export interface KolamProps {
  /** Width and height in px. */
  size?: number;
  /** Draw the line again and again (a loader). Off: the finished kolam, still. */
  drawing?: boolean;
  className?: string;
}

const VIEW = 100;
const CENTRE = VIEW / 2;
const PETAL = 40;
const POINTS = 120;

/**
 * One unbroken line through four petals: the four-petal rose curve r = cos 2θ, which is how the
 * simplest muggulu (kolam) is drawn round its dots without lifting the hand.
 */
const LINE = Array.from({ length: POINTS + 1 }, (_, index) => {
  const angle = (index / POINTS) * Math.PI * 2 + Math.PI / 4;
  const radius = PETAL * Math.cos(2 * angle);
  const x = CENTRE + radius * Math.cos(angle);
  const y = CENTRE + radius * Math.sin(angle);
  return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
}).join(" ");

/** The dots the line goes round: one inside each petal. */
const DOTS: readonly (readonly [number, number])[] = [
  [CENTRE + 24, CENTRE],
  [CENTRE - 24, CENTRE],
  [CENTRE, CENTRE + 24],
  [CENTRE, CENTRE - 24],
];

/**
 * A small kolam (muggu): gold dots and one ink line that draws itself round them. Used as the
 * "working" mark, in place of a spinner: it says "being written" in a way a shopkeeper has seen
 * on his own doorstep every morning. Pure SVG and CSS; decorative, so hidden from screen readers.
 */
export function Kolam({ size = 72, drawing = true, className }: KolamProps) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      fill="none"
      className={cx("shrink-0", className)}
    >
      {DOTS.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={3.2} className="fill-gold" />
      ))}
      <path
        d={LINE}
        className="stroke-pen-ring on-night:stroke-white/15"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={LINE}
        pathLength={1}
        strokeDasharray={1}
        className={cx("stroke-pen on-night:stroke-diya-glow", drawing && "motion-safe:animate-kolam")}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
