"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { parseRequestInput, type PayRequest } from "@/lib/share";
import { isSelf, SELF_REQUEST_MESSAGE } from "@/lib/veil/self";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Point the camera at a Veil payment QR (a request, or someone's wallet code). Nothing is sent until you review it on Send. */
export function ScanSheet({ self, onApply, onClose }: { self?: string; onApply: (r: PayRequest) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "blocked" | "unsupported">("starting");
  const [hint, setHint] = useState("");
  const apply = useRef(onApply);
  apply.current = onApply;

  useEffect(() => {
    let stream: MediaStream | undefined;
    let raf = 0;
    let stopped = false;
    let lastHint = 0;
    const canvas = document.createElement("canvas");

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) { setStatus("unsupported"); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch { setStatus("blocked"); return; }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      const el = video.current;
      if (!el) return;
      el.srcObject = stream;
      el.setAttribute("playsinline", "true");
      await el.play().catch(() => undefined);
      setStatus("scanning");

      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const native = Native ? new Native({ formats: ["qr_code"] }) : undefined;
      const jsQR = native ? undefined : (await import("jsqr")).default;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const tick = async () => {
        if (stopped) return;
        raf = window.setTimeout(tick, 150);
        if (el.readyState < 2 || !el.videoWidth) return;
        let text = "";
        try {
          if (native) {
            text = (await native.detect(el))[0]?.rawValue ?? "";
          } else if (jsQR && ctx) {
            const w = 480, h = Math.round((el.videoHeight / el.videoWidth) * w);
            canvas.width = w; canvas.height = h;
            ctx.drawImage(el, 0, 0, w, h);
            text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data ?? "";
          }
        } catch { return; }
        if (!text) return;
        const r = parseRequestInput(text);
        if (r && isSelf(r.to, self)) { if (Date.now() - lastHint > 2500) { lastHint = Date.now(); setHint(SELF_REQUEST_MESSAGE); } return; }
        if (r) { stopped = true; apply.current(r); return; }
        if (Date.now() - lastHint > 2500) { lastHint = Date.now(); setHint("That QR code isn’t a Veil payment or a wallet address."); }
      };
      void tick();
    }
    void start();
    return () => { stopped = true; window.clearTimeout(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [self]);

  return (
    <Sheet title="Scan to pay" subtitle="Hold the code inside the square." onClose={onClose}>
      <div className="space-y-4 pb-2">
        {(status === "starting" || status === "scanning") && (
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-3xl bg-black">
            <video ref={video} muted playsInline className="size-full object-cover" aria-label="Camera preview" />
            <div aria-hidden className="pointer-events-none absolute inset-[14%] rounded-3xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            {status === "starting" && <div className="absolute inset-0 grid place-items-center text-white"><Loader2 className="size-6 animate-spin" /></div>}
          </div>
        )}
        {status === "blocked" && <p role="alert" className="rounded-2xl bg-warning/10 p-4 text-sm leading-relaxed text-warning">Camera access is off. Allow it in your browser settings, or paste the link instead.</p>}
        {status === "unsupported" && <p role="alert" className="rounded-2xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">This browser can’t use the camera here. Paste the link instead.</p>}
        {hint && <p role="status" className="text-center text-xs text-warning">{hint}</p>}
        <p className="text-center text-xs leading-relaxed text-muted-foreground">Veil only reads the code on your phone. It fills in Send and you review everything before anything is sent.</p>
        <button type="button" className={button("ghost", "w-full")} onClick={onClose}>Paste a link instead</button>
      </div>
    </Sheet>
  );
}
