/**
 * DropAudit — core domain types.
 *
 * All token amounts are held as BigInt 18-decimal fixed-point integers
 * (scaled by 10^18). No floating-point arithmetic is ever used for
 * amounts or deltas.
 */

/** Which transfers count toward the allocation check. */
export type Mode = "unscoped" | "scoped";

/** What kind of claims data is being reconciled. */
export type AuditKind = "onchain_claims" | "merkle_snapshot";

/** How raw amount strings are interpreted. */
export type DecimalMode = "tokens" | "wei18" | "wei6" | "auto";

/** Which Merkle proof format a claims file uses. */
export type MerkleFormat = "uniswap" | "standard-v1";

/**
 * Reconciliation verdicts.
 *
 * - "over_claim"            (red)   claimed > published allocation (not explained by secondary)
 * - "shortfall"             (red)   claimable/claimed < published allocation in fixed/Merkle snapshot mode
 * - "invalid_proof"         (red)   Merkle proof fails local Keccak-256 verification against the root
 * - "unlisted_claimer"      (red)   address in claims/distributor but missing from published & secondary
 * - "malformed_address"     (red)   invalid EVM 0x address
 * - "duplicate_address"     (amber) address appears multiple times in published list or claims
 * - "other_contract_resolved"(info) unscoped over-claim disappears once contract-scoped (false alarm)
 * - "in_secondary_allocation"(amber) excess or unlisted claim is explained by the secondary allocation file
 * - "unclaimed"             (neutral) eligible in published list, 0 claimed on-chain so far
 * - "verified_match"        (green) exact match (or within vested cap) and valid Merkle proof if Merkle mode
 */
export type Status =
  | "over_claim"
  | "shortfall"
  | "invalid_proof"
  | "unlisted_claimer"
  | "malformed_address"
  | "duplicate_address"
  | "other_contract_resolved"
  | "in_secondary_allocation"
  | "unclaimed"
  | "verified_match";

export type Severity = "red" | "amber" | "green" | "info";

export interface ParsedAllocationRow {
  /** 1-based row number in the source input. */
  rowNumber: number;
  rawAddress: string;
  /** Lowercase normalized address (raw lowercased when invalid). */
  address: string;
  /** EIP-55 checksummed address (empty when invalid). */
  checksum: string;
  valid: boolean;
  rawAmount: string;
  /** Scaled 18-decimal BigInt amount (0n when unparsable). */
  amount: bigint;
  amountValid: boolean;
}

export interface MerkleClaimInfo {
  format: MerkleFormat;
  root: string;
  /** Uniswap distributor leaf index. */
  index?: number;
  proof: string[];
  /** Scaled leaf amount as stated in the claims file. */
  leafAmount: bigint;
}

export interface ParsedClaimRow {
  rowNumber: number;
  rawAddress: string;
  address: string;
  checksum: string;
  valid: boolean;
  rawAmount: string;
  amount: bigint;
  amountValid: boolean;
  /** Sender/distributor contract (raw as provided). */
  contract?: string;
  contractChecksum?: string;
  contractLabel?: string;
  txHash?: string;
  /** Present when the claims input is a Merkle distributor JSON. */
  merkle?: MerkleClaimInfo;
}

export interface ContractBreakdown {
  /** Lowercase contract address (or raw label key when not an address). */
  contract: string;
  contractChecksum: string;
  label: string;
  /** Total scaled tokens transferred from this contract to the wallet. */
  claimed: bigint;
  /** Whether this contract is within the scoped set (Contract-Scoped mode). */
  isScoped: boolean;
}

export interface ReconciliationRow {
  /** Lowercase wallet address (or raw text when malformed). */
  address: string;
  checksum: string;
  valid: boolean;

  publishedRows: number[];
  claimRows: number[];

  publishedAmount: bigint;
  secondaryAmount: bigint;

  /** Transfers from scoped contracts only (0n in unscoped mode context). */
  scopedClaimed: bigint;
  /** Transfers from out-of-scope contracts, cleanly separated. */
  otherContractTotal: bigint;
  /** Sum of ALL transfers across all contracts. */
  unscopedClaimed: bigint;

  /** claimed − published, using the mode-relevant claimed total. */
  delta: bigint;
  deltaPct: string;
  /** e.g. "159.9x" when claimed exceeds published. */
  multiple: string | null;

  status: Status;
  severity: Severity;
  explanation: string;

  /** True/false when a Merkle proof was verified; null when none present. */
  merkleVerified: boolean | null;
  merkleFailed: boolean | null;
  proofLength: number | null;
  /** Details of the Merkle claim, when the claims input is a Merkle tree. */
  merkleRoot?: string | null;
  merkleFormat?: MerkleFormat | null;
  merkleIndex?: number | null;
  merkleProof?: string[];

  contracts: ContractBreakdown[];
}

export interface AuditSummary {
  mode: Mode;
  auditKind: AuditKind;
  rowCount: number;

  publishedTotal: bigint;
  secondaryTotal: bigint;
  scopedClaimedTotal: bigint;
  otherContractTotal: bigint;
  unscopedClaimedTotal: bigint;

  /** Rows whose unscoped over-claim disappeared once contract-scoped. */
  falseAlarmsResolved: number;
  /** Rows with red severity. */
  trueAnomaliesCount: number;

  redCount: number;
  amberCount: number;
  greenCount: number;
  infoCount: number;
  unclaimedCount: number;

  merkleVerifiedCount: number;
  merkleFailedCount: number;
  /** greenCount / rowCount as a percentage string, e.g. "20.0%". */
  coveragePct: string;
}

export interface AuditResult {
  rows: ReconciliationRow[];
  summary: AuditSummary;
  merkleRoot: string | null;
  merkleFormat: MerkleFormat | null;
}

export interface ReconcileOptions {
  publishedInput: string;
  claimsInput: string;
  secondaryInput?: string;
  mode: Mode;
  scopedContracts?: string[];
  auditKind: AuditKind;
  decimalMode: DecimalMode;
  contractLabels?: Record<string, string>;
}

export interface PresetLink {
  label: string;
  url: string;
}

/** A shortened transaction hash inside a wallet note, linked to its explorer page. */
export interface WalletNoteLink {
  /** The shortened hash exactly as it appears in the note text, e.g. "0x88b1980f…". */
  short: string;
  url: string;
}

/** Optional per-wallet transparency note shown on the row and in its inspector. */
export interface WalletNote {
  /** Compact badge shown on the collapsed row, e.g. "forum ~183×". */
  badge: string;
  /** Full inline note shown in the expanded row inspector. */
  text: string;
  links?: WalletNoteLink[];
}

export interface PresetConfig {
  id: string;
  name: string;
  tagline: string;
  description: string;
  publishedInput: string;
  claimsInput: string;
  secondaryInput?: string;
  /** Whether the secondary file is loaded by default. */
  secondaryLoadedByDefault?: boolean;
  auditKind: AuditKind;
  mode: Mode;
  scopedContracts?: string[];
  decimalMode: DecimalMode;
  contractLabels?: Record<string, string>;
  links?: PresetLink[];
  /** Optional per-wallet notes, keyed by lowercase wallet address. */
  walletNotes?: Record<string, WalletNote>;
}

/** SHA-256 fingerprints of the raw inputs (for exports). */
export interface InputHashes {
  published: string;
  claims: string;
  secondary: string | null;
}
