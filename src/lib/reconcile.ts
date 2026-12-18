/**
 * DropAudit — deterministic reconciliation engine.
 *
 * All comparisons run on exact BigInt 18-decimal fixed-point values.
 * In "onchain_claims" mode (e.g. the 2022 SAFE airdrop), transfers are
 * summed per wallet — across ALL contracts (unscoped) or only the
 * scoped distributor contracts (scoped). In "merkle_snapshot" mode,
 * every Merkle proof is verified cryptographically with Keccak-256
 * against the distributor root.
 */
import { parseAllocations, parseClaims } from "./parsers";
import { calcMultiple, calcPercentDelta, formatScaled } from "./decimals";
import { verifyMerkleClaim } from "./merkle";
import type {
  AuditKind,
  AuditResult,
  AuditSummary,
  ContractBreakdown,
  Mode,
  ParsedAllocationRow,
  ReconcileOptions,
  ReconciliationRow,
  Severity,
  Status,
} from "./types";

const SEVERITY_BY_STATUS: Record<Status, Severity> = {
  over_claim: "red",
  shortfall: "red",
  invalid_proof: "red",
  unlisted_claimer: "red",
  malformed_address: "red",
  duplicate_address: "amber",
  other_contract_resolved: "info",
  in_secondary_allocation: "amber",
  unclaimed: "info",
  verified_match: "green",
};

export const STATUS_LABELS: Record<Status, string> = {
  over_claim: "Over-Claim",
  shortfall: "Shortfall / Truncation",
  invalid_proof: "Invalid Merkle Proof",
  unlisted_claimer: "Unlisted Claimer",
  malformed_address: "Malformed Address",
  duplicate_address: "Duplicate Address",
  other_contract_resolved: "Other Contract / Allocation Group",
  in_secondary_allocation: "Explained by Secondary Allocation",
  unclaimed: "Unclaimed (Vesting Normal)",
  verified_match: "Verified Match",
};

/** Real label(s) of the row's out-of-scope contracts, or null when unknown. */
export function outOfScopeLabel(contracts: ContractBreakdown[]): string | null {
  const labels = new Set<string>();
  for (const c of contracts) {
    if (c.isScoped) continue;
    const label = c.label.trim();
    if (!label || /^0x[0-9a-f]{40}$/i.test(label)) continue;
    labels.add(label);
  }
  return labels.size > 0 ? [...labels].join(" + ") : null;
}

/**
 * Status chip label for a row. For resolved out-of-scope rows, name the real
 * contract when its label is known (e.g. "Safe Ecosystem Airdrop (out of
 * scope)"); fall back to the generic label otherwise.
 */
export function rowStatusLabel(
  status: Status,
  contracts: ContractBreakdown[],
): string {
  if (status === "other_contract_resolved") {
    const label = outOfScopeLabel(contracts);
    if (label) return `${label} (out of scope)`;
  }
  return STATUS_LABELS[status];
}

interface WalletState {
  address: string;
  checksum: string;
  valid: boolean;
  publishedRows: number[];
  publishedAmount: bigint;
  secondaryRows: number[];
  secondaryAmount: bigint;
  claimRows: number[];
  claimedByContract: Map<string, bigint>;
  /** How many claim rows each contract contributed (repeats = duplicates). */
  claimContractCounts: Map<string, number>;
  contractMeta: Map<string, { checksum: string; label: string }>;
  merkleVerified: boolean | null;
  merkleFailed: boolean | null;
  proofLength: number | null;
  merkleRoot: string | null;
  merkleFormat: "uniswap" | "standard-v1" | null;
  merkleIndex: number | null;
  merkleProof: string[];
}

function emptyWallet(address: string, checksum: string, valid: boolean): WalletState {
  return {
    address,
    checksum,
    valid,
    publishedRows: [],
    publishedAmount: 0n,
    secondaryRows: [],
    secondaryAmount: 0n,
    claimRows: [],
    claimedByContract: new Map(),
    claimContractCounts: new Map(),
    contractMeta: new Map(),
    merkleVerified: null,
    merkleFailed: null,
    proofLength: null,
    merkleRoot: null,
    merkleFormat: null,
    merkleIndex: null,
    merkleProof: [],
  };
}

