import type { BillModel } from "./bill-model";
import { drawBill } from "./draw-bill";
import { billFontStack, loadBillFonts, type BillFontFamilies } from "./fonts";
import { layoutBill, type BillLayout } from "./layout";

/** "KT-0042" -> "KT-0042.png" (anything unsafe in a file name becomes "-"). */
export function billFileName(billNo: string): string {
  const safe = billNo.trim().replace(/[^\w.-]+/g, "-") || "bill";
  return `${safe}.png`;
}

export interface RenderedBill {
  blob: Blob;
  layout: BillLayout;
}

/**
 * Browser only. Draws the bill and returns a PNG. The export scale is fixed (default 1, so the
 * PNG is exactly 1080 px wide) and never follows devicePixelRatio, so every phone sends the
 * same image.
 */
export async function renderBillPng(
  model: BillModel,
  families: BillFontFamilies,
  opts?: { scale?: number },
): Promise<Blob> {
  return (await renderBill(model, families, opts)).blob;
}

/** Same as `renderBillPng`, also returning the layout (its height sizes the preview). */
export async function renderBill(
  model: BillModel,
  families: BillFontFamilies,
  opts?: { scale?: number },
): Promise<RenderedBill> {
  const scale = opts?.scale ?? 1;
  await loadBillFonts(families);

  const canvas = document.createElement("canvas");
  const measuring = canvas.getContext("2d");
  if (!measuring) throw new Error("Canvas 2D is not available");
  const measure = (text: string, font: string) => {
    measuring.font = font;
    return measuring.measureText(text).width;
  };
  const layout = layoutBill(model, measure, { stack: billFontStack(families) });

  // Resizing resets the context state; drawBill sets everything it needs per command.
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.ceil(layout.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawBill(ctx, layout);

  return { blob: await canvasToPng(canvas), layout };
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const fallback = () => {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL("image/png")));
      } catch (error) {
        reject(error instanceof Error ? error : new Error("Could not export the bill image"));
      }
    };
    if (typeof canvas.toBlob !== "function") {
      fallback();
      return;
    }
    canvas.toBlob((blob) => (blob ? resolve(blob) : fallback()), "image/png");
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header = "", base64 = ""] = dataUrl.split(",");
  const type = /data:([^;]+)/.exec(header)?.[1] ?? "image/png";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}
