import { ArrowLeft } from "lucide-react";
import Link from "next/link";

interface BackLinkProps {
  href: string;
  /** Accessible name, e.g. t("common.back"). */
  label: string;
}

/**
 * A header's back arrow. A real link to the parent screen, so it works on a fresh tab too; drawn
 * like the kit's ghost IconButton (48 px square).
 */
export function BackLink({ href, label }: BackLinkProps) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-control text-ink-soft transition-[background-color,color,scale] duration-150 ease-pen hover:bg-paper-deep active:scale-[0.96] active:bg-rule on-night:text-night-ink on-night:hover:bg-white/[0.08] on-night:active:bg-white/[0.12]"
    >
      <ArrowLeft size={22} strokeWidth={2.1} aria-hidden />
    </Link>
  );
}
