import { describe, expect, it } from "vitest";
import { encodeAbiParameters, getAddress, keccak256 } from "viem";
import {
  buildOpenZeppelinMerkleTree,
  buildUniswapMerkleTree,
  computeHashPair,
  standardLeafHash,
  uniswapLeafHash,
  verifySingleMerkleProof,
  verifyStandardProof,
  verifyUniswapProof,
} from "../merkle";
import { parseAmountToScaled } from "../decimals";

const W = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);
const T = (s: string) => parseAmountToScaled(s, "tokens");

describe("Uniswap Merkle Distributor trees", () => {
  const elements = [5, 3, 1, 4, 2].map((n, i) => ({
    index: i,
    account: W(n),
    amount: T(`${n}.5`),
  }));
  const tree = buildUniswapMerkleTree(elements);

  it("produces a real 32-byte Keccak-256 root", () => {
    expect(tree.root).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("is deterministic across rebuilds with shuffled input", () => {
    const shuffled = [...elements].reverse();
    expect(buildUniswapMerkleTree(shuffled).root).toBe(tree.root);
  });

  it("verifies every real proof against the root", () => {
    for (const leaf of tree.leaves) {
      expect(
        verifyUniswapProof(
          tree.root,
          leaf.index,
          leaf.account,
          leaf.amount,
          tree.proofs[leaf.index],
        ),
      ).toBe(true);
    }
  });

  it("rejects tampered proofs, wrong amounts and foreign roots", () => {
    const leaf = tree.leaves[0];
    const proof = tree.proofs[leaf.index];
    const tampered = [...proof.slice(1), `0x${"00".repeat(32)}`]; // bogus sibling
    expect(verifyUniswapProof(tree.root, leaf.index, leaf.account, leaf.amount, tampered)).toBe(false);
    // Amount changed: proof no longer commits to this leaf.
    expect(
      verifyUniswapProof(tree.root, leaf.index, leaf.account, leaf.amount + 1n, proof),
    ).toBe(false);
    // Same proof, different index.
    expect(
      verifyUniswapProof(tree.root, leaf.index + 1, leaf.account, leaf.amount, proof),
    ).toBe(false);
    // Wrong root.
    expect(
      verifyUniswapProof(
        "0x" + "ab".repeat(32),
        leaf.index,
        leaf.account,
        leaf.amount,
        proof,
      ),
    ).toBe(false);
  });

  it("computes leaves per the exact Uniswap encoding", () => {
    // keccak256(abi.encodePacked(uint256 index, address account, uint256 amount))
    const leaf = { index: 7, account: W(1), amount: T("100") };
    expect(uniswapLeafHash(leaf)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(uniswapLeafHash({ ...leaf, index: 8 })).not.toBe(uniswapLeafHash(leaf));
  });
});

describe("OpenZeppelin StandardMerkleTree (standard-v1)", () => {
  const elements = [9, 4, 7, 2, 11, 5, 3].map((n) => ({
    account: W(0x1000 + n),
    amount: T(`${n}.25`),
  }));
  const tree = buildOpenZeppelinMerkleTree(elements);

  it("produces a real Keccak-256 root and verifies every proof", () => {
    expect(tree.root).toMatch(/^0x[0-9a-f]{64}$/);
    for (const leaf of tree.leaves) {
      expect(
        verifyStandardProof(tree.root, leaf.account, leaf.amount, tree.proofs[leaf.index]),
      ).toBe(true);
    }
  });

  it("is deterministic and leaves are sorted by leaf hash", () => {
    expect(buildOpenZeppelinMerkleTree([...elements].reverse()).root).toBe(tree.root);
    const hashes = tree.leaves.map((l) =>
      standardLeafHash({ account: l.account, amount: l.amount }),
    );
    const sorted = [...hashes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(hashes).toEqual(sorted);
  });

  it("rejects a tampered proof", () => {
    const leaf = tree.leaves[2];
    const proof = tree.proofs[leaf.index];
    expect(
      verifyStandardProof(
        tree.root,
        leaf.account,
        leaf.amount,
        proof.map((p, i) => (i === 0 ? "0x" + "00".repeat(32) : p)),
      ),
    ).toBe(false);
  });

  it("uses the double-hash leaf encoding", () => {
    const leaf = { account: W(1), amount: T("42") };
    const encoded = encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }],
      [leaf.account, leaf.amount],
    );
    const singleHash = keccak256(encoded);
    // standard-v1 hashes the ABI-encoded pair twice.
    expect(standardLeafHash(leaf)).not.toBe(singleHash);
    // A single-hash "root" must not verify against the double-hash leaf.
    expect(verifyStandardProof(singleHash, leaf.account, leaf.amount, [])).toBe(false);
  });
});

describe("format separation and standalone verification", () => {
  it("gives different roots for the same data in the two formats", () => {
    const elements = [1, 2, 3].map((n) => ({
      index: n - 1,
      account: W(n),
      amount: T(`${n}`),
    }));
    const uni = buildUniswapMerkleTree(elements);
    const oz = buildOpenZeppelinMerkleTree(
      elements.map((e) => ({ account: e.account, amount: e.amount })),
    );
    expect(uni.root).not.toBe(oz.root);
  });

  it("verifySingleMerkleProof works standalone (verifier drawer path)", () => {
    const elements = [1, 2, 3, 4].map((n) => ({
      index: n - 1,
      account: W(n),
      amount: T(`${n}`),
    }));
    const tree = buildUniswapMerkleTree(elements);
    const leaf = tree.leaves[1];
    const leafHash = uniswapLeafHash({
      index: leaf.index,
      account: leaf.account,
      amount: leaf.amount,
    });
    expect(verifySingleMerkleProof(tree.root, leafHash, tree.proofs[leaf.index])).toBe(true);
    expect(
      verifySingleMerkleProof(tree.root, leafHash, tree.proofs[leaf.index].slice(1)),
    ).toBe(false);
    // Malformed sibling hex is rejected, not thrown.
    expect(verifySingleMerkleProof(tree.root, leafHash, ["nothex"])).toBe(false);
  });

  it("sorts pairs deterministically regardless of order", () => {
    const a: `0x${string}` = `0x${"01".repeat(32)}`;
    const b: `0x${string}` = `0x${"02".repeat(32)}`;
    expect(computeHashPair(a, b)).toBe(computeHashPair(b, a));
  });
});
