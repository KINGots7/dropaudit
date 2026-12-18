import { describe, expect, it } from "vitest";
import { getPreset, PRESETS } from "../presets";
import { outOfScopeLabel, reconcileAudit, rowStatusLabel } from "../reconcile";
import { parseAllocations } from "../parsers";
import { formatScaled, parseAmountToScaled } from "../decimals";

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const T = (s: string) => parseAmountToScaled(s, "tokens");

const safePreset = getPreset("safe-2022")!;

function rowFor(result: ReturnType<typeof reconcileAudit>, address: string) {
  const row = result.rows.find((r) => r.address === address.toLowerCase());
  expect(row, `row for ${address}`).toBeDefined();
  return row!;
}

const FORUM1 = "0xa8bcf8cb0faee07016da353a74c733339ecbc483";
const FORUM2 = "0x9756e664512df1e2f9fde65f448aafab8e47eea1";
const FORUM3 = "0xe42ba45b44c4ece4d2894285e7afd59aa7bebe14";
const CLEAN1 = "0x02bcb9675727ade60243c3d467a3bf152142698b";
const CLEAN2 = "0x06d51314d152ca4f88d691f87b40cf3bf453df7c";
const CLEAN3 = "0x9270f1a44f3d06b64b9ac89e124669b4d250468e";

const multipleToNumber = (m: string) => Number.parseFloat(m.replace("x", ""));

describe("Preset 1 — exact 2022 SAFE data embedded verbatim", () => {
  it("contains the exact real allocations from safes_tokens.csv @ 1e8661e4", () => {
    const exact = [
      "0xa8bcf8cb0faee07016da353a74c733339ecbc483,1121.6877878344833",
      "0x9756e664512df1e2f9fde65f448aafab8e47eea1,195.8758811672645",
      "0xe42ba45b44c4ece4d2894285e7afd59aa7bebe14,227.57720552511086",
      "0x0000000b71f2d236c38ae51952c46f03b89d0777,538.3082389988516",
      "0x0083ee1912319206106099b52b6d741cb22d21fe,1065.735803241373",
      "0x02bcb9675727ade60243c3d467a3bf152142698b,752.7878746998394",
      "0x06d51314d152ca4f88d691f87b40cf3bf453df7c,216.2355865707491",
      "0x0eb246072d63281f0e25ea68549bd0ddcfd4e789,2767.851678016702",
      "0x1d61e58b411d609cfc93cb036f1782b069840450,2219.3074727161074",
      "0x2e92694f2bf801c31187a96a61401e2ecc73a8d7,286.24558397867276",
      "0x45cb470770443c27349eaed94fab8ca259d1dbe3,845.9843589548019",
      "0x69829bf0be8f39255f1732b8e1d5b877522884ee,295.75908161756115",
      "0x9270f1a44f3d06b64b9ac89e124669b4d250468e,123.47959356592527",
      "0xbc20147ac3795c49299369e06c675b4ec1b27fae,267.6646099440115",
      "0xeaf14d8de69a89632a40577b803c441fe1e8896a,442.066171891977",
    ];
    for (const line of exact) {
      expect(safePreset.publishedInput).toContain(line);
    }
    expect(parseAllocations(safePreset.publishedInput, "tokens")).toHaveLength(15);
  });

  it("contains the exact real Blockscout per-contract transfer totals (Apr 24, 2024)", () => {
    const transfers = [
      "340869.238558799271193338",
      "721.874651720026044788",
      "92526.004661500639387291",
      "136.869523064769771774",
      "333825.255312319997171691",
      "143.433283376748242422",
      "56.596352209374976411",
      "378.06758620041074692",
      "108.60595820636818175",
      "78.185420166083523132",
      "31.361132980519323248",
    ];
    for (const amount of transfers) {
      expect(safePreset.claimsInput).toContain(amount);
    }
    // SEP #5 secondary allocations for the three forum Safes.
    for (const [addr, sep5] of [
      [FORUM1, "1014.5706761796768"],
      [FORUM2, "177.1704456075314"],
      [FORUM3, "205.84440857509244"],
    ] as const) {
      expect(safePreset.secondaryInput).toContain(`${addr},${sep5}`);
    }
  });

  it("scopes exactly the Original User Airdrop and SEP #5 contracts", () => {
    expect(safePreset.scopedContracts).toEqual([
      "0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6",
      "0xC0fde70A65C7569Fe919bE57492228DEE8cDb585",
    ]);
  });
});

