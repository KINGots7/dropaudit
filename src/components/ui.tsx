import { useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { STATUS_LABELS } from "../lib/reconcile";
import type { Severity, Status } from "../lib/types";

export const SEVERITY_META: Record<
  Severity,
  {
    label: string;
    badge: string;
    border: string;
    text: string;
    dot: string;
    rowTint: string;
  }
> = {
  red: {
    label: "Anomaly",
    badge: "border-danger/40 bg-danger/10 text-red-400",
    border: "border-l-danger",
    text: "text-red-400",
    dot: "bg-danger",
    rowTint: "bg-red-500/[0.045]",
  },
  amber: {
    label: "Review",
    badge: "border-warn/40 bg-warn/10 text-amber-400",
    border: "border-l-warn",
    text: "text-amber-400",
    dot: "bg-warn",
    rowTint: "bg-amber-500/[0.04]",
  },
  green: {
    label: "Verified",
    badge: "border-ok/40 bg-ok/10 text-emerald-400",
    border: "border-l-ok",
    text: "text-emerald-400",
    dot: "bg-ok",
    rowTint: "",
  },
  info: {
    label: "Info",
    badge: "border-info/40 bg-info/10 text-cyan-300",
    border: "border-l-info",
    text: "text-cyan-300",
    dot: "bg-info",
    rowTint: "",
  },
};

export function truncateAddress(addr: string, head = 6, tail = 4): string {
  if (!addr) return "—";
  if (addr.length <= head + tail + 1) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function etherscanUrl(addr: string): string {
  return `https://etherscan.io/address/${addr}`;
}

export function CopyButton({
  text,
  title = "Copy",
  className = "",
  testId,
}: {
  text: string;
  title?: string;
  className?: string;
  testId?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={copied ? "Copied!" : title}
      aria-label={copied ? "Copied" : title}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard?.writeText(text).then(
          () => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          },
          () => undefined,
        );
      }}
      className={`inline-flex shrink-0 items-center justify-center rounded p-1 text-slate-500 transition hover:bg-edge/60 hover:text-slate-200 ${className}`}
    >
      {copied ? (
        <Check className="h-3 w-3 text-ok" aria-hidden />
      ) : (
        <Copy className="h-3 w-3" aria-hidden />
      )}
    </button>
  );
}

export function EtherscanLink({
  address,
  label,
  className = "",
}: {
  address: string;
  label?: string;
  className?: string;
}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return null;
  return (
    <a
      href={etherscanUrl(address)}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`View ${address} on Etherscan`}
      className={`inline-flex shrink-0 items-center gap-0.5 text-slate-500 transition hover:text-info ${className}`}
    >
      {label ? <span>{label}</span> : null}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}

export function StatusBadge({
  status,
  severity,
  label,
  compact = false,
}: {
  status: Status;
  severity: Severity;
  /** Override the generic status label (e.g. naming the real out-of-scope contract). */
  label?: string;
  compact?: boolean;
}) {
  const meta = SEVERITY_META[severity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium leading-none ${
        compact ? "px-2 py-1 text-[10.5px]" : "px-2.5 py-1 text-[11px]"
      } ${meta.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} aria-hidden />
      {label ?? STATUS_LABELS[status]}
    </span>
  );
}

export function SectionLabel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 ${className}`}
    >
      {children}
    </div>
  );
}
