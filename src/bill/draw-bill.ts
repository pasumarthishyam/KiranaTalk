import type { BillLayout, LineCommand, RectCommand, TextCommand } from "./layout";

/**
 * Executes a bill layout on a 2D context. Uses only the context API (no DOM), so a server-side
 * canvas context works too. The caller sizes the canvas and sets any export scale first.
 */
export function drawBill(ctx: CanvasRenderingContext2D, layout: BillLayout): void {
  ctx.save();
  for (const command of layout.commands) {
    switch (command.kind) {
      case "rect":
        drawRect(ctx, command);
        break;
      case "line":
        drawLine(ctx, command);
        break;
      case "text":
        drawText(ctx, command);
        break;
    }
  }
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, command: TextCommand): void {
  // Set every time: resizing a canvas resets its state, and fonts differ per command.
  ctx.font = command.font;
  ctx.fillStyle = command.colour;
  ctx.textAlign = command.align;
  ctx.textBaseline = "alphabetic";
  ctx.direction = "ltr";
  // Letter spacing breaks Indic shaping; make sure nothing upstream left it on.
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  // Whole strings only: the browser shapes conjuncts and picks a face per glyph from the stack.
  ctx.fillText(command.text, command.x, command.y);
}

function drawLine(ctx: CanvasRenderingContext2D, command: LineCommand): void {
  ctx.beginPath();
  ctx.strokeStyle = command.colour;
  ctx.lineWidth = command.lineWidth;
  ctx.lineCap = "butt";
  ctx.moveTo(command.x1, command.y1);
  ctx.lineTo(command.x2, command.y2);
  ctx.stroke();
}

function drawRect(ctx: CanvasRenderingContext2D, command: RectCommand): void {
  const { x, y, width, height } = command;
  const r = Math.max(0, Math.min(command.radius, width / 2, height / 2));
  ctx.beginPath();
  if (r === 0) {
    ctx.rect(x, y, width, height);
  } else {
    // arcTo rather than roundRect, which older and server canvases lack.
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
  if (command.fill) {
    ctx.fillStyle = command.colour;
    ctx.fill();
  } else {
    ctx.strokeStyle = command.colour;
    ctx.lineWidth = command.lineWidth;
    ctx.stroke();
  }
}