describe("Preset 1 — unscoped mode flags the three forum Safes as over-claims", () => {
  const result = reconcileAudit({
    publishedInput: safePreset.publishedInput,
    claimsInput: safePreset.claimsInput,
    secondaryInput: safePreset.secondaryInput,
    mode: "unscoped",
    auditKind: "onchain_claims",
    decimalMode: "tokens",
    contractLabels: safePreset.contractLabels,
  });

  it("flags all three forum Safes RED with the exact multiples", () => {
    for (const [addr, expectedMultiple] of [
      [FORUM1, 159.9], // 341,591.11 claimed vs 2,136.26 published+SEP5
      [FORUM2, 248.4], // 92,662.87 claimed vs 373.05 published+SEP5
      [FORUM3, 770.7], // 334,025.28 claimed vs 433.42 published+SEP5
    ] as const) {
      const row = rowFor(result, addr);
      expect(row.status).toBe("over_claim");
      expect(row.severity).toBe("red");
      expect(row.multiple).not.toBeNull();
      expect(multipleToNumber(row.multiple!)).toBeCloseTo(expectedMultiple, 0);
    }
  });

  it("carries the exact Blockscout sums on each row", () => {
    const r1 = rowFor(result, FORUM1);
    expect(formatScaled(r1.unscopedClaimed, 18)).toBe("341,591.113210519297238126");
    expect(formatScaled(r1.publishedAmount, 18)).toBe("1,121.6877878344833");
    expect(formatScaled(r1.secondaryAmount, 18)).toBe("1,014.5706761796768");

    const r2 = rowFor(result, FORUM2);
    expect(formatScaled(r2.unscopedClaimed, 18)).toBe("92,662.874184565409159065");

    const r3 = rowFor(result, FORUM3);
    expect(formatScaled(r3.unscopedClaimed, 18)).toBe("334,025.284947906120390524");
  });

  it("marks the 3 in-cap wallets green and the 9 untouched Safes unclaimed", () => {
    for (const addr of [CLEAN1, CLEAN2, CLEAN3]) {
      expect(rowFor(result, addr).status).toBe("verified_match");
    }
    const s = result.summary;
    expect(s.rowCount).toBe(15);
    expect(s.redCount).toBe(3);
    expect(s.trueAnomaliesCount).toBe(3);
    expect(s.greenCount).toBe(3);
    expect(s.unclaimedCount).toBe(9);
    expect(s.coveragePct).toBe("20.0%");
  });
});

describe("Preset 1 — unscoped without the SEP #5 secondary file", () => {
  const result = reconcileAudit({
    publishedInput: safePreset.publishedInput,
    claimsInput: safePreset.claimsInput,
    mode: "unscoped",
    auditKind: "onchain_claims",
    decimalMode: "tokens",
  });

  it("still flags all three, at the larger primary-only multiples", () => {
    for (const [addr, expectedMultiple] of [
      [FORUM1, 304.5],
      [FORUM2, 473.1],
      [FORUM3, 1467.7],
    ] as const) {
      const row = rowFor(result, addr);
      expect(row.status).toBe("over_claim");
      expect(multipleToNumber(row.multiple!)).toBeCloseTo(expectedMultiple, 0);
    }
  });
});