function indexAllocations(
  rows: ParsedAllocationRow[],
): Map<string, WalletState> {
  const map = new Map<string, WalletState>();
  for (const row of rows) {
    let w = map.get(row.address);
    if (!w) {
      w = emptyWallet(row.address, row.checksum, row.valid);
      map.set(row.address, w);
    }
    w.publishedRows.push(row.rowNumber);
    w.publishedAmount += row.amount;
  }
  return map;
}

export function reconcileAudit(options: ReconcileOptions): AuditResult {
  const published = parseAllocations(options.publishedInput, options.decimalMode);
  const claims = parseClaims(options.claimsInput, options.decimalMode);
  const secondary = options.secondaryInput
    ? parseAllocations(options.secondaryInput, options.decimalMode)
    : [];

  const scopedSet = new Set(
    (options.scopedContracts ?? []).map((c) => c.trim().toLowerCase()),
  );
  const labels = options.contractLabels ?? {};

  const wallets = new Map<string, WalletState>();

  const getWallet = (address: string, checksum: string, valid: boolean): WalletState => {
    let w = wallets.get(address);
    if (!w) {
      w = emptyWallet(address, checksum, valid);
      wallets.set(address, w);
    }
    return w;
  };

  for (const [address, w] of indexAllocations(published)) {
    wallets.set(address, w);
  }
  for (const row of secondary) {
    const w = getWallet(row.address, row.checksum, row.valid);
    w.secondaryRows.push(row.rowNumber);
    w.secondaryAmount += row.amount;
  }

  for (const claim of claims.rows) {
    const w = getWallet(claim.address, claim.checksum, claim.valid);
    w.claimRows.push(claim.rowNumber);

    if (options.auditKind === "merkle_snapshot" && claim.merkle) {
      // Cryptographic proof verification against the distributor root.
      // Malformed addresses/hashes fail verification rather than crashing.
      let ok = false;
      try {
        ok = verifyMerkleClaim(
          claim.merkle.root,
          claim.merkle.format,
          claim.checksum !== "" ? claim.checksum : claim.rawAddress,
          claim.amount,
          claim.merkle.index,
          claim.merkle.proof,
        );
      } catch {
        ok = false;
      }
      w.merkleVerified = w.merkleVerified !== false && ok;
      w.merkleFailed = w.merkleFailed === true || !ok;
      w.proofLength = claim.merkle.proof.length;
      w.merkleRoot = claim.merkle.root;
      w.merkleFormat = claim.merkle.format;
      w.merkleIndex = claim.merkle.index ?? null;
      w.merkleProof = claim.merkle.proof;
    }

    const contractKey =
      claim.contract ?? claim.contractLabel ?? "unattributed";
    const key = claim.contract
      ? claim.contract.toLowerCase()
      : contractKey.toLowerCase();
    w.claimedByContract.set(key, (w.claimedByContract.get(key) ?? 0n) + claim.amount);
    w.claimContractCounts.set(key, (w.claimContractCounts.get(key) ?? 0) + 1);
    if (!w.contractMeta.has(key)) {
      w.contractMeta.set(key, {
        checksum: claim.contractChecksum ?? "",
        label: claim.contractLabel ?? labels[claim.contract?.toLowerCase() ?? ""] ?? "",
      });
    }
  }

  const rows: ReconciliationRow[] = [];
  for (const w of wallets.values()) {
    rows.push(buildRow(w, options, scopedSet, labels));
  }

  // Deterministic ordering: red first, then amber, info, green; within the
  // info tier, resolved false alarms surface above ordinary unclaimed rows.
  const severityRank: Record<Severity, number> = { red: 0, amber: 1, info: 2, green: 3 };
  const infoRank = (status: Status) => (status === "unclaimed" ? 1 : 0);
  rows.sort(
    (a, b) =>
      severityRank[a.severity] - severityRank[b.severity] ||
      infoRank(a.status) - infoRank(b.status) ||
      a.address.localeCompare(b.address),
  );

  return {
    rows,
    summary: buildSummary(rows, options),
    merkleRoot: claims.merkleRoot,
    merkleFormat: claims.merkleFormat,
  };
}

