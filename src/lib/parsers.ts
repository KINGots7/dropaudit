/**
 * DropAudit — input parsers.
 *
 * Handles the real-world shapes of airdrop audit data:
 *  - allocations: CSV, TSV, JSON arrays, or bare "address, amount" lines
 *  - claims: CSV/TSV (with optional contract columns), JSON arrays,
 *    Uniswap Merkle Distributor JSON, or OpenZeppelin StandardMerkleTree JSON
 *
 * Parsing preserves 1-based source row numbers and keeps every
 * duplicate occurrence (deduplication is the auditor's job, not the
 * parser's).
 */
import { parseAmountToScaled } from "./decimals";
import { normalizeAddress, normalizeContract } from "./address";
import type {
  DecimalMode,
  MerkleFormat,
  ParsedAllocationRow,
  ParsedClaimRow,
} from "./types";

const ALLOCATION_ADDRESS_COLS = [
  "safe_address",
  "address",
  "wallet",
  "recipient",
  "account",
  "owner",
  "claimer",
];

const ALLOCATION_AMOUNT_COLS = [
  "tokens",
  "amount",
  "allocation",
  "reward",
  "value",
  "safe_tokens",
  "balance",
];

const CLAIM_ADDRESS_COLS = [
  "address",
  "claimer",
  "wallet",
  "recipient",
  "account",
  "to",
  "owner",
];

const CLAIM_AMOUNT_COLS = ["amount", "tokens", "claimed", "value", "reward", "allocation"];

const CLAIM_CONTRACT_COLS = ["contract", "source_contract", "sender", "from", "distributor"];
const CLAIM_LABEL_COLS = ["contract_label", "contractlabel", "label", "source"];
const CLAIM_TX_COLS = ["tx_hash", "txhash", "tx", "hash", "transaction_hash"];

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function splitLines(text: string): string[] {
  return stripBom(text)
    .replace(/\r\n?/g, "\n")
    .split("\n");
}

function unquote(cell: string): string {
  const t = cell.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    return t.slice(1, -1).replace(/""/g, '"').trim();
  }
  return t;
}

/**
 * Split a CSV/TSV line into cells, respecting double-quoted cells that
 * contain the delimiter, doubled quotes, or embedded newlines. Returned
 * cells are unquoted and trimmed.
 */
function splitCsvLine(line: string, delimiter: "," | "\t"): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      current += ch;
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += line[i + 1];
          i++;
        } else {
          inQuotes = false;
        }
      }
    } else if (ch === '"' && current.trim() === "") {
      inQuotes = true;
      current += ch;
    } else if (ch === delimiter) {
      cells.push(unquote(current));
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(unquote(current));
  return cells;
}

function detectDelimiter(lines: string[]): "," | "\t" {
  for (const line of lines) {
    if (line.trim() === "") continue;
    if (line.includes("\t")) return "\t";
    return ",";
  }
  return ",";
}

function findColumn(
  header: string[],
  candidates: string[],
): number {
  for (const candidate of candidates) {
    const idx = header.findIndex((h) => h === candidate);
    if (idx !== -1) return idx;
  }
  // Fuzzy: header contains the candidate as a word (e.g. "Safe Address").
  for (const candidate of candidates) {
    const idx = header.findIndex((h) =>
      h.replace(/[^a-z0-9]/g, "").includes(candidate.replace(/[^a-z0-9]/g, "")),
    );
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseAmountSafe(
  raw: string,
  mode: DecimalMode,
): { amount: bigint; amountValid: boolean } {
  try {
    return { amount: parseAmountToScaled(raw, mode), amountValid: true };
  } catch {
    return { amount: 0n, amountValid: false };
  }
}

function isJsonObject(text: string): { obj: Record<string, unknown> } | null {
  const t = text.trim();
  if (!t.startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(t);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { obj: parsed as Record<string, unknown> };
    }
  } catch {
    /* fall through to table parsing */
  }
  return null;
}

function isJsonArray(text: string): { arr: unknown[] } | null {
  const t = text.trim();
  if (!t.startsWith("[")) return null;
  try {
    const parsed: unknown = JSON.parse(t);
    if (Array.isArray(parsed)) return { arr: parsed };
  } catch {
    /* fall through */
  }
  return null;
}

function pickKey(obj: Record<string, unknown>, candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (candidate in obj) return candidate;
  }
  for (const key of Object.keys(obj)) {
    const norm = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (candidates.some((c) => norm === c)) return key;
  }
  return null;
}

/**
 * Parse a published allocations file into rows. Duplicate addresses are
 * preserved with their individual row numbers.
 */
