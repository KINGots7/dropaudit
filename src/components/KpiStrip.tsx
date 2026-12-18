import { useState } from "react";
import { Check, Fingerprint, ShieldCheck } from "lucide-react";
import { formatScaled } from "../lib/decimals";
import type { AuditKind, AuditSummary, InputHashes, Mode } from "../lib/types";

function KpiCard({
  label,
  value,
  sub,
  tone = "default",
  title,
  testId,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "red" | "green" | "cyan" | "amber";
  title?: string;
  testId?: string;
}) {
  const toneClass =
    tone === "red"
      ? "text-red-400"
      : tone === "green"
        ? "text-emerald-400"
        : tone === "cyan"
          ? "text-cyan-300"
          : tone === "amber"
            ? "text-amber-400"
            : "text-slate-100";
  return (
    <div
      data-testid={testId}
      title={title}
      className="panel min-w-0 px-3.5 py-2.5"
    >
      <div className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
        {label}
      </div>
      <div
        className={`mono mt-1 truncate text-[17px] font-semibold leading-tight ${toneClass}`}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-[10.5px] text-slate-500">{sub}</div>}
    </div>
  );
}

function HashChip({
  label,
  hash,
  testId,
}: {
  label: string;
  hash: string | null;
  testId: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-testid={testId}
      disabled={!hash}
      title={hash ? `${hash}\nClick to copy full SHA-256` : "Hashing…"}
      onClick={() => {
        if (!hash) return;
        void navigator.clipboard?.writeText(hash).then(
          () => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1400);
          },
          () => undefined,
        );
      }}
      className="group inline-flex items-center gap-1.5 rounded-md border border-edge bg-ink/60 px-2 py-1 text-[10.5px] text-slate-400 transition hover:border-edge-2 hover:text-slate-200"
    >
      <span className="font-medium text-slate-500">{label}</span>
      <span className="mono text-slate-300">
        {hash ? `${hash.slice(0, 12)}…` : "hashing…"}
      </span>
      {copied ? (
        <Check className="h-3 w-3 text-ok" aria-hidden />
      ) : (
        <Fingerprint className="h-3 w-3 opacity-50 group-hover:opacity-100" aria-hidden />
      )}
    </button>
  );
}

export function KpiStrip({
  summary,
  mode,
  auditKind,
  hashes,
  outOfScopeLabel,
}: {
  summary: AuditSummary;
  mode: Mode;
  auditKind: AuditKind;
  hashes: InputHashes | null;
  /** Real label of the out-of-scope contract(s), when known. */
  outOfScopeLabel?: string | null;
}) {
  const s = summary;
  const merkle = auditKind === "merkle_snapshot";
  const claimedTotal = mode === "scoped" ? s.scopedClaimedTotal : s.unscopedClaimedTotal;

  return (
    <section className="space-y-2">
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          testId="kpi-published"
          label="Published Total"
          value={formatScaled(s.publishedTotal, 2)}
          sub={
            s.secondaryTotal > 0n
              ? `${s.rowCount} wallets · +${formatScaled(s.secondaryTotal, 2)} secondary`
              : `${s.rowCount} wallets`
          }
          title={formatScaled(s.publishedTotal, 18)}
        />
        <KpiCard
          testId="kpi-claimed"
          label={
            merkle
              ? "Claimable Total"
              : mode === "scoped"
                ? "Scoped Claimed"
                : "Unscoped Claimed"
          }
          value={formatScaled(claimedTotal, 2)}
          sub={
            merkle
              ? `${s.rowCount} Merkle leaves`
              : mode === "scoped"
                ? "selected contracts only"
                : "all contracts summed"
          }
          title={formatScaled(claimedTotal, 18)}
        />
        <KpiCard
          testId="kpi-out-of-scope"
          label="Out-of-Scope Total"
          value={formatScaled(s.otherContractTotal, 2)}
          sub={
            merkle
              ? "no contract attribution"
              : (outOfScopeLabel ?? "out-of-scope transfers")
          }
          tone={s.otherContractTotal > 0n ? "cyan" : "default"}
          title={formatScaled(s.otherContractTotal, 18)}
        />
        <KpiCard
          testId="kpi-false-alarms"
          label="False Alarms Resolved"
          value={String(s.falseAlarmsResolved)}
          sub="unscoped → scoped"
          tone={s.falseAlarmsResolved > 0 ? "green" : "default"}
        />
        <KpiCard
          testId="kpi-anomalies"
          label="True Anomalies"
          value={String(s.trueAnomaliesCount)}
          sub={s.amberCount > 0 ? `${s.amberCount} amber to review` : "red-severity rows"}
          tone={s.trueAnomaliesCount > 0 ? "red" : "green"}
        />
        {merkle ? (
          <KpiCard
            testId="kpi-coverage"
            label="Merkle Proofs Verified"
            value={`${s.merkleVerifiedCount}/${s.rowCount}`}
            sub={`${s.merkleFailedCount} failed · ${s.coveragePct} coverage`}
            tone={s.merkleFailedCount > 0 ? "red" : "green"}
          />
        ) : (
          <KpiCard
            testId="kpi-coverage"
            label="Coverage"
            value={s.coveragePct}
            sub={`${s.greenCount} verified · ${s.unclaimedCount} unclaimed`}
            tone={s.coveragePct === "100.0%" ? "green" : "default"}
          />
        )}
      </div>

      <div
        className="flex flex-wrap items-center gap-2 rounded-lg border border-edge/70 bg-panel/60 px-3 py-2"
        data-testid="fingerprint-bar"
      >
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-500" aria-hidden />
          SHA-256 input fingerprints
        </span>
        <HashChip label="published" hash={hashes?.published ?? null} testId="fingerprint-published" />
        <HashChip label="claims" hash={hashes?.claims ?? null} testId="fingerprint-claims" />
        {hashes?.secondary ? (
          <HashChip
            label="secondary"
            hash={hashes.secondary}
            testId="fingerprint-secondary"
          />
        ) : null}
        <span className="ml-auto hidden text-[10.5px] text-slate-600 lg:inline">
          deterministic · click any fingerprint to copy the full hash
        </span>
      </div>
    </section>
  );
}