function buildRow(
  w: WalletState,
  options: ReconcileOptions,
  scopedSet: Set<string>,
  labels: Record<string, string>,
): ReconciliationRow {
  const contracts: ContractBreakdown[] = [...w.claimedByContract.entries()].map(
    ([key, claimed]) => {
      const isAddress = /^0x[0-9a-f]{40}$/.test(key);
      const meta = w.contractMeta.get(key)!;
      return {
        contract: key,
        contractChecksum:
          meta.checksum !== ""
            ? meta.checksum
            : isAddress
              ? key
              : "",
        label:
          meta.label ||
          labels[key] ||
          (isAddress ? key : "Unattributed"),
        claimed,
        isScoped: scopedSet.has(key),
      };
    },
  );
  // Scoped contracts first (primary audit focus), then largest transfers first.
  contracts.sort(
    (a, b) =>
      Number(b.isScoped) - Number(a.isScoped) ||
      (a.claimed > b.claimed ? -1 : a.claimed < b.claimed ? 1 : 0),
  );

  const unscopedClaimed = [...w.claimedByContract.values()].reduce((a, b) => a + b, 0n);
  const scopedClaimed = contracts
    .filter((c) => c.isScoped)
    .reduce((a, b) => a + b.claimed, 0n);
  // Merkle snapshots have no contract attribution, so there is no
  // out-of-scope contract bucket to report.
  const otherContractTotal =
    options.auditKind === "merkle_snapshot" ? 0n : unscopedClaimed - scopedClaimed;

  const modeClaimed =
    options.mode === "scoped" ? scopedClaimed : unscopedClaimed;

  const { status, explanation } =
    options.auditKind === "merkle_snapshot"
      ? classifyMerkle(w, modeClaimed)
      : classifyOnchain(
          w,
          unscopedClaimed,
          scopedClaimed,
          otherContractTotal,
          options.mode,
          scopedSet,
          labels,
        );

  const effectiveAllocation = w.publishedAmount + w.secondaryAmount;
  const delta = modeClaimed - w.publishedAmount;
  const multiple =
    modeClaimed > effectiveAllocation
      ? calcMultiple(modeClaimed, effectiveAllocation)
      : null;

  return {
    address: w.address,
    checksum: w.checksum,
    valid: w.valid,
    publishedRows: w.publishedRows,
    claimRows: w.claimRows,
    publishedAmount: w.publishedAmount,
    secondaryAmount: w.secondaryAmount,
    scopedClaimed,
    otherContractTotal,
    unscopedClaimed,
    delta,
    deltaPct: calcPercentDelta(delta, w.publishedAmount),
    multiple,
    status,
    severity: SEVERITY_BY_STATUS[status],
    explanation,
    merkleVerified: w.merkleVerified,
    merkleFailed: w.merkleFailed,
    proofLength: w.proofLength,
    merkleRoot: w.merkleRoot,
    merkleFormat: w.merkleFormat,
    merkleIndex: w.merkleIndex,
    merkleProof: w.merkleProof,
    contracts,
  };
}

function isListed(w: WalletState): boolean {
  return w.publishedRows.length > 0 || w.secondaryRows.length > 0;
}

function isDuplicate(w: WalletState, auditKind: AuditKind): boolean {
  if (w.publishedRows.length > 1) return true;
  // In on-chain claims, one wallet legitimately has one row per distributor
  // contract; only a repeated row for the same contract is a duplicate.
  if (auditKind === "merkle_snapshot") return w.claimRows.length > 1;
  for (const count of w.claimContractCounts.values()) {
    if (count > 1) return true;
  }
  return false;
}