describe("Preset 1 — contract-scoped mode resolves all three false alarms", () => {
  const result = reconcileAudit({
    publishedInput: safePreset.publishedInput,
    claimsInput: safePreset.claimsInput,
    secondaryInput: safePreset.secondaryInput,
    mode: "scoped",
    scopedContracts: safePreset.scopedContracts,
    auditKind: "onchain_claims",
    decimalMode: "tokens",
    contractLabels: safePreset.contractLabels,
  });

  it("marks the three forum Safes other_contract_resolved (0 true anomalies)", () => {
    for (const addr of [FORUM1, FORUM2, FORUM3]) {
      const row = rowFor(result, addr);
      expect(row.status).toBe("other_contract_resolved");
      expect(row.severity).toBe("info");
    }
    const s = result.summary;
    expect(s.falseAlarmsResolved).toBe(3);
    expect(s.redCount).toBe(0);
    expect(s.trueAnomaliesCount).toBe(0);
    expect(s.greenCount).toBe(3);
    expect(s.unclaimedCount).toBe(9);
    expect(s.rowCount).toBe(15);
  });

  it("separates 0x29067F28…dBBe transfers as Other Contract with exact totals", () => {
    const r1 = rowFor(result, FORUM1);
    expect(formatScaled(r1.scopedClaimed, 18)).toBe("721.874651720026044788");
    expect(formatScaled(r1.otherContractTotal, 18)).toBe("340,869.238558799271193338");

    const r2 = rowFor(result, FORUM2);
    expect(formatScaled(r2.scopedClaimed, 18)).toBe("136.869523064769771774");
    expect(formatScaled(r2.otherContractTotal, 18)).toBe("92,526.004661500639387291");

    const r3 = rowFor(result, FORUM3);
    expect(formatScaled(r3.scopedClaimed, 18)).toBe("200.029635586123218833");
    expect(formatScaled(r3.otherContractTotal, 18)).toBe("333,825.255312319997171691");

    // The out-of-scope contract is tagged with its real verified name.
    const other = r1.contracts.find(
      (c) => c.contract === "0x29067f28306419923bcff96e37f95e0f58abdbbe",
    );
    expect(other).toBeDefined();
    expect(other!.label).toBe("Safe Ecosystem Airdrop");
    expect(other!.isScoped).toBe(false);
    expect(r1.contracts.find((c) => c.isScoped)!.label).toBe("Original User Airdrop");
  });

  it("names the real out-of-scope contract in status labels and explanations", () => {
    for (const addr of [FORUM1, FORUM2, FORUM3]) {
      const row = rowFor(result, addr);
      expect(outOfScopeLabel(row.contracts)).toBe("Safe Ecosystem Airdrop");
      expect(rowStatusLabel(row.status, row.contracts)).toBe(
        "Safe Ecosystem Airdrop (out of scope)",
      );
      expect(row.explanation).toContain("Safe Ecosystem Airdrop");
    }
  });

  it("still verifies the genuinely clean scoped claimers", () => {
    for (const addr of [CLEAN1, CLEAN2, CLEAN3]) {
      const row = rowFor(result, addr);
      expect(row.status).toBe("verified_match");
      expect(row.severity).toBe("green");
    }
    const r3 = rowFor(result, CLEAN3);
    expect(r3.scopedClaimed).toBe(T("78.185420166083523132") + T("31.361132980519323248"));
    expect(r3.otherContractTotal).toBe(0n);
  });

  it("computes exact grand totals from the real data", () => {
    const s = result.summary;
    const publishedRows = parseAllocations(safePreset.publishedInput, "tokens");
    const secondaryRows = parseAllocations(safePreset.secondaryInput!, "tokens");
    expect(s.publishedTotal).toBe(
      publishedRows.reduce((acc, r) => acc + r.amount, 0n),
    );
    expect(s.secondaryTotal).toBe(
      secondaryRows.reduce((acc, r) => acc + r.amount, 0n),
    );
    expect(s.scopedClaimedTotal).toBe(
      T("721.874651720026044788") +
        T("136.869523064769771774") +
        T("200.029635586123218833") +
        T("378.06758620041074692") +
        T("108.60595820636818175") +
        T("109.546553146602846380"),
    );
    expect(s.otherContractTotal).toBe(
      T("340869.238558799271193338") +
        T("92526.004661500639387291") +
        T("333825.255312319997171691"),
    );
    expect(s.unscopedClaimedTotal).toBe(s.scopedClaimedTotal + s.otherContractTotal);
  });
});

