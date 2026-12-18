import { Fragment, useMemo, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { formatScaled } from "../lib/decimals";
import { computeProofRoot, standardLeafHash, uniswapLeafHash } from "../lib/merkle";
import { outOfScopeLabel, rowStatusLabel, STATUS_LABELS } from "../lib/reconcile";
import type {
  AuditKind,
  AuditResult,
  Mode,
  ParsedAllocationRow,
  ParsedClaimRow,
  ReconciliationRow,
  WalletNote,
} from "../lib/types";
import {
  CopyButton,
  EtherscanLink,
  SEVERITY_META,
  StatusBadge,
  truncateAddress,
} from "./ui";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Render a wallet note, turning each `(0x…short…)` marker into an Etherscan tx link. */
function WalletNoteText({ note }: { note: WalletNote }) {
  const links = note.links ?? [];
  if (links.length === 0) return <>{note.text}</>;
  const pattern = new RegExp(
    `\\((${links.map((l) => escapeRegExp(l.short)).join("|")})\\)`,
    "g",
  );
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(note.text)) !== null) {
    if (match.index > last) parts.push(note.text.slice(last, match.index));
    const short = match[1];
    const link = links.find((l) => l.short === short);
    if (link) {
      parts.push(
        <Fragment key={`${link.url}-${match.index}`}>
          (
          <a
            href={link.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={`View transaction ${short} on Etherscan`}
            className="mono text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-200"
          >
            {short}
          </a>
          )
        </Fragment>,
      );
    } else {
      parts.push(match[0]);
    }
    last = match.index + match[0].length;
  }
  if (last < note.text.length) parts.push(note.text.slice(last));
  return <>{parts}</>;
}

function groupBy<T extends { address: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.address);
    if (list) list.push(row);
    else map.set(row.address, [row]);
  }
  return map;
}

function AmountLine({
  label,
  value,
  tone = "default",
  mono = true,
}: {
  label: string;
  value: string;
  tone?: "default" | "red" | "green" | "cyan" | "amber";
  mono?: boolean;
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
            : "text-slate-200";
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-edge/50 py-1.5 last:border-b-0">
      <span className="text-[11px] text-slate-500">{label}</span>
      <span className={`${mono ? "mono" : ""} text-[11.5px] ${toneClass} text-right`}>
        {value}
      </span>
    </div>
  );
}

