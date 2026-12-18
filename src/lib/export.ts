/**
 * AllocDiff — export builders: SHA-256 fingerprints, Excel-safe CSV,
 * JSON and Markdown audit summaries.
 */
import { formatScaled } from "./decimals";
import { STATUS_LABELS } from "./reconcile";
import type { AuditResult, InputHashes, ReconciliationRow } from "./types";

/** SHA-256 hex digest of a string, via Web Crypto subtle.digest. */
export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Excel-safe CSV cell escaping: prefix a leading =, +, -, @, tab or CR
 * with a single quote to neutralize CSV formula injection, then quote
 * the field when it contains commas, quotes or newlines.
 */
export function escapeCsvCell(value: string): string {
  let v = value;
  if (/^[=+\-@\t\r]/.test(v)) {
    v = `'${v}`;
  }
  if (/[",\n\r]/.test(v)) {
    v = `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

function csvRow(cells: string[]): string {
  return cells.map(escapeCsvCell).join(",");
}

const CSV_COLUMNS = [
  "address",
  "status",
  "severity",
  "published_amount",
  "secondary_amount",
  "scoped_claimed",
  "other_contract_total",
  "unscoped_claimed",
  "delta",
  "delta_pct",
  "multiple",
  "merkle_proof",
  "published_rows",
  "claim_rows",
  "explanation",
] as const;

function rowToCells(r: ReconciliationRow): string[] {
  return [
    r.checksum || r.address,
    r.status,
    r.severity,
    formatScaled(r.publishedAmount, 18),
    formatScaled(r.secondaryAmount, 18),
    formatScaled(r.scopedClaimed, 18),
    formatScaled(r.otherContractTotal, 18),
    formatScaled(r.unscopedClaimed, 18),
    formatScaled(r.delta, 18, true),
    r.deltaPct,
    r.multiple ?? "",
    r.merkleVerified === null
      ? "n/a"
      : r.merkleVerified
        ? `valid (${r.proofLength ?? 0} nodes)`
        : `FAILED (${r.proofLength ?? 0} nodes)`,
    r.publishedRows.join(" "),
    r.claimRows.join(" "),
    r.explanation,
  ];
}

/** Build an Excel-safe CSV export. BigInts are rendered as exact decimal strings. */
export function buildCsvExport(
  result: AuditResult,
  onlyDiscrepancies: boolean,
): string {
  const rows = onlyDiscrepancies
    ? result.rows.filter((r) => r.severity === "red" || r.severity === "amber")
    : result.rows;
  const lines = [csvRow([...CSV_COLUMNS])];
  for (const r of rows) {
    lines.push(csvRow(rowToCells(r)));
  }
  return lines.join("\n");
}

/** Clean JSON export: BigInts as exact decimal strings. */
export function buildJsonExport(
  result: AuditResult,
  hashes: InputHashes,
): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      inputHashes: {
        published: hashes.published,
        claims: hashes.claims,
        secondary: hashes.secondary,
      },
      merkleRoot: result.merkleRoot,
      merkleFormat: result.merkleFormat,
      summary: {
        ...result.summary,
        publishedTotal: result.summary.publishedTotal.toString(),
        secondaryTotal: result.summary.secondaryTotal.toString(),
        scopedClaimedTotal: result.summary.scopedClaimedTotal.toString(),
        otherContractTotal: result.summary.otherContractTotal.toString(),
        unscopedClaimedTotal: result.summary.unscopedClaimedTotal.toString(),
      },
      rows: result.rows.map((r) => ({
        address: r.checksum || r.address,
        status: r.status,
        severity: r.severity,
        publishedAmount: r.publishedAmount.toString(),
        secondaryAmount: r.secondaryAmount.toString(),
        scopedClaimed: r.scopedClaimed.toString(),
        otherContractTotal: r.otherContractTotal.toString(),
        unscopedClaimed: r.unscopedClaimed.toString(),
        delta: r.delta.toString(),
        deltaPct: r.deltaPct,
        multiple: r.multiple,
        merkleVerified: r.merkleVerified,
        merkleFailed: r.merkleFailed,
        proofLength: r.proofLength,
        publishedRows: r.publishedRows,
        claimRows: r.claimRows,
        contracts: r.contracts.map((c) => ({
          contract: c.contract,
          label: c.label,
          claimed: c.claimed.toString(),
          isScoped: c.isScoped,
        })),
        explanation: r.explanation,
      })),
    },
    null,
    2,
  );
}

/** Crisp Markdown audit summary for forums / Discord, with SHA-256 input fingerprints. */
export function buildMarkdownSummary(
  result: AuditResult,
  hashes: InputHashes,
): string {
  const s = result.summary;
  const pct = (n: number) => `${n}`;
  const out: string[] = [];
  out.push(`# AllocDiff Audit Summary`);
  out.push("");
  out.push(
    `**Mode:** ${s.mode === "scoped" ? "Contract-Scoped" : "Unscoped"} · ` +
      `**Kind:** ${s.auditKind === "merkle_snapshot" ? "Merkle Snapshot" : "On-chain Claims"} · ` +
      `**Wallets:** ${s.rowCount}`,
  );
  out.push("");
  out.push("## Totals");
  out.push("");
  out.push("| Metric | Value |");
  out.push("| --- | --- |");
  out.push(`| Published allocation | ${formatScaled(s.publishedTotal, 4)} SAFE-equivalent tokens |`);
  out.push(`| Secondary allocation | ${formatScaled(s.secondaryTotal, 4)} |`);
  out.push(`| Scoped claimed | ${formatScaled(s.scopedClaimedTotal, 4)} |`);
  out.push(`| Other-contract transfers (out of scope) | ${formatScaled(s.otherContractTotal, 4)} |`);
  out.push(`| Unscoped claimed (all contracts) | ${formatScaled(s.unscopedClaimedTotal, 4)} |`);
  out.push("");
  out.push("## Verdicts");
  out.push("");
  out.push("| Verdict | Count |");
  out.push("| --- | --- |");
  out.push(`| 🔴 True anomalies (red) | ${pct(s.redCount)} |`);
  out.push(`| 🟠 Amber (duplicates / secondary-explained) | ${pct(s.amberCount)} |`);
  out.push(`| 🟢 Verified matches | ${pct(s.greenCount)} |`);
  out.push(`| ⚪ Unclaimed (vesting normal) | ${pct(s.unclaimedCount)} |`);
  out.push(`| ✅ False alarms resolved by scoping | ${pct(s.falseAlarmsResolved)} |`);
  if (s.auditKind === "merkle_snapshot") {
    out.push(`| 🔐 Merkle proofs verified | ${pct(s.merkleVerifiedCount)} |`);
    out.push(`| 🧨 Merkle proofs failed | ${pct(s.merkleFailedCount)} |`);
  }
  out.push(`| Coverage | ${s.coveragePct} |`);
  out.push("");

  const flagged = result.rows.filter((r) => r.severity === "red" || r.severity === "amber");
  if (flagged.length > 0) {
    out.push("## Flagged Wallets");
    out.push("");
    out.push("| Address | Verdict | Published | Claimed | Multiple / Δ |");
    out.push("| --- | --- | --- | --- | --- |");
    for (const r of flagged) {
      out.push(
        `| \`${r.checksum || r.address}\` | ${STATUS_LABELS[r.status]} | ` +
          `${formatScaled(r.publishedAmount, 2)} | ${formatScaled(r.scopedClaimed, 2)} | ` +
          `${r.multiple ?? r.deltaPct} |`,
      );
    }
    out.push("");
  }

  out.push("## Input Fingerprints (SHA-256)");
  out.push("");
  out.push(`- Published allocations: \`${hashes.published}\``);
  out.push(`- Claims: \`${hashes.claims}\``);
  if (hashes.secondary) {
    out.push(`- Secondary allocations: \`${hashes.secondary}\``);
  }
  out.push("");
  out.push(
    "_Generated by AllocDiff — contract-scoped airdrop & Merkle reconciliation. " +
      "All amounts computed with exact BigInt 18-decimal fixed-point math._",
  );
  return out.join("\n");
}