describe("Preset 2 — Merkle distributor audit catches all 5 anomaly types", () => {
  const preset = getPreset("merkle-audit")!;
  const result = reconcileAudit({
    publishedInput: preset.publishedInput,
    claimsInput: preset.claimsInput,
    mode: "unscoped",
    auditKind: "merkle_snapshot",
    decimalMode: "tokens",
  });

  const W = (n: number) => A(n);

  it("detects the over-claim, shortfall, unlisted claimer, duplicate and tampered proof", () => {
    const over = rowFor(result, W(2));
    expect(over.status).toBe("over_claim");
    expect(over.multiple).toBe("2.0x");
    expect(over.deltaPct).toBe("+100.0%");
    expect(over.merkleVerified).toBe(true);

    const short = rowFor(result, W(3));
    expect(short.status).toBe("shortfall");
    expect(short.severity).toBe("red");
    expect(short.delta).toBe(T("100.743") - T("100.74418"));

    const unlisted = rowFor(result, W(5));
    expect(unlisted.status).toBe("unlisted_claimer");
    expect(unlisted.publishedAmount).toBe(0n);
    expect(unlisted.merkleVerified).toBe(true); // proof itself is genuine

    const dup = rowFor(result, W(1));
    expect(dup.status).toBe("duplicate_address");
    expect(dup.severity).toBe("amber");
    expect(dup.publishedRows).toHaveLength(2);
    expect(dup.publishedRows).toEqual([2, 17]);
    expect(dup.publishedAmount).toBe(T("25") + T("75"));
    expect(dup.delta).toBe(0n);

    const tampered = rowFor(result, W(4));
    expect(tampered.status).toBe("invalid_proof");
    expect(tampered.severity).toBe("red");
    expect(tampered.merkleFailed).toBe(true);
    expect(tampered.merkleVerified).toBe(false);
    expect(tampered.publishedAmount).toBe(T("125")); // amounts match — proof is the problem
  });

  it("verifies the 11 clean wallets and tallies the summary", () => {
    const s = result.summary;
    expect(s.rowCount).toBe(16);
    expect(s.redCount).toBe(4);
    expect(s.amberCount).toBe(1);
    expect(s.greenCount).toBe(11);
    expect(s.merkleVerifiedCount).toBe(15);
    expect(s.merkleFailedCount).toBe(1);
    expect(s.coveragePct).toBe("68.7%");
    expect(result.merkleFormat).toBe("uniswap");
    expect(result.merkleRoot).toMatch(/^0x[0-9a-f]{64}$/);
    for (const n of [6, 7, 8, 9, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10]) {
      const row = rowFor(result, W(n));
      expect(row.status).toBe("verified_match");
      expect(row.merkleVerified).toBe(true);
      expect(row.proofLength).toBeGreaterThan(0);
    }
  });
});

describe("Preset 3 — clean match is 100% green with real OZ proofs", () => {
  const preset = getPreset("clean-match")!;
  const result = reconcileAudit({
    publishedInput: preset.publishedInput,
    claimsInput: preset.claimsInput,
    mode: "unscoped",
    auditKind: "merkle_snapshot",
    decimalMode: "tokens",
  });

  it("verifies every wallet exactly", () => {
    const s = result.summary;
    expect(s.rowCount).toBe(12);
    expect(s.greenCount).toBe(12);
    expect(s.redCount).toBe(0);
    expect(s.amberCount).toBe(0);
    expect(s.coveragePct).toBe("100.0%");
    expect(s.merkleVerifiedCount).toBe(12);
    expect(s.merkleFailedCount).toBe(0);
    expect(result.merkleFormat).toBe("standard-v1");
    for (const row of result.rows) {
      expect(row.status).toBe("verified_match");
      expect(row.merkleVerified).toBe(true);
      expect(row.delta).toBe(0n);
    }
  });
});