/** onchain_claims mode: vesting-style live claiming (e.g. 2022 SAFE). */
function walletOutOfScopeLabel(
  w: WalletState,
  scopedSet: Set<string>,
  labels: Record<string, string>,
): string | null {
  const found = new Set<string>();
  for (const key of w.claimedByContract.keys()) {
    if (scopedSet.has(key)) continue;
    const meta = w.contractMeta.get(key);
    const label = (meta?.label || labels[key] || "").trim();
    if (!label || /^0x[0-9a-f]{40}$/i.test(label)) continue;
    found.add(label);
  }
  return found.size > 0 ? [...found].join(" + ") : null;
}

function classifyOnchain(
  w: WalletState,
  unscopedClaimed: bigint,
  scopedClaimed: bigint,
  otherContractTotal: bigint,
  mode: Mode,
  scopedSet: Set<string>,
  labels: Record<string, string>,
): { status: Status; explanation: string } {
  if (!w.valid) {
    return { status: "malformed_address", explanation: "Address is not a valid EVM 0x address." };
  }

  const effective = w.publishedAmount + w.secondaryAmount;

  if (mode === "unscoped") {
    if (!isListed(w)) {
      return {
        status: "unlisted_claimer",
        explanation:
          "Wallet received transfers but is missing from both the published and secondary allocations.",
      };
    }
    if (unscopedClaimed > effective) {
      return {
        status: "over_claim",
        explanation:
          `Unscoped transfers total exceeds the allocation (published${w.secondaryAmount > 0n ? " + secondary" : ""}). ` +
          `Check whether transfers come from out-of-scope contracts — try Contract-Scoped mode.`,
      };
    }
    if (isDuplicate(w, "onchain_claims")) {
      return duplicateExplanation(w);
    }
    if (unscopedClaimed === 0n) {
      return {
        status: "unclaimed",
        explanation: "Eligible in the published list; nothing claimed on-chain so far (vesting normal).",
      };
    }
    if (unscopedClaimed > w.publishedAmount) {
      return {
        status: "in_secondary_allocation",
        explanation: "Claims exceed the primary published amount but are explained by the secondary allocation file.",
      };
    }
    return {
      status: "verified_match",
      explanation: "Claims are within the published allocation (4-year vesting cap).",
    };
  }

  // scoped mode
  if (!isListed(w)) {
    return {
      status: "unlisted_claimer",
      explanation:
        "Wallet received transfers but is missing from both the published and secondary allocations.",
    };
  }
  if (unscopedClaimed > effective && scopedClaimed <= effective) {
    const outLabel = walletOutOfScopeLabel(w, scopedSet, labels);
    return {
      status: "other_contract_resolved",
      explanation: outLabel
        ? `Unscoped over-claim is a false alarm: transfers from the ${outLabel} (out of scope) are cleanly separated, and scoped claims are within the allocation.`
        : "Unscoped over-claim is a false alarm: transfers from out-of-scope contract(s) / allocation group are cleanly separated, and scoped claims are within the allocation.",
    };
  }
  if (scopedClaimed > effective) {
    return {
      status: "over_claim",
      explanation: "Scoped-contract claims alone exceed the allocation — a true anomaly.",
    };
  }
  if (isDuplicate(w, "onchain_claims")) {
    return duplicateExplanation(w);
  }
  if (scopedClaimed === 0n) {
    const outLabel = walletOutOfScopeLabel(w, scopedSet, labels);
    return {
      status: "unclaimed",
      explanation:
        otherContractTotal > 0n
          ? `No scoped-contract claims. Out-of-scope transfers (${formatScaled(otherContractTotal, 4)}) are tagged "${outLabel ?? "Other Contract / Allocation Group"}".`
          : "Eligible in the published list; nothing claimed on-chain so far (vesting normal).",
    };
  }
  if (scopedClaimed > w.publishedAmount) {
    return {
      status: "in_secondary_allocation",
      explanation: "Scoped claims exceed the primary published amount but are explained by the secondary allocation file.",
    };
  }
  return {
    status: "verified_match",
    explanation: "Scoped-contract claims are within the published allocation (4-year vesting cap).",
  };
}

