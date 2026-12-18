import { describe, expect, it } from "vitest";
import { parseAllocations, parseClaims } from "../parsers";
import { parseAmountToScaled } from "../decimals";
import { getPreset } from "../presets";

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;

describe("parseAllocations", () => {
  it("parses CSV with auto-detected safe_address/tokens header", () => {
    const input = `safe_address,tokens\n${A(1)},1121.6877878344833\n${A(2)},195.8758811672645\n`;
    const rows = parseAllocations(input, "tokens");
    expect(rows).toHaveLength(2);
    expect(rows[0].rowNumber).toBe(2); // physical source line (header = 1)
    expect(rows[0].address).toBe(A(1));
    expect(rows[0].amount).toBe(parseAmountToScaled("1121.6877878344833", "tokens"));
    expect(rows[0].valid).toBe(true);
  });

  it("detects alternative header names (wallet/recipient/account + allocation/reward/value)", () => {
    for (const [addrCol, amtCol] of [
      ["wallet", "allocation"],
      ["recipient", "reward"],
      ["account", "value"],
      ["address", "amount"],
    ] as const) {
      const rows = parseAllocations(`${addrCol},${amtCol}\n${A(3)},10.5\n`, "tokens");
      expect(rows).toHaveLength(1);
      expect(rows[0].amount).toBe(parseAmountToScaled("10.5", "tokens"));
    }
  });

  it("parses TSV", () => {
    const rows = parseAllocations(`address\ttokens\n${A(4)}\t2767.851678016702\n`, "tokens");
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(parseAmountToScaled("2767.851678016702", "tokens"));
  });

  it("parses bare 'address, amount' lines without a header", () => {
    const rows = parseAllocations(`${A(5)}, 10\n${A(6)},20.25\n`, "tokens");
    expect(rows).toHaveLength(2);
    expect(rows[0].rowNumber).toBe(1);
    expect(rows[1].amount).toBe(parseAmountToScaled("20.25", "tokens"));
  });

  it("parses JSON arrays", () => {
    const rows = parseAllocations(
      JSON.stringify([
        { address: A(7), amount: "538.3082389988516" },
        { safe_address: A(8), tokens: "123.5" },
      ]),
      "tokens",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].amount).toBe(parseAmountToScaled("538.3082389988516", "tokens"));
    expect(rows[1].amount).toBe(parseAmountToScaled("123.5", "tokens"));
    expect(rows[1].rowNumber).toBe(2);
  });

  it("keeps every duplicate occurrence with distinct row numbers", () => {
    const input = `address,tokens\n${A(9)},25\n${A(10)},10\n${A(9)},75\n`;
    const rows = parseAllocations(input, "tokens");
    expect(rows).toHaveLength(3);
    const dupes = rows.filter((r) => r.address === A(9));
    expect(dupes).toHaveLength(2);
    expect(dupes.map((r) => r.rowNumber)).toEqual([2, 4]);
  });

  it("flags malformed addresses without dropping the row", () => {
    const rows = parseAllocations(`address,tokens\n0x1234,10\nnope,20\n`, "tokens");
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => !r.valid)).toBe(true);
    expect(rows[0].amount).toBe(10n * 10n ** 18n);
  });

  it("handles quoted CSV cells and CRLF line endings", () => {
    const input = `address,tokens\r\n"${A(11)}","1,000.5"\r\n`;
    const rows = parseAllocations(input, "tokens");
    expect(rows[0].address).toBe(A(11));
    expect(rows[0].amount).toBe(parseAmountToScaled("1000.5", "tokens"));
  });
});

describe("parseClaims", () => {
  it("parses CSV with contract and contract_label columns", () => {
    const input =
      "address,amount,contract,contract_label\n" +
      `${A(1)},721.874651720026044788,0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6,Original User Airdrop\n`;
    const { rows, merkleRoot } = parseClaims(input, "tokens");
    expect(merkleRoot).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0].contract).toBe("0xa0b937d5c8e32a80e3a8ed4227cd020221544ee6");
    expect(rows[0].contractLabel).toBe("Original User Airdrop");
    expect(rows[0].rowNumber).toBe(2);
  });

  it("parses a JSON array of claims with contract fields", () => {
    const { rows } = parseClaims(
      JSON.stringify([
        { address: A(2), amount: "5", contract: A(0x99), contractLabel: "Distributor", txHash: "0xabc" },
      ]),
      "tokens",
    );
    expect(rows[0].amount).toBe(5n * 10n ** 18n);
    expect(rows[0].contract).toBe(A(0x99));
    expect(rows[0].txHash).toBe("0xabc");
  });

  it("parses Uniswap Merkle Distributor JSON with wei amounts forced to wei18", () => {
    const preset2 = getPreset("merkle-audit")!;
    const { rows, merkleRoot, merkleFormat } = parseClaims(preset2.claimsInput, "tokens");
    expect(merkleFormat).toBe("uniswap");
    expect(merkleRoot).toMatch(/^0x[0-9a-f]{64}$/);
    expect(rows).toHaveLength(16);
    for (const row of rows) {
      expect(row.merkle?.format).toBe("uniswap");
      expect(row.merkle?.root).toBe(merkleRoot);
      expect(row.merkle!.proof.length).toBeGreaterThan(0);
      expect(typeof row.merkle!.index).toBe("number");
      // "100" tokens must land as exactly 100 * 1e18 despite decimalMode "tokens".
      if (row.rawAmount === "100000000000000000000") {
        expect(row.amount).toBe(100n * 10n ** 18n);
      }
    }
  });

  it("parses OpenZeppelin StandardMerkleTree JSON", () => {
    const preset3 = getPreset("clean-match")!;
    const { rows, merkleRoot, merkleFormat } = parseClaims(preset3.claimsInput, "tokens");
    expect(merkleFormat).toBe("standard-v1");
    expect(merkleRoot).toMatch(/^0x[0-9a-f]{64}$/);
    expect(rows).toHaveLength(12);
    for (const row of rows) {
      expect(row.merkle?.format).toBe("standard-v1");
      expect(Array.isArray(row.merkle?.proof)).toBe(true);
    }
  });

  it("parses claims CSV without a header positionally", () => {
    const { rows } = parseClaims(`${A(3)},10,0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6\n`, "tokens");
    expect(rows).toHaveLength(1);
    expect(rows[0].contract).toBe("0xa0b937d5c8e32a80e3a8ed4227cd020221544ee6");
    expect(rows[0].amount).toBe(10n * 10n ** 18n);
  });

  it("returns empty rows for empty input", () => {
    expect(parseAllocations("", "tokens")).toEqual([]);
    expect(parseClaims("", "tokens").rows).toEqual([]);
  });
});
