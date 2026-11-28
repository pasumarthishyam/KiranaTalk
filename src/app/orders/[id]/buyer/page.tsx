import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface BuyerPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The old "Whose order?" screen. The buyer is now chosen on the draft itself, so links to this
 * page (a bookmark, an installed app's history) land on the draft.
 */
export default async function BuyerPage({ params }: BuyerPageProps) {
  const { id } = await params;
  redirect(`/orders/${encodeURIComponent(id)}`);
}
