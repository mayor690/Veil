/** Draws a receipt onto a canvas and returns a PNG. Runs entirely on the device: nothing is uploaded. */
export type ReceiptImage = { title: string; amount?: string; subtitle?: string; rows: [string, string][]; footer?: string };

const W = 720;
const PAD = 48;

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) { out.push(line); line = word; } else line = test;
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

export async function renderReceipt(r: ReceiptImage): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const from = css.getPropertyValue("--hero-from").trim() || "#7a66ea";
  const to = css.getPropertyValue("--hero-to").trim() || "#4a3aa8";
  const rowsH = r.rows.length * 72;
  const H = 360 + rowsH + 150;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale; canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't make an image here.");
  ctx.scale(scale, scale);
  const font = (size: number, weight = 400) => { ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`; };

  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, from); g.addColorStop(1, to);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 300);

  ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
  font(26, 500); ctx.fillText(r.title, W / 2, 80);
  if (r.amount) { font(72, 500); ctx.fillText(r.amount, W / 2, 175); }
  if (r.subtitle) { ctx.globalAlpha = 0.85; font(24); ctx.fillText(r.subtitle, W / 2, 232); ctx.globalAlpha = 1; }

  let y = 360;
  ctx.textAlign = "left";
  for (const [label, value] of r.rows) {
    ctx.fillStyle = "#6b6676"; font(24); ctx.fillText(label, PAD, y);
    ctx.fillStyle = "#1c1a22"; font(26, 500); ctx.textAlign = "right";
    const lines = wrap(ctx, value, W - PAD * 2 - 180);
    lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, W - PAD, y + i * 30));
    ctx.textAlign = "left";
    ctx.strokeStyle = "#ece9f2"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(PAD, y + 34); ctx.lineTo(W - PAD, y + 34); ctx.stroke();
    y += 72;
  }
  ctx.textAlign = "center"; ctx.fillStyle = "#6b6676"; font(22);
  ctx.fillText(r.footer ?? "Sent privately with Veil", W / 2, H - 72);
  ctx.fillStyle = "#a39eb0"; font(20); ctx.fillText("Test money on BNB Chain Testnet. No real value.", W / 2, H - 36);

  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Couldn’t make the image."))), "image/png"));
}

/** Shares the image where the device supports it, otherwise downloads it. */
export async function saveReceipt(r: ReceiptImage, name = "veil-receipt"): Promise<"shared" | "saved"> {
  const blob = await renderReceipt(r);
  const file = new File([blob], `${name}.png`, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Veil receipt" }); return "shared"; } catch (e) { if ((e as Error).name === "AbortError") return "shared"; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `${name}.png`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "saved";
}