export function parseAllocations(
  input: string,
  decimalMode: DecimalMode,
): ParsedAllocationRow[] {
  const text = stripBom(input);

  const jsonArr = isJsonArray(text);
  if (jsonArr) {
    return jsonArr.arr.map((entry, i) => {
      const obj = (entry ?? {}) as Record<string, unknown>;
      const addressKey = pickKey(obj, ALLOCATION_ADDRESS_COLS);
      const amountKey = pickKey(obj, ALLOCATION_AMOUNT_COLS);
      const rawAddress = addressKey ? String(obj[addressKey] ?? "") : "";
      const rawAmount = amountKey ? String(obj[amountKey] ?? "") : "0";
      return buildAllocationRow(i + 1, rawAddress, rawAmount, decimalMode);
    });
  }

  const lines = splitLines(text);
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  if (nonEmpty.length === 0) return [];

  const delimiter = detectDelimiter(nonEmpty);
  const firstCells = splitCsvLine(nonEmpty[0], delimiter).map((c) => c.toLowerCase());
  const headerAddr = findColumn(firstCells, ALLOCATION_ADDRESS_COLS);
  const headerAmt = findColumn(firstCells, ALLOCATION_AMOUNT_COLS);
  const hasHeader = headerAddr !== -1 || headerAmt !== -1;
  let headerConsumed = false;

  const rows: ParsedAllocationRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    if (hasHeader && !headerConsumed) {
      headerConsumed = true;
      continue;
    }
    // Row numbers are physical 1-based source lines (header = line 1).
    let cells = splitCsvLine(line, delimiter);
    if (cells.length === 1 && cells[0] !== "") {
      // Bare "address amount" line with no delimiter.
      cells = cells[0].split(/\s+/);
    }
    const rawAddress = hasHeader ? (cells[headerAddr] ?? "") : (cells[0] ?? "");
    const rawAmount = hasHeader ? (cells[headerAmt] ?? "") : (cells[1] ?? "");
    if (rawAddress === "" && rawAmount === "") continue;
    rows.push(buildAllocationRow(i + 1, rawAddress, rawAmount, decimalMode));
  }
  return rows;
}

function buildAllocationRow(
  rowNumber: number,
  rawAddress: string,
  rawAmount: string,
  decimalMode: DecimalMode,
): ParsedAllocationRow {
  const n = normalizeAddress(rawAddress);
  const { amount, amountValid } = parseAmountSafe(rawAmount, decimalMode);
  return {
    rowNumber,
    rawAddress,
    address: n.normalized,
    checksum: n.checksum,
    valid: n.valid,
    rawAmount,
    amount,
    amountValid,
  };
}

/**
 * Parse a claims file. Merkle distributor JSON amounts (Uniswap and
 * OpenZeppelin formats) are always raw 18-decimal wei integers by
 * convention, regardless of the selected decimal mode.
 */