function Inspector({
  row,
  mode,
  auditKind,
  publishedByAddress,
  claimsByAddress,
  note,
  onVerifyRow,
}: {
  row: ReconciliationRow;
  mode: Mode;
  auditKind: AuditKind;
  publishedByAddress: Map<string, ParsedAllocationRow[]>;
  claimsByAddress: Map<string, ParsedClaimRow[]>;
  note?: WalletNote;
  onVerifyRow?: (row: ReconciliationRow) => void;
}) {
  const meta = SEVERITY_META[row.severity];
  const merkle = auditKind === "merkle_snapshot";
  const isScopedView = mode === "scoped";
  const outLabel = outOfScopeLabel(row.contracts);

  const leafHash = useMemo(() => {
    if (!row.merkleFormat || !row.merkleRoot) return null;
    try {
      const account = row.checksum || row.address;
      return row.merkleFormat === "uniswap"
        ? uniswapLeafHash({
            index: row.merkleIndex ?? 0,
            account,
            amount: row.unscopedClaimed,
          })
        : standardLeafHash({ account, amount: row.unscopedClaimed });
    } catch {
      return null;
    }
  }, [row]);

  const computedRoot = useMemo(() => {
    if (!leafHash) return null;
    return computeProofRoot(leafHash, row.merkleProof ?? []);
  }, [leafHash, row.merkleProof]);

  const pubRows = publishedByAddress.get(row.address) ?? [];
  const claimRows = claimsByAddress.get(row.address) ?? [];
  const showTrace = row.publishedRows.length > 1 || row.claimRows.length > 1;

  return (
    <div className={`border-l-2 ${meta.border} bg-ink/60 px-4 py-4`}>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          {note && (
            <div
              data-testid={`wallet-note-${row.address}`}
              className="rounded-lg border border-info/35 bg-info/[0.07] px-3.5 py-3"
            >
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-300">
                <Info className="h-3 w-3 shrink-0" aria-hidden />
                Forum multiple transparency
              </div>
              <p className="text-[11.5px] leading-relaxed text-cyan-100/90">
                <WalletNoteText note={note} />
              </p>
            </div>
          )}
          <div className="rounded-lg border border-edge bg-panel/80 px-3.5 py-3">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Exact 18-decimal amounts
            </div>
            <AmountLine label="Published allocation" value={formatScaled(row.publishedAmount, 18)} />
            {merkle ? (
              <>
                {row.secondaryAmount > 0n && (
                  <AmountLine
                    label="Secondary allocation"
                    value={formatScaled(row.secondaryAmount, 18)}
                  />
                )}
                <AmountLine
                  label="Claimable Merkle leaf amount"
                  value={formatScaled(row.unscopedClaimed, 18)}
                />
              </>
            ) : (
              <>
                {(row.secondaryAmount > 0n || !isScopedView) && (
                  <AmountLine
                    label="Secondary allocation"
                    value={
                      row.secondaryAmount > 0n ? formatScaled(row.secondaryAmount, 18) : "—"
                    }
                  />
                )}
                <AmountLine
                  label="Scoped claimed (in-scope contracts)"
                  value={formatScaled(row.scopedClaimed, 18)}
                  tone={isScopedView ? "green" : "default"}
                />
                <AmountLine
                  label={`Out-of-scope claimed${outLabel ? ` (${outLabel})` : ""}`}
                  value={
                    row.otherContractTotal > 0n ? formatScaled(row.otherContractTotal, 18) : "—"
                  }
                  tone={row.otherContractTotal > 0n ? "cyan" : "default"}
                />
                <AmountLine
                  label="Unscoped claimed (all contracts)"
                  value={formatScaled(row.unscopedClaimed, 18)}
                />
              </>
            )}
            <AmountLine
              label="Delta vs published"
              value={formatScaled(row.delta, 18, true)}
              tone={row.delta > 0n ? "red" : row.delta < 0n ? "amber" : "green"}
            />
            <AmountLine label="Delta %" value={row.deltaPct} />
            {row.multiple && (
              <AmountLine label="Multiple" value={row.multiple} tone="red" />
            )}
          </div>

          <div className="rounded-lg border border-edge bg-panel/80 px-3.5 py-3">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Why this verdict
              </span>
              <StatusBadge
                status={row.status}
                severity={row.severity}
                label={rowStatusLabel(row.status, row.contracts)}
                compact
              />
            </div>
            <p className="text-[12px] leading-relaxed text-slate-300">{row.explanation}</p>
            <div className="mono mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-slate-500">
              <span>
                Published rows:{" "}
                <span className="text-slate-400">
                  {row.publishedRows.length > 0 ? row.publishedRows.map((n) => `#${n}`).join(", ") : "—"}
                </span>
              </span>
              <span>
                Claim rows:{" "}
                <span className="text-slate-400">
                  {row.claimRows.length > 0 ? row.claimRows.map((n) => `#${n}`).join(", ") : "—"}
                </span>
              </span>
              <span>
                Source address:{" "}
                <span className="text-slate-400">{row.checksum || row.address}</span>
              </span>
            </div>
          </div>

          {showTrace && (
            <div className="rounded-lg border border-edge bg-panel/80 px-3.5 py-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Row traceability &amp; individual amounts
              </div>
              {row.publishedRows.length > 1 && (
                <div className="mb-2">
                  <div className="mb-1 text-[10.5px] font-medium text-amber-400">
                    {row.publishedRows.length}× in published list
                  </div>
                  <div className="space-y-1">
                    {pubRows.map((p) => (
                      <div
                        key={`p-${p.rowNumber}`}
                        className="mono flex items-center justify-between gap-3 rounded border border-edge/60 bg-ink/50 px-2 py-1 text-[10.5px]"
                      >
                        <span className="text-slate-500">row #{p.rowNumber}</span>
                        <span className="text-slate-300">{formatScaled(p.amount, 18)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {row.claimRows.length > 1 && (
                <div>
                  <div className="mb-1 text-[10.5px] font-medium text-cyan-300">
                    {row.claimRows.length} claim rows
                    {row.status === "duplicate_address" ? " (duplicate)" : " (multi-contract)"}
                  </div>
                  <div className="space-y-1">
                    {claimRows.map((c) => (
                      <div
                        key={`c-${c.rowNumber}`}
                        className="mono flex flex-wrap items-center justify-between gap-2 rounded border border-edge/60 bg-ink/50 px-2 py-1 text-[10.5px]"
                      >
                        <span className="text-slate-500">
                          row #{c.rowNumber}
                          {c.contract ? ` · ${truncateAddress(c.contract, 6, 4)}` : ""}
                        </span>
                        <span className="text-slate-300">{formatScaled(c.amount, 18)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {!merkle && (
          <div className="rounded-lg border border-edge bg-panel/80 px-3.5 py-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Per-contract transfer breakdown
            </div>
            {row.contracts.length === 0 ? (
              <p className="text-[11.5px] text-slate-500">
                No contract attribution in this dataset.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[9.5px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="pb-1.5 pr-2 font-medium">Contract</th>
                      <th className="pb-1.5 pr-2 font-medium">Label</th>
                      <th className="pb-1.5 pr-2 font-medium">Scope</th>
                      <th className="pb-1.5 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-edge/50">
                    {row.contracts.map((c) => (
                      <tr key={c.contract}>
                        <td className="py-1.5 pr-2">
                          <span className="inline-flex items-center gap-1">
                            <span className="mono text-slate-300" title={c.contract}>
                              {/^0x[0-9a-f]{40}$/.test(c.contract)
                                ? truncateAddress(c.contractChecksum || c.contract, 6, 4)
                                : c.contract}
                            </span>
                            {/^0x[0-9a-f]{40}$/.test(c.contract) && (
                              <>
                                <CopyButton text={c.contractChecksum || c.contract} testId={`copy-contract-${c.contract}`} />
                                <EtherscanLink address={c.contractChecksum || c.contract} />
                              </>
                            )}
                          </span>
                        </td>
                        <td className="max-w-[150px] truncate py-1.5 pr-2 text-slate-300" title={c.label}>
                          {c.label}
                        </td>
                        <td className="py-1.5 pr-2">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[9.5px] font-medium ${
                              c.isScoped
                                ? "border-ok/40 bg-ok/10 text-emerald-300"
                                : "border-info/40 bg-info/10 text-cyan-300"
                            }`}
                          >
                            {c.isScoped ? "In-scope" : "Out-of-scope"}
                          </span>
                        </td>
                        <td className="mono whitespace-nowrap py-1.5 text-right text-slate-200">
                          {formatScaled(c.claimed, 18)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}

          {merkle && row.merkleRoot && (
            <div className="rounded-lg border border-edge bg-panel/80 px-3.5 py-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Merkle proof details
                </span>
                <div className="flex items-center gap-2">
                  {row.merkleVerified ? (
                    <span className="inline-flex items-center gap-1 rounded border border-ok/40 bg-ok/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden /> PASS
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded border border-danger/40 bg-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                      <XCircle className="h-3 w-3" aria-hidden /> FAIL
                    </span>
                  )}
                  {onVerifyRow && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onVerifyRow(row);
                      }}
                      className="rounded border border-edge px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-info/50 hover:text-cyan-300"
                    >
                      Open in verifier
                    </button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5 text-[10.5px]">
                <div className="flex items-baseline gap-2">
                  <span className="w-20 shrink-0 text-slate-500">Format</span>
                  <span className="mono text-slate-300">
                    {row.merkleFormat === "uniswap"
                      ? "Uniswap Merkle Distributor (packed)"
                      : "OpenZeppelin StandardMerkleTree (standard-v1)"}
                  </span>
                </div>
                {row.merkleIndex !== null && row.merkleIndex !== undefined && (
                  <div className="flex items-baseline gap-2">
                    <span className="w-20 shrink-0 text-slate-500">Leaf index</span>
                    <span className="mono text-slate-300">{row.merkleIndex}</span>
                  </div>
                )}
                <div className="flex items-baseline gap-2">
                  <span className="w-20 shrink-0 text-slate-500">Proof nodes</span>
                  <span className="mono text-slate-300">{row.merkleProof?.length ?? row.proofLength ?? 0}</span>
                </div>
                <div>
                  <div className="text-slate-500">Expected root</div>
                  <div className="mono mt-0.5 flex items-start gap-1 break-all text-slate-300">
                    <span>{row.merkleRoot}</span>
                    <CopyButton text={row.merkleRoot} />
                  </div>
                </div>
                {leafHash && (
                  <div>
                    <div className="text-slate-500">Computed leaf hash</div>
                    <div className="mono mt-0.5 break-all text-slate-300">{leafHash}</div>
                  </div>
                )}
                {computedRoot && (
                  <div>
                    <div className="text-slate-500">Computed root</div>
                    <div className="mono mt-0.5 break-all text-slate-300">{computedRoot}</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {merkle && !row.merkleRoot && (
            <div className="rounded-lg border border-edge bg-panel/80 px-3.5 py-3 text-[11.5px] text-slate-500">
              <ShieldAlert className="mr-1.5 inline h-3.5 w-3.5" aria-hidden />
              No Merkle claim entry for this wallet in the distributor.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function DiffTable({
  result,
  mode,
  auditKind,
  rows,
  publishedRows,
  claimRows,
  walletNotes,
  onVerifyRow,
}: {
  result: AuditResult;
  mode: Mode;
  auditKind: AuditKind;
  rows: ReconciliationRow[];
  publishedRows: ParsedAllocationRow[];
  claimRows: ParsedClaimRow[];
  walletNotes?: Record<string, WalletNote>;
  onVerifyRow?: (row: ReconciliationRow) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const merkle = auditKind === "merkle_snapshot";

  const publishedByAddress = useMemo(() => groupBy(publishedRows), [publishedRows]);
  const claimsByAddress = useMemo(() => groupBy(claimRows), [claimRows]);

  return (
    <section className="panel overflow-hidden" data-testid="diff-table">
      <div className="flex items-center justify-between border-b border-edge px-4 py-2.5">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-300">
            Reconciliation Rows
          </h2>
          <span className="mono text-[10.5px] text-slate-500">
            {result.summary.rowCount} wallets
          </span>
        </div>
        <span className="hidden text-[10.5px] text-slate-500 sm:inline">
          Click any row to inspect exact amounts, contracts &amp; proofs
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-edge bg-panel-2/70 text-[9.5px] uppercase tracking-[0.1em] text-slate-500">
              <th className="px-4 py-2.5 font-semibold">Address</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 text-right font-semibold">Published</th>
              <th className="px-3 py-2.5 text-right font-semibold">
                {merkle ? "Claimable" : "Claimed"}
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">Delta / Multiple</th>
              <th className="px-4 py-2.5 font-semibold">
                {merkle ? "Proof" : "Contract"}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[12px] text-slate-500">
                  No rows match the current search and filter.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const meta = SEVERITY_META[r.severity];
              const isOpen = expanded === r.address;
              const claimed = mode === "scoped" ? r.scopedClaimed : r.unscopedClaimed;
              const primaryContract = r.contracts[0];
              const note = walletNotes?.[r.address];
              const outLabel = outOfScopeLabel(r.contracts);
              return (
                <Fragment key={r.address}>
                  <tr
                    data-testid={`row-${r.address}`}
                    onClick={() => setExpanded(isOpen ? null : r.address)}
                    className={`cursor-pointer border-b border-edge/60 transition-colors hover:bg-panel-2/60 ${
                      isOpen ? "bg-panel-2/70" : meta.rowTint
                    }`}
                  >
                    <td className={`border-l-2 py-2.5 pl-3.5 pr-3 ${meta.border}`}>
                      <div className="flex items-center gap-1.5">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden />
                        )}
                        <span
                          className="mono text-[11.5px] text-slate-200"
                          title={r.checksum || r.address}
                        >
                          {r.valid
                            ? truncateAddress(r.checksum || r.address, 8, 6)
                            : r.address || "(empty)"}
                        </span>
                        {r.valid && (
                          <>
                            <CopyButton text={r.checksum || r.address} testId={`copy-${r.address}`} />
                            <EtherscanLink address={r.checksum || r.address} />
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge
                        status={r.status}
                        severity={r.severity}
                        label={rowStatusLabel(r.status, r.contracts)}
                        compact
                      />
                      {note && (
                        <div
                          data-testid={`wallet-note-badge-${r.address}`}
                          title={note.text}
                          className="mt-1 inline-flex items-center gap-1 rounded border border-info/30 bg-info/10 px-1.5 py-0.5 text-[9.5px] font-medium text-cyan-300"
                        >
                          <Info className="mr-1 h-2.5 w-2.5" aria-hidden />
                          {note.badge}
                        </div>
                      )}
                    </td>
                    <td className="mono whitespace-nowrap px-3 py-2.5 text-right text-slate-200">
                      <div>{formatScaled(r.publishedAmount, 4)}</div>
                      {r.secondaryAmount > 0n && (
                        <div className="text-[10px] text-slate-500">
                          +{formatScaled(r.secondaryAmount, 2)} secondary
                        </div>
                      )}
                    </td>
                    <td className="mono whitespace-nowrap px-3 py-2.5 text-right text-slate-200">
                      <div>{formatScaled(claimed, 4)}</div>
                      {mode === "scoped" && r.otherContractTotal > 0n && (
                        <div className="text-[10px] text-cyan-400/80">
                          +{formatScaled(r.otherContractTotal, 2)} {outLabel ?? "other contract"}
                        </div>
                      )}
                    </td>
                    <td className="mono whitespace-nowrap px-3 py-2.5 text-right">
                      {r.multiple ? (
                        <div className={`font-semibold ${meta.text}`}>{r.multiple}</div>
                      ) : (
                        <div className="text-slate-300">{r.deltaPct}</div>
                      )}
                      <div className="text-[10px] text-slate-500">
                        {r.multiple ? r.deltaPct : `${formatScaled(r.delta, 4, true)} tok`}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {merkle ? (
                        r.merkleVerified === null ? (
                          <span className="text-[11px] text-slate-600">no claim</span>
                        ) : r.merkleVerified ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                            PASS
                            <span className="text-[10px] font-normal text-slate-500">
                              {r.proofLength ?? 0} nodes
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-400">
                            <XCircle className="h-3.5 w-3.5" aria-hidden />
                            FAILED
                          </span>
                        )
                      ) : primaryContract ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            title={`${primaryContract.label} · ${primaryContract.contract}`}
                            className={`inline-flex max-w-[170px] items-center gap-1 truncate rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              primaryContract.isScoped
                                ? "border-ok/35 bg-ok/10 text-emerald-300"
                                : "border-info/35 bg-info/10 text-cyan-300"
                            }`}
                          >
                            <span className="truncate">{primaryContract.label}</span>
                          </span>
                          {r.contracts.length > 1 && (
                            <span
                              title={r.contracts
                                .slice(1)
                                .map((c) => c.label)
                                .join(", ")}
                              className="mono rounded border border-edge bg-ink/60 px-1.5 py-0.5 text-[10px] text-slate-400"
                            >
                              +{r.contracts.length - 1}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-edge">
                      <td colSpan={6} className="p-0">
                        <Inspector
                          row={r}
                          mode={mode}
                          auditKind={auditKind}
                          publishedByAddress={publishedByAddress}
                          claimsByAddress={claimsByAddress}
                          note={note}
                          onVerifyRow={onVerifyRow}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-edge/70 px-4 py-2 text-[10.5px] text-slate-500">
        <span>
          {result.summary.redCount} red · {result.summary.amberCount} amber ·{" "}
          {result.summary.greenCount} green · {result.summary.unclaimedCount} unclaimed
        </span>
        <span className="mono">
          {result.merkleRoot
            ? `root ${truncateAddress(result.merkleRoot, 10, 8)}`
            : `${STATUS_LABELS.other_contract_resolved} = false alarm resolved by scoping`}
        </span>
      </div>
    </section>
  );
}
