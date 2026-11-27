import { notFound } from "next/navigation";
import { KitGalleryPage } from "./kit-gallery";

/** Dev-only gallery of the Bill book kit. A production build answers 404. */
export default function KitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <KitGalleryPage />;
}