export function parseClaims(
  input: string,
  decimalMode: DecimalMode,
): {
  rows: ParsedClaimRow[];
  merkleRoot: string | null;
  merkleFormat: MerkleFormat | null;
} {
  const text = stripBom(input);

  const jsonObj = isJsonObject(text);
  if (jsonObj) {
    const obj = jsonObj.obj;
    // OpenZeppelin StandardMerkleTree JSON.
    if (obj["format"] === "standard-v1" && Array.isArray(obj["values"])) {
      const root = String(obj["tree"] ?? "");
      const rows = (obj["values"] as unknown[]).map((entry, i) => {
        const e = (entry ?? {}) as Record<string, unknown>;
        const value = (e["value"] ?? []) as unknown[];
        const rawAddress = String(value[0] ?? "");
        const rawAmount = String(value[1] ?? "0");
        const proof = Array.isArray(e["proof"])
          ? (e["proof"] as unknown[]).map(String)
          : [];
        return buildClaimRow(i + 1, rawAddress, rawAmount, "wei18", {
          format: "standard-v1",
          root,
          proof,
          index: typeof e["treeIndex"] === "number" ? e["treeIndex"] : undefined,
        });
      });
      return { rows, merkleRoot: root, merkleFormat: "standard-v1" };
    }

    // Uniswap Merkle Distributor JSON.
    const claimsObj = obj["claims"] ?? obj["merkleClaims"];
    if (claimsObj && typeof claimsObj === "object" && !Array.isArray(claimsObj)) {
      const root = String(obj["merkleRoot"] ?? obj["root"] ?? "");
      const rows = Object.entries(claimsObj as Record<string, unknown>).map(
        ([rawAddress, entry], i) => {
          const e = (entry ?? {}) as Record<string, unknown>;
          const rawAmount = String(e["amount"] ?? "0");
          const proof = Array.isArray(e["proof"])
            ? (e["proof"] as unknown[]).map(String)
            : [];
          const index = typeof e["index"] === "number" ? e["index"] : Number(e["index"] ?? 0);
          return buildClaimRow(i + 1, rawAddress, rawAmount, "wei18", {
            format: "uniswap",
            root,
            proof,
            index: Number.isFinite(index) ? index : 0,
          });
        },
      );
      return { rows, merkleRoot: root, merkleFormat: "uniswap" };
    }
  }

  const jsonArr = isJsonArray(text);
  if (jsonArr) {
    const rows = jsonArr.arr.map((entry, i) => {
      const obj = (entry ?? {}) as Record<string, unknown>;
      const addressKey = pickKey(obj, CLAIM_ADDRESS_COLS);
      const amountKey = pickKey(obj, CLAIM_AMOUNT_COLS);
      const rawAddress = addressKey ? String(obj[addressKey] ?? "") : "";
      const rawAmount = amountKey ? String(obj[amountKey] ?? "") : "0";
      const contractKey = pickKey(obj, CLAIM_CONTRACT_COLS);
      const labelKey = pickKey(obj, CLAIM_LABEL_COLS);
      const txKey = pickKey(obj, CLAIM_TX_COLS);
      return buildClaimRow(
        i + 1,
        rawAddress,
        rawAmount,
        decimalMode,
        undefined,
        contractKey ? String(obj[contractKey] ?? "") : undefined,
        labelKey ? String(obj[labelKey] ?? "") : undefined,
        txKey ? String(obj[txKey] ?? "") : undefined,
      );
    });
    return { rows, merkleRoot: null, merkleFormat: null };
  }

  // Table (CSV/TSV) parsing.
  const lines = splitLines(text);
  const nonEmpty = lines.filter((l) => l.trim() !== "");
  if (nonEmpty.length === 0) return { rows: [], merkleRoot: null, merkleFormat: null };

  const delimiter = detectDelimiter(nonEmpty);
  const firstCells = splitCsvLine(nonEmpty[0], delimiter).map((c) => c.toLowerCase());
  const headerAddr = findColumn(firstCells, CLAIM_ADDRESS_COLS);
  const headerAmt = findColumn(firstCells, CLAIM_AMOUNT_COLS);
  const hasHeader = headerAddr !== -1 || headerAmt !== -1;
  const headerContract = findColumn(firstCells, CLAIM_CONTRACT_COLS);
  const headerLabel = findColumn(firstCells, CLAIM_LABEL_COLS);
  const headerTx = findColumn(firstCells, CLAIM_TX_COLS);
  let headerConsumed = false;

  const rows: ParsedClaimRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    if (hasHeader && !headerConsumed) {
      headerConsumed = true;
      continue;
    }
    const cells = splitCsvLine(line, delimiter);
    const rawAddress = hasHeader ? (cells[headerAddr] ?? "") : (cells[0] ?? "");
    const rawAmount = hasHeader ? (cells[headerAmt] ?? "") : (cells[1] ?? "");
    if (rawAddress === "" && rawAmount === "") continue;
    rows.push(
      buildClaimRow(
        i + 1,
        rawAddress,
        rawAmount,
        decimalMode,
        undefined,
        hasHeader && headerContract !== -1 ? (cells[headerContract] ?? "") : cells[2],
        hasHeader && headerLabel !== -1 ? (cells[headerLabel] ?? "") : undefined,
        hasHeader && headerTx !== -1 ? (cells[headerTx] ?? "") : undefined,
      ),
    );
  }
  return { rows, merkleRoot: null, merkleFormat: null };
}

function buildClaimRow(
  rowNumber: number,
  rawAddress: string,
  rawAmount: string,
  decimalMode: DecimalMode,
  merkle?: Omit<NonNullable<ParsedClaimRow["merkle"]>, "leafAmount">,
  contract?: string,
  contractLabel?: string,
  txHash?: string,
): ParsedClaimRow {
  const n = normalizeAddress(rawAddress);
  const { amount, amountValid } = parseAmountSafe(rawAmount, decimalMode);
  const c = normalizeContract(contract);
  const merkleInfo = merkle ? { ...merkle, leafAmount: amount } : undefined;
  return {
    rowNumber,
    rawAddress,
    address: n.normalized,
    checksum: n.checksum,
    valid: n.valid,
    rawAmount,
    amount,
    amountValid,
    contract: c.normalized || undefined,
    contractChecksum: c.checksum || undefined,
    contractLabel: contractLabel && contractLabel.trim() !== "" ? contractLabel.trim() : undefined,
    txHash: txHash && txHash.trim() !== "" ? txHash.trim() : undefined,
    merkle: merkleInfo,
  };
}
