"use client";

import { IndianRupee, Menu, ReceiptText, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { LinkPending } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n/index";

export type TabId = "orders" | "buyers" | "rates" | "more";

const TABS: { id: TabId; href: string; icon: LucideIcon; label: MessageKey }[] = [
  { id: "orders", href: "/", icon: ReceiptText, label: "nav.orders" },
  { id: "buyers", href: "/buyers", icon: Users, label: "nav.buyers" },
  { id: "rates", href: "/rates", icon: IndianRupee, label: "nav.rates" },
  { id: "more", href: "/more", icon: Menu, label: "nav.more" },
];

/**
 * Bottom tab bar for the four top-level screens. Screens inside the order flow and onboarding
 * do not render it: they have a back arrow and their own action bar (see docs/DESIGN.md).
 * Pass it to `AppShell` as `bottomBar`.
 */
export function TabBar({ active }: { active: TabId }) {
  const t = useT();
  return (
    <nav
      aria-label={t("nav.label")}
      className="border-rule bg-card sticky bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] lg:rounded-b-[13px]"
    >
      <ul className="grid grid-cols-4">
        {TABS.map((tab) => {
          const isActive = tab.id === active;
          const Icon = tab.icon;
          return (
            <li key={tab.id}>
              <Link
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                className={[
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2",
                  "text-caption transition-colors active:bg-pen-wash",
                  isActive ? "text-pen font-semibold" : "text-ink-mute font-medium",
                ].join(" ")}
              >
                {/* The open tab is marked like a ledger's page tab: a short ink bar on the top edge. */}
                {isActive ? (
                  <span aria-hidden="true" className="bg-pen absolute top-0 h-[3px] w-10 rounded-b-full" />
                ) : (
                  // A tapped tab takes the same mark while its screen is on the way.
                  <LinkPending edge="top" />
                )}
                <Icon aria-hidden="true" size={24} strokeWidth={isActive ? 2.25 : 1.75} />
                <span className="leading-snug">{t(tab.label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
