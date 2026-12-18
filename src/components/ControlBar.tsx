import { ArrowRight, CheckCircle2, ExternalLink, Info, Layers, AlertTriangle } from "lucide-react";
import type { AuditKind, Mode, PresetLink } from "../lib/types";
import { truncateAddress } from "./ui";

export function ControlBar({
  mode,
  auditKind,
  scopedAvailable,
  selectedContracts,
  contractLabels,
  secondaryAvailable,
  secondaryEnabled,
  secondaryLabel,
  falseAlarmsResolved,
  redCount,
  links,
  scopeNoun,
  outOfScopeLabel,
  walletNoun = "wallets",
  onModeChange,
  onSecondaryToggle,
}: {
  mode: Mode;
  auditKind: AuditKind;
  scopedAvailable: string[];
  selectedContracts: string[];
  contractLabels: Record<string, string>;
  secondaryAvailable: boolean;
  secondaryEnabled: boolean;
  secondaryLabel: string;
  falseAlarmsResolved: number;
  redCount: number;
  links?: PresetLink[];
  scopeNoun: string;
  /** Real label of the out-of-scope contract(s), when known. */
  outOfScopeLabel?: string | null;
  /** Noun for the audited accounts in the banner ("Safes" or "wallets"). */
  walletNoun?: string;
  onModeChange: (mode: Mode) => void;
  onSecondaryToggle: (enabled: boolean) => void;
}) {
  const selectedLower = new Set(selectedContracts.map((c) => c.toLowerCase()));
  const canScope = scopedAvailable.length > 0;
  const merkle = auditKind === "merkle_snapshot";

  return (
    <section className="panel overflow-hidden" data-testid="control-bar">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Reconciliation Mode
          </div>
          <div
            className="mt-1.5 inline-flex rounded-lg border border-edge bg-ink/70 p-1"
            role="group"
            aria-label="Reconciliation mode"
          >
            <button
              type="button"
              data-testid="mode-unscoped"
              aria-pressed={mode === "unscoped"}
              onClick={() => onModeChange("unscoped")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === "unscoped"
                  ? "bg-red-500/15 text-red-300 shadow-[0_0_0_1px_rgba(239,68,68,0.25)]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Unscoped
              <span className="hidden text-[10px] font-normal opacity-70 sm:inline">
                all contracts
              </span>
            </button>
            <button
              type="button"
              data-testid="mode-scoped"
              aria-pressed={mode === "scoped"}
              disabled={!canScope}
              title={
                canScope
                  ? "Only count transfers from the scoped distributor contracts"
                  : "Load claims with a contract column to enable contract scoping"
              }
              onClick={() => onModeChange("scoped")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                mode === "scoped"
                  ? "bg-ok/15 text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.28)]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden />
              Contract-Scoped
            </button>
          </div>
        </div>

        {canScope && (
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Scoped Contracts
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {scopedAvailable.map((contract) => {
                const key = contract.toLowerCase();
                const selected = selectedLower.has(key);
                return (
                  <span
                    key={key}
                    title={contract}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${
                      selected
                        ? "border-ok/35 bg-ok/10 text-emerald-200"
                        : "border-edge bg-ink/60 text-slate-500"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${selected ? "bg-ok" : "bg-slate-600"}`}
                      aria-hidden
                    />
                    <span className="font-medium">
                      {contractLabels[key] ?? "Distributor"}
                    </span>
                    <span className="mono text-[10.5px] opacity-70">
                      {truncateAddress(contract, 6, 4)}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
          {merkle && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-info/30 bg-info/10 px-2 py-1 text-[11px] font-medium text-cyan-200">
              Merkle snapshot · Keccak-256 proofs verified locally
            </span>
          )}
          {secondaryAvailable && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-edge bg-ink/60 px-2.5 py-1.5 text-[11.5px] text-slate-300 transition hover:border-edge-2">
              <input
                type="checkbox"
                data-testid="secondary-toggle"
                checked={secondaryEnabled}
                onChange={(e) => onSecondaryToggle(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              {secondaryLabel}
            </label>
          )}
        </div>
      </div>

      {mode === "scoped" && canScope && falseAlarmsResolved > 0 && (
        <div
          data-testid="scoped-callout"
          className="flex flex-wrap items-start gap-3 border-t border-ok/25 bg-gradient-to-r from-ok/[0.12] via-info/[0.07] to-transparent px-4 py-3"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-emerald-200">
              {falseAlarmsResolved} false alarm{falseAlarmsResolved === 1 ? "" : "s"} resolved —{" "}
              {redCount === 0
                ? `0 true anomalies in scoped ${scopeNoun}`
                : `${redCount} true anomal${redCount === 1 ? "y" : "ies"} remaining in scoped ${scopeNoun}`}
            </div>
            <div className="mt-0.5 text-[11.5px] leading-relaxed text-slate-400">
              {outOfScopeLabel ? (
                <>
                  These {walletNoun} also received from the {outOfScopeLabel} — those
                  out-of-scope transfers are separated out; only selected distributor contracts
                  count toward each wallet’s claim.
                </>
              ) : (
                <>
                  Transfers from out-of-scope contracts are separated into “Other Contract /
                  Allocation Group”; only selected distributor contracts count toward each
                  wallet’s claim.
                </>
              )}
            </div>
            {links && links.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1" data-testid="attribution-links">
                {links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-200"
                  >
                    {l.label}
                    <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {mode === "unscoped" && canScope && redCount > 0 && (
        <div
          data-testid="unscoped-hint"
          className="flex flex-wrap items-center gap-3 border-t border-warn/20 bg-warn/[0.06] px-4 py-2.5"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-warn" aria-hidden />
          <div className="min-w-0 flex-1 text-[12px] text-amber-100/90">
            <span className="font-semibold text-amber-300">
              {redCount} wallet{redCount === 1 ? "" : "s"} exceed allocation
            </span>{" "}
            when transfers from every contract are summed —{" "}
            {outOfScopeLabel
              ? `${outOfScopeLabel} transfers may be inflating the raw totals.`
              : "out-of-scope contracts may be inflating the raw totals."}
          </div>
          <button
            type="button"
            data-testid="switch-to-scoped"
            onClick={() => onModeChange("scoped")}
            className="inline-flex items-center gap-1.5 rounded-md rounded-lg border border-ok/40 bg-ok/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-emerald-200 transition hover:bg-ok/20"
          >
            Switch to Contract-Scoped
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      )}

      {mode === "scoped" && canScope && falseAlarmsResolved === 0 && (
        <div className="flex items-center gap-2 border-t border-edge/70 px-4 py-2 text-[11.5px] text-slate-400">
          <Info className="h-3.5 w-3.5 shrink-0 text-info" aria-hidden />
          Contract-Scoped mode active — only transfers from the selected contract
          {selectedContracts.length === 1 ? "" : "s"} count toward each wallet’s claim.
        </div>
      )}
    </section>
  );
}
