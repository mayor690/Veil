"use client";
import { AlertTriangle, CalendarClock, HelpCircle, Send, UserPlus } from "lucide-react";
import { button } from "@/components/ui/button";
import type { AssistantIntent } from "@/lib/veil/assistant";
import { shortAddress } from "@/lib/wallet";

export function AssistantPreview({
  intent,
  help,
  onConfirm,
  onCancel,
  onAddPayee,
}: {
  intent: AssistantIntent;
  help: string[];
  onConfirm: () => void;
  onCancel: () => void;
  onAddPayee: (seed: string) => void;
}) {
  if (intent.kind === "help") {
    return (
      <div className="space-y-3 p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <HelpCircle className="size-4 text-primary" />
          Commands
        </p>
        <ul className="space-y-1.5 font-mono text-xs text-muted-foreground">
          {help.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">You always sign. The assistant only fills forms and opens existing flows.</p>
        <button type="button" className={button("secondary", "w-full")} onClick={onCancel}>
          Close
        </button>
      </div>
    );
  }

  if (intent.kind === "unknown") {
    return (
      <div className="space-y-3 p-4">
        <p className="text-sm text-warning">{intent.message}</p>
        <button type="button" className={button("secondary", "w-full")} onClick={onCancel}>
          Dismiss
        </button>
      </div>
    );
  }

  if (intent.kind === "pending") {
    return (
      <PreviewShell
        icon={<AlertTriangle className="size-4 text-warning" />}
        title="Open pending approvals"
        body="Activity will filter to payments waiting for your approval."
        confirmLabel="Open Activity"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
  }

  if (intent.kind === "add_payee") {
    const blocked = !!intent.error;
    return (
      <PreviewShell
        icon={<UserPlus className="size-4 text-primary" />}
        title={blocked ? "Cannot add payee" : "Save payee"}
        body={
          blocked
            ? intent.error!
            : `${intent.name}${intent.handle ? ` · @${intent.handle}` : ""}\n${shortAddress(intent.address)}`
        }
        confirmLabel="Save"
        confirmDisabled={blocked}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
  }

  if (intent.kind === "run") {
    const r = intent.resolved;
    const blocked = !!intent.error || !r;
    return (
      <PreviewShell
        icon={<CalendarClock className="size-4 text-primary" />}
        title={blocked ? "Cannot run payroll" : `Run “${r!.name}”`}
        body={
          blocked
            ? intent.error!
            : `${r!.lines.length} payment${r!.lines.length === 1 ? "" : "s"} under policy #${r!.policyId}. You’ll confirm each one in your wallet.`
        }
        confirmLabel="Open pay run"
        confirmDisabled={blocked}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
  }

  if (intent.kind === "pay") {
    const blocked = !!intent.error || !intent.resolved;
    const r = intent.resolved;
    return (
      <div className="space-y-3 p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Send className="size-4 text-primary" />
          {blocked ? "Cannot pay yet" : "Confirm payout"}
        </p>
        {blocked ? (
          <p className="text-sm text-warning">{intent.error}</p>
        ) : (
          <dl className="grid gap-2 rounded-2xl border border-border bg-background/50 p-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">To</dt>
              <dd className="text-right font-medium">{r!.label}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Address</dt>
              <dd className="font-mono text-xs">{shortAddress(r!.address)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="tabular-nums">${Number(intent.amount).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Policy</dt>
              <dd>{r!.policy?.label ?? "—"}</dd>
            </div>
          </dl>
        )}
        <p className="text-xs text-muted-foreground">Opens Payouts with these fields filled. You sign the encrypted pay transaction there.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          {intent.needPayee && (
            <button
              type="button"
              className={button("secondary", "flex-1")}
              onClick={() => onAddPayee(`add payee ${intent.needPayee!.query} `)}
            >
              Add payee
            </button>
          )}
          <button type="button" className={button("ghost", "flex-1")} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={button("primary", "flex-1")} disabled={blocked} onClick={onConfirm}>
            Continue
          </button>
        </div>
      </div>
    );
  }

  return null;
}

function PreviewShell({
  icon,
  title,
  body,
  confirmLabel,
  confirmDisabled,
  onConfirm,
  onCancel,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  confirmLabel: string;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-3 p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        {icon}
        {title}
      </p>
      <p className="whitespace-pre-line text-sm text-muted-foreground">{body}</p>
      <div className="flex gap-2">
        <button type="button" className={button("ghost", "flex-1")} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={button("primary", "flex-1")} disabled={confirmDisabled} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
