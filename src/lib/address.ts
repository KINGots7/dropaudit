/**
 * DropAudit — EVM address normalization via viem (EIP-55 checksums).
 */
import { getAddress, isAddress } from "viem";

export interface NormalizedAddress {
  valid: boolean;
  /** Lowercase hex address, or the raw text lowercased when invalid. */
  normalized: string;
  /** EIP-55 checksummed address, or "" when invalid. */
  checksum: string;
}

export function normalizeAddress(raw: string): NormalizedAddress {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { valid: false, normalized: "", checksum: "" };
  }
  if (!isAddress(trimmed)) {
    return { valid: false, normalized: trimmed.toLowerCase(), checksum: "" };
  }
  const checksum = getAddress(trimmed);
  return { valid: true, normalized: checksum.toLowerCase(), checksum };
}

/** Normalize a contract address if valid; otherwise pass through lowercased. */
export function normalizeContract(raw: string | undefined): {
  normalized: string;
  checksum: string;
} {
  if (!raw || raw.trim() === "") return { normalized: "", checksum: "" };
  const n = normalizeAddress(raw);
  return { normalized: n.normalized, checksum: n.checksum };
}
