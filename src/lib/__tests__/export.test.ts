import { describe, expect, it } from "vitest";
import {
  buildCsvExport,
  buildJsonExport,
  buildMarkdownSummary,
  escapeCsvCell,
  sha256Hex,
} from "../export";
import { reconcileAudit } from "../reconcile";
import { getPreset } from "../presets";

const safePreset = getPreset("safe-2022")!;

function runSafeScoped() {
  return reconcileAudit({
    publishedInput: safePreset.publishedInput,
    claimsInput: safePreset.claimsInput,
    secondaryInput: safePreset.secondaryInput,
    mode: "scoped",
    scopedContracts: safePreset.scopedContracts,
    auditKind: "onchain_claims",
    decimalMode: "tokens",
    contractLabels: safePreset.contractLabels,
  });
}

describe("sha256Hex", () => {
  it("computes the standard SHA-256 test vectors", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex("dropaudit")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("Excel-safe CSV escaping", () => {
  it("neutralizes formula injection characters", () => {
    expect(escapeCsvCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(escapeCsvCell("+1")).toBe("'+1");
    expect(escapeCsvCell("-35.0%")).toBe("'-35.0%");
    expect(escapeCsvCell("@cmd|calc")).toBe("'@cmd|calc");
    expect(escapeCsvCell("\tab")).toBe("'\tab");
    // CR is neutralized with a leading apostrophe and quoted (it is a newline char).
    expect(escapeCsvCell("\rlf")).toBe("\"'\rlf\"");
  });

  it("quotes fields containing commas, quotes or newlines", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line\nbreak")).toBe('"line\nbreak"');
  });

  it("leaves plain values untouched", () => {
    expect(escapeCsvCell("0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6")).toBe(
      "0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6",
    );
    expect(escapeCsvCell("verified_match")).toBe("verified_match");
    expect(escapeCsvCell("")).toBe("");
  });
});

describe("buildCsvExport", () => {
  const result = runSafeScoped();
  const csv = buildCsvExport(result, true);

  it("emits a header and one row per red/amber wallet only when filtered", () => {
    const lines = csv.split("\n");
    expect(lines[0]).toContain("address,status,severity");
    // Scoped SAFE audit has 0 red and 0 amber rows.
    expect(lines).toHaveLength(1);
    const full = buildCsvExport(result, false);
    expect(full.split("\n")).toHaveLength(16); // header + 15 wallets
  });

  it("escapes negative deltas and contains no unescaped formula prefixes", () => {
    const preset2 = getPreset("merkle-audit")!;
    const r2 = reconcileAudit({
      publishedInput: preset2.publishedInput,
      claimsInput: preset2.claimsInput,
      mode: "unscoped",
      auditKind: "merkle_snapshot",
      decimalMode: "tokens",
    });
    const csv2 = buildCsvExport(r2, true);
    // The shortfall wallet's delta is exactly -0.00118 tokens and must be
    // apostrophe-prefixed to neutralize Excel formula injection.
    expect(csv2).toContain("'-0.00118");
    expect(csv2).not.toMatch(/(^|[",\n])=|(^|[",\n])\+|@/);
    // Sanity: the unescaped form must not appear as a bare cell value.
    expect(csv2).not.toContain(",-0.00118,");
  });

  it("writes exact 18-decimal amounts as decimal strings", () => {
    const full = buildCsvExport(result, false);
    expect(full).toContain("721.874651720026044788");
    expect(full).toContain("340,869.238558799271193338");
  });
});

describe("buildJsonExport", () => {
  it("serializes cleanly with BigInts as exact decimal strings", async () => {
    const result = runSafeScoped();
    const hashes = {
      published: await sha256Hex(safePreset.publishedInput),
      claims: await sha256Hex(safePreset.claimsInput),
      secondary: await sha256Hex(safePreset.secondaryInput!),
    };
    const json = buildJsonExport(result, hashes);
    const data = JSON.parse(json); // would throw if any BigInt leaked through
    expect(data.inputHashes.published).toBe(hashes.published);
    expect(data.summary.falseAlarmsResolved).toBe(3);
    expect(typeof data.summary.publishedTotal).toBe("string");
    expect(data.summary.publishedTotal).toBe(
      result.summary.publishedTotal.toString(),
    );
    const resolved = data.rows.filter(
      (r: { status: string }) => r.status === "other_contract_resolved",
    );
    expect(resolved).toHaveLength(3);
    // The ~159x forum Safe (0xa8bc…), identified by its unique SEP #5 amount.
    const forumRow = resolved.find(
      (r: { secondaryAmount: string }) => r.secondaryAmount === "1014570676179676800000",
    );
    expect(forumRow).toBeDefined();
    expect(forumRow.scopedClaimed).toBe("721874651720026044788");
    expect(forumRow.otherContractTotal).toBe("340869238558799271193338");
    expect(forumRow.contracts[0].isScoped).toBe(true);
  });
});

describe("buildMarkdownSummary", () => {
  it("renders the scoped SAFE audit with false alarms and fingerprints", async () => {
    const result = runSafeScoped();
    const hashes = {
      published: await sha256Hex(safePreset.publishedInput),
      claims: await sha256Hex(safePreset.claimsInput),
      secondary: null as string | null,
    };
    const md = buildMarkdownSummary(result, hashes);
    expect(md).toContain("# DropAudit Audit Summary");
    expect(md).toContain("**Mode:** Contract-Scoped");
    expect(md).toContain("| ✅ False alarms resolved by scoping | 3 |");
    expect(md).toContain("| 🔴 True anomalies (red) | 0 |");
    expect(md).toContain("| 🟢 Verified matches | 3 |");
    expect(md).toContain(hashes.published);
    expect(md).toContain("SHA-256");
  });

  it("renders Merkle proof tallies for the distributor audit", () => {
    const preset2 = getPreset("merkle-audit")!;
    const r2 = reconcileAudit({
      publishedInput: preset2.publishedInput,
      claimsInput: preset2.claimsInput,
      mode: "unscoped",
      auditKind: "merkle_snapshot",
      decimalMode: "tokens",
    });
    const md = buildMarkdownSummary(r2, {
      published: "a".repeat(64),
      claims: "b".repeat(64),
      secondary: null,
    });
    expect(md).toContain("| 🔐 Merkle proofs verified | 15 |");
    expect(md).toContain("| 🧨 Merkle proofs failed | 1 |");
    expect(md).toContain("## Flagged Wallets");
    expect(md).toContain("Invalid Merkle Proof");
  });
});
