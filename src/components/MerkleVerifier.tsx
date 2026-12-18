import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { getAddress, isAddress } from "viem";
import { formatScaled, parseAmountToScaled } from "../lib/decimals";
import {
  computeProofRoot,
  standardLeafHash,
  uniswapLeafHash,
} from "../lib/merkle";
import { parseClaims } from "../lib/parsers";
import { getPreset } from "../lib/presets";
import type { MerkleFormat } from "../lib/types";
import { CopyButton } from "./ui";

export interface VerifierPrefill {
  format: MerkleFormat;
  root: string;
  index: string;
  address: string;
  amount: string;
  proof: string;
  nonce: number;
}

type Verdict =
  | { state: "incomplete" }
  | { state: "error"; message: string }
  | {
      state: "done";
      leaf: `0x${string}`;
      computedRoot: `0x${string}` | null;
      expectedRoot: string;
      pass: boolean;
      proofCount: number;
      scaledAmount: bigint;
    };

function parseProofInput(text: string): { proof: string[] } | { error: string } {
  const t = text.trim();
  if (t === "") return { proof: [] };
  if (t.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(t);
      if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string")) {
        return { error: "Proof JSON must be an array of 0x hex strings." };
      }
      return { proof: parsed as string[] };
    } catch {
      return { error: "Proof JSON could not be parsed." };
    }
  }
  return { proof: t.split(/[\s,]+/).filter((s) => s !== "") };
}

