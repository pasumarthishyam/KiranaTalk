export type ShareResult = "shared" | "cancelled" | "downloaded";

/**
 * Browser only. Shares the bill PNG through the system share sheet (WhatsApp is one tap from
 * there) and falls back to a download.
 *
 * Call it directly from the click handler with a File prepared beforehand: `navigator.share`
 * needs the tap's user activation, which an earlier `await` would spend. So nothing here awaits
 * before `navigator.share` is called.
 */
export async function shareBill(file: File, title: string): Promise<ShareResult> {
  const canShareFiles =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (error) {
      const name = typeof error === "object" && error !== null && "name" in error ? error.name : null;
      if (name === "AbortError") return "cancelled";
      // NotAllowedError (activation lost), DataError and the rest: fall through to download.
    }
  }
  downloadFile(file);
  return "downloaded";
}

/** Saves the file through a temporary object URL. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Some browsers read the URL after click() returns; revoke a little later.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