describe("secondary allocation cross-checks (custom on-chain audit)", () => {
  const published = `address,tokens\n${A(0x50)},10\n`;
  const secondary = `address,tokens\n${A(0x50)},5\n${A(0x51)},3\n`;
  const claims = (addrs: string[]) =>
    "address,amount,contract\n" +
    addrs.map((a) => `${a},15,${A(0x99)}`).join("\n") +
    "\n";

  it("flags an excess claim RED when no secondary file is loaded", () => {
    const result = reconcileAudit({
      publishedInput: published,
      claimsInput: claims([A(0x50)]),
      mode: "unscoped",
      auditKind: "onchain_claims",
      decimalMode: "tokens",
    });
    expect(rowFor(result, A(0x50)).status).toBe("over_claim");
  });

  it("explains the same claim as in_secondary_allocation once secondary loads", () => {
    const result = reconcileAudit({
      publishedInput: published,
      claimsInput: claims([A(0x50)]),
      secondaryInput: secondary,
      mode: "unscoped",
      auditKind: "onchain_claims",
      decimalMode: "tokens",
    });
    const row = rowFor(result, A(0x50));
    expect(row.status).toBe("in_secondary_allocation");
    expect(row.severity).toBe("amber");
    expect(row.secondaryAmount).toBe(T("5"));
  });

  it("secondary membership rescues an otherwise unlisted claimer", () => {
    const result = reconcileAudit({
      publishedInput: published,
      claimsInput: `address,amount,contract\n${A(0x51)},3,${A(0x99)}\n${A(0x52)},7,${A(0x99)}\n`,
      secondaryInput: secondary,
      mode: "unscoped",
      auditKind: "onchain_claims",
      decimalMode: "tokens",
    });
    expect(rowFor(result, A(0x51)).status).toBe("in_secondary_allocation");
    expect(rowFor(result, A(0x52)).status).toBe("unlisted_claimer");
    expect(result.summary.redCount).toBe(1);
  });
});

describe("malformed address handling", () => {
  it("flags invalid addresses red without crashing the audit", () => {
    const result = reconcileAudit({
      publishedInput: `address,tokens\n0x1234,10\n${A(0x60)},5\n`,
      claimsInput: `address,amount,contract\n${A(0x60)},5,${A(0x99)}\n`,
      mode: "unscoped",
      auditKind: "onchain_claims",
      decimalMode: "tokens",
    });
    const bad = result.rows.find((r) => !r.valid);
    expect(bad).toBeDefined();
    expect(bad!.status).toBe("malformed_address");
    expect(bad!.severity).toBe("red");
    expect(rowFor(result, A(0x60)).status).toBe("verified_match");
  });
});

describe("preset registry", () => {
  it("exposes exactly the three verified presets with metadata", () => {
    expect(PRESETS.map((p) => p.id)).toEqual(["safe-2022", "merkle-audit", "clean-match"]);
    expect(safePreset.links?.some((l) => l.url.includes("1e8661e4aba206f1b5c152591c177e4e1ad42b22"))).toBe(true);
    expect(safePreset.links?.some((l) => l.url === "https://forum.safe.global/t/safe-airdrop-possible-issues/5135")).toBe(true);
  });

  it("cites the Safe claiming-app-data source for the Safe Ecosystem Airdrop", () => {
    const link = safePreset.links?.find(
      (l) =>
        l.url ===
        "https://github.com/safe-global/claiming-app-data/blob/main/vestings/constants.py",
    );
    expect(link).toBeDefined();
    expect(link!.label).toBe("Safe Ecosystem Airdrop address (Safe claiming-app-data)");
    expect(safePreset.contractLabels?.["0x29067f28306419923bcff96e37f95e0f58abdbbe"]).toBe(
      "Safe Ecosystem Airdrop",
    );
  });

  it("uses honest preset labels and taglines", () => {
    expect(PRESETS.map((p) => p.name)).toEqual([
      "2022 SAFE Airdrop (15-Safe Sample)",
      "Merkle Audit (Synthetic Fixture)",
      "Clean Match (Synthetic Fixture)",
    ]);
    expect(safePreset.tagline).toBe(
      "15-Safe verified mainnet sample from the 43,575-Safe safes_tokens.csv @ 1e8661e4",
    );
    expect(getPreset("merkle-audit")!.tagline).toBe(
      "Synthetic Keccak-256 test fixture demonstrating 5 anomaly classes",
    );
    expect(getPreset("clean-match")!.tagline).toBe(
      "Synthetic clean allocation fixture — 100% verified",
    );
  });
});