function duplicateExplanation(w: WalletState): { status: Status; explanation: string } {
  const parts: string[] = [];
  if (w.publishedRows.length > 1) parts.push(`${w.publishedRows.length}× in the published list`);
  if (w.claimRows.length > 1) parts.push(`${w.claimRows.length}× in claims`);
  return {
    status: "duplicate_address",
    explanation: `Address appears ${parts.join(" and ")}; amounts sum to a match, but the duplicate rows should be cleaned up.`,
  };
}

/** merkle_snapshot mode: exact amounts + cryptographic proof verification. */
function classifyMerkle(
  w: WalletState,
  claimed: bigint,
): { status: Status; explanation: string } {
  if (!w.valid) {
    return { status: "malformed_address", explanation: "Address is not a valid EVM 0x address." };
  }
  if (w.merkleFailed === true) {
    return {
      status: "invalid_proof",
      explanation:
        "Merkle proof fails local Keccak-256 verification against the distributor root.",
    };
  }
  if (!isListed(w)) {
    return {
      status: "unlisted_claimer",
      explanation:
        "Address is in the Merkle distributor but missing from both the published and secondary allocations.",
    };
  }
  if (w.claimRows.length === 0) {
    return {
      status: "unclaimed",
      explanation: "Eligible in the published list but has no claim entry in the distributor.",
    };
  }
  const effective = w.publishedAmount + w.secondaryAmount;
  if (claimed > effective) {
    return {
      status: "over_claim",
      explanation: "Claimable Merkle leaf amount exceeds the published allocation.",
    };
  }
  if (claimed < w.publishedAmount) {
    return {
      status: "shortfall",
      explanation: "Claimable Merkle leaf amount is below the published allocation (truncation or mismatch).",
    };
  }
  if (claimed > w.publishedAmount) {
    return {
      status: "in_secondary_allocation",
      explanation: "Claimable amount exceeds the primary published amount but is explained by the secondary allocation.",
    };
  }
  if (isDuplicate(w, "merkle_snapshot")) {
    return duplicateExplanation(w);
  }
  return {
    status: "verified_match",
    explanation: "Exact amount match with a cryptographically verified Merkle proof.",
  };
}

function buildSummary(
  rows: ReconciliationRow[],
  options: ReconcileOptions,
): AuditSummary {
  const sum = (fn: (r: ReconciliationRow) => bigint) =>
    rows.reduce((acc, r) => acc + fn(r), 0n);

  const redCount = rows.filter((r) => r.severity === "red").length;
  const amberCount = rows.filter((r) => r.severity === "amber").length;
  const greenCount = rows.filter((r) => r.severity === "green").length;
  const unclaimedCount = rows.filter((r) => r.status === "unclaimed").length;
  const falseAlarmsResolved = rows.filter(
    (r) => r.status === "other_contract_resolved",
  ).length;
  const merkleVerifiedCount = rows.filter((r) => r.merkleVerified === true).length;
  const merkleFailedCount = rows.filter((r) => r.merkleFailed === true).length;

  const coverage =
    rows.length === 0
      ? 0n
      : (BigInt(greenCount) * 1000n) / BigInt(rows.length);

  return {
    mode: options.mode,
    auditKind: options.auditKind,
    rowCount: rows.length,
    publishedTotal: sum((r) => r.publishedAmount),
    secondaryTotal: sum((r) => r.secondaryAmount),
    scopedClaimedTotal: sum((r) => r.scopedClaimed),
    otherContractTotal: sum((r) => r.otherContractTotal),
    unscopedClaimedTotal: sum((r) => r.unscopedClaimed),
    falseAlarmsResolved,
    trueAnomaliesCount: redCount,
    redCount,
    amberCount,
    greenCount,
    infoCount: rows.filter((r) => r.severity === "info").length,
    unclaimedCount,
    merkleVerifiedCount,
    merkleFailedCount,
    coveragePct: `${coverage / 10n}.${coverage % 10n}%`,
  };
}