export function MerkleVerifier({
  open,
  prefill,
  onClose,
}: {
  open: boolean;
  prefill: VerifierPrefill | null;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<MerkleFormat>("uniswap");
  const [root, setRoot] = useState("");
  const [index, setIndex] = useState("0");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [proofText, setProofText] = useState("");

  useEffect(() => {
    if (prefill) {
      setFormat(prefill.format);
      setRoot(prefill.root);
      setIndex(prefill.index);
      setAddress(prefill.address);
      setAmount(prefill.amount);
      setProofText(prefill.proof);
    }
  }, [prefill]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const verdict: Verdict = useMemo(() => {
    const rootT = root.trim();
    const addrT = address.trim();
    const amtT = amount.trim();
    if (!rootT || !addrT || !amtT) return { state: "incomplete" };
    if (!/^0x[0-9a-fA-F]{64}$/.test(rootT)) {
      return { state: "error", message: "Merkle root must be a 32-byte hex string (0x + 64 hex chars)." };
    }
    if (!isAddress(addrT)) {
      return { state: "error", message: "Wallet address is not a valid EVM 0x address." };
    }
    let scaledAmount: bigint;
    try {
      scaledAmount = parseAmountToScaled(amtT, "auto");
    } catch {
      return { state: "error", message: "Amount is not a valid token or wei number." };
    }
    let parsedProof = parseProofInput(proofText);
    if ("error" in parsedProof) return { state: "error", message: parsedProof.error };

    let account: string;
    try {
      account = getAddress(addrT);
    } catch {
      return { state: "error", message: "Wallet address failed EIP-55 checksum normalization." };
    }

    let leaf: `0x${string}`;
    if (format === "uniswap") {
      const idxNum = Number(index.trim());
      if (!Number.isInteger(idxNum) || idxNum < 0) {
        return { state: "error", message: "Index must be a non-negative integer for Uniswap format." };
      }
      leaf = uniswapLeafHash({ index: idxNum, account, amount: scaledAmount });
    } else {
      leaf = standardLeafHash({ account, amount: scaledAmount });
    }

    const computedRoot = computeProofRoot(leaf, parsedProof.proof);
    const pass =
      computedRoot !== null && computedRoot.toLowerCase() === rootT.toLowerCase();
    return {
      state: "done",
      leaf,
      computedRoot,
      expectedRoot: rootT,
      pass,
      proofCount: parsedProof.proof.length,
      scaledAmount,
    };
  }, [format, root, index, address, amount, proofText]);

  if (!open && !prefill) return null;
  if (!open) return null;

  const loadExample = () => {
    if (format === "uniswap") {
      const preset = getPreset("merkle-audit")!;
      const parsed = parseClaims(preset.claimsInput, "tokens");
      const row =
        parsed.rows.find(
          (r) => r.merkle && r.valid && r.address === "0x0000000000000000000000000000000000000006",
        ) ?? parsed.rows.find((r) => r.merkle && r.valid);
      if (!row?.merkle) return;
      setRoot(row.merkle.root);
      setIndex(String(row.merkle.index ?? 0));
      setAddress(row.checksum);
      setAmount(formatScaled(row.amount, 18).replace(/,/g, ""));
      setProofText(JSON.stringify(row.merkle.proof, null, 2));
    } else {
      const preset = getPreset("clean-match")!;
      const parsed = parseClaims(preset.claimsInput, "tokens");
      const row = parsed.rows.find((r) => r.merkle && r.valid);
      if (!row?.merkle) return;
      setRoot(row.merkle.root);
      setIndex(String(row.merkle.index ?? 0));
      setAddress(row.checksum);
      setAmount(formatScaled(row.amount, 18).replace(/,/g, ""));
      setProofText(JSON.stringify(row.merkle.proof, null, 2));
    }
  };

  const tamperProof = () => {
    const parsed = parseProofInput(proofText);
    const arr = "error" in parsed ? [] : [...parsed.proof];
    const bogus = `0x${"ff".repeat(32)}`;
    if (arr.length > 0) {
      arr[0] = arr[0].toLowerCase() === bogus ? `0x${"00".repeat(32)}` : bogus;
    } else {
      arr.push(bogus);
    }
    setProofText(JSON.stringify(arr, null, 2));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Standalone Merkle proof verifier"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel my-auto w-full max-w-2xl overflow-hidden" data-testid="verifier-modal">
        <div className="flex items-start justify-between gap-3 border-b border-edge px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-ok/30 bg-ok/10">
              <ShieldCheck className="h-4 w-4 text-ok" aria-hidden />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-slate-100">
                Standalone Merkle Proof Verifier
              </h2>
              <p className="text-[11px] text-slate-500">
                Real Keccak-256 verification in your browser — Uniswap packed &amp; OpenZeppelin standard-v1
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="verifier-close"
            aria-label="Close verifier"
            onClick={onClose}
            className="rounded-md border border-edge p-1.5 text-slate-400 transition hover:border-edge-2 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="max-h-[calc(100vh-8rem)] overflow-y-auto px-4 py-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Format
              </span>
              <select
                data-testid="verifier-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as MerkleFormat)}
                className="field !py-1.5"
              >
                <option value="uniswap">Uniswap Packed (abi.encodePacked)</option>
                <option value="standard-v1">OpenZeppelin Standard v1 (double-hash)</option>
              </select>
            </label>
            <label className={`block ${format === "standard-v1" ? "opacity-50" : ""}`}>
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Index {format === "standard-v1" ? "(Uniswap only)" : ""}
              </span>
              <input
                type="number"
                min={0}
                data-testid="verifier-index"
                value={index}
                disabled={format === "standard-v1"}
                onChange={(e) => setIndex(e.target.value)}
                className="field !py-1.5 disabled:cursor-not-allowed"
                spellCheck={false}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Merkle Root
              </span>
              <input
                type="text"
                data-testid="verifier-root"
                value={root}
                onChange={(e) => setRoot(e.target.value)}
                placeholder="0x… (32-byte Keccak-256 root)"
                className="field !py-1.5"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Wallet Address
              </span>
              <input
                type="text"
                data-testid="verifier-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="0x… EIP-55 address"
                className="field !py-1.5"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Amount{" "}
                <span className="font-normal normal-case tracking-normal text-slate-600">
                  (tokens, or ≥19-digit wei)
                </span>
              </span>
              <input
                type="text"
                data-testid="verifier-amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100.5"
                className="field !py-1.5"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Proof{" "}
                <span className="font-normal normal-case tracking-normal text-slate-600">
                  (JSON array or newline-separated 0x hashes)
                </span>
              </span>
              <textarea
                data-testid="verifier-proof"
                value={proofText}
                onChange={(e) => setProofText(e.target.value)}
                rows={5}
                placeholder={'["0x…", "0x…"]'}
                className="field resize-y !py-2 leading-relaxed"
                spellCheck={false}
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="verifier-load-example"
              onClick={loadExample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-info/40 bg-info/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-cyan-200 transition hover:bg-info/20"
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden />
              Load Valid Example
            </button>
            <button
              type="button"
              data-testid="verifier-tamper"
              onClick={tamperProof}
              className="inline-flex items-center gap-1.5 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-amber-200 transition hover:bg-warn/20"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
              Tamper Proof
            </button>
            <button
              type="button"
              data-testid="verifier-clear"
              onClick={() => {
                setRoot("");
                setAddress("");
                setAmount("");
                setProofText("");
              }}
              className="ml-auto rounded-lg border border-edge bg-ink/60 px-2.5 py-1.5 text-[11px] text-slate-400 transition hover:border-edge-2 hover:text-slate-200"
            >
              Clear
            </button>
          </div>

          <div
            data-testid="verifier-verdict"
            data-verdict={
              verdict.state === "done" ? (verdict.pass ? "PASS" : "FAIL") : verdict.state.toUpperCase()
            }
            className={`mt-3 rounded-xl border px-3.5 py-3 ${
              verdict.state === "done"
                ? verdict.pass
                  ? "border-ok/45 bg-ok/[0.09]"
                  : "border-danger/45 bg-danger/[0.08]"
                : verdict.state === "error"
                  ? "border-warn/40 bg-warn/[0.07]"
                  : "border-edge bg-ink/50"
            }`}
          >
            {verdict.state === "incomplete" && (
              <div className="text-[11.5px] text-slate-500">
                Fill in the root, wallet address and amount, then paste a proof. The verdict updates
                instantly as you type.
              </div>
            )}
            {verdictError(verdict)}
            {verdict.state === "done" && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {verdict.pass ? (
                    <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" aria-hidden /> PASS
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-red-300">
                      <XCircle className="h-4 w-4" aria-hidden /> FAIL
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400">
                    {verdict.pass
                      ? "Computed root matches the expected Merkle root."
                      : verdict.computedRoot === null
                        ? "Proof contains a malformed sibling hash."
                        : "Computed root does not match the expected Merkle root."}
                  </span>
                </div>
                <div className="mt-2 space-y-1.5 text-[10.5px]">
                  <div>
                    <div className="text-slate-500">Computed leaf hash</div>
                    <div className="mono mt-0.5 flex items-start gap-1 break-all text-slate-200">
                      <span>{verdict.leaf}</span>
                      <CopyButton text={verdict.leaf} />
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Computed root</div>
                    <div className="mono mt-0.5 break-all text-slate-200">
                      {verdict.computedRoot ?? "invalid proof"}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Expected root</div>
                    <div className="mono mt-0.5 flex items-start gap-1 break-all text-slate-400">
                      <span>{verdict.expectedRoot}</span>
                      <CopyButton text={verdict.expectedRoot} />
                    </div>
                  </div>
                  <div className="mono flex flex-wrap gap-x-4 gap-y-1 pt-1 text-slate-500">
                    <span>
                      amount (scaled):{" "}
                      <span className="text-slate-300">
                        {formatScaled(verdict.scaledAmount, 18)}
                      </span>
                    </span>
                    <span>
                      proof nodes: <span className="text-slate-300">{verdict.proofCount}</span>
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function verdictError(verdict: Verdict) {
  if (verdict.state !== "error") return null;
  return (
    <div className="flex items-start gap-2 text-[11.5px] text-amber-200">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      {verdict.message}
    </div>
  );
}