describe("Preset 1 — middle-ratio transparency note on 0x9756…eea1", () => {
  const note = safePreset.walletNotes?.[FORUM2];

  it("attaches the verified note with the exact wording", () => {
    expect(note).toBeDefined();
    expect(note!.badge).toBe("forum ~183×");
    expect(note!.text).toBe(
      "Mainnet shows 92,662.87 SAFE (248.4×) claimed by Apr 24, 2024. " +
        "The forum's ~183× used 68,268.74 SAFE — this Safe's Nov 4, 2022 claim (0x88b1980f…) — " +
        "and missed a second 24,394.13 SAFE claim on Apr 23, 2024 (0x829f7549…), the day before the post.",
    );
  });

  it("links both shortened transaction hashes to Etherscan", () => {
    const links = note!.links ?? [];
    expect(links).toHaveLength(2);
    expect(links.find((l) => l.short === "0x88b1980f…")?.url).toBe(
      "https://etherscan.io/tx/0x88b1980fbff6f66f485b1fb6470f76b429050297cbe950f83ef02c53de5d6406",
    );
    expect(links.find((l) => l.short === "0x829f7549…")?.url).toBe(
      "https://etherscan.io/tx/0x829f75499abfe38c2ba64d9ab023909dd2dc41e4f91327fc6f3e8b2bd94c341e",
    );
    for (const link of links) {
      expect(note!.text).toContain(`(${link.short})`);
    }
  });

  it("leaves the verified cumulative data unchanged", () => {
    const result = reconcileAudit({
      publishedInput: safePreset.publishedInput,
      claimsInput: safePreset.claimsInput,
      secondaryInput: safePreset.secondaryInput,
      mode: "unscoped",
      auditKind: "onchain_claims",
      decimalMode: "tokens",
      contractLabels: safePreset.contractLabels,
    });
    const row = rowFor(result, FORUM2);
    expect(formatScaled(row.unscopedClaimed, 2)).toBe("92,662.87");
    expect(row.multiple).toBe("248.4x");
  });

  it("does not attach notes to other Safes", () => {
    expect(safePreset.walletNotes?.[FORUM1]).toBeUndefined();
    expect(safePreset.walletNotes?.[FORUM3]).toBeUndefined();
  });
});

describe("generic out-of-scope fallbacks when no contract label is known", () => {
  it("falls back to the generic status label and row label helper", () => {
    const result = reconcileAudit({
      publishedInput: `address,tokens\n${A(0x70)},10\n`,
      claimsInput:
        `address,amount,contract\n${A(0x70)},100,${A(0x99)}\n${A(0x70)},5,${A(0x98)}\n`,
      mode: "scoped",
      scopedContracts: [A(0x98)],
      auditKind: "onchain_claims",
      decimalMode: "tokens",
    });
    const row = rowFor(result, A(0x70));
    expect(row.status).toBe("other_contract_resolved");
    expect(outOfScopeLabel(row.contracts)).toBeNull();
    expect(rowStatusLabel(row.status, row.contracts)).toBe(
      "Other Contract / Allocation Group",
    );
  });
});
