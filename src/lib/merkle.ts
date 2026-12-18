/**
 * DropAudit — real Keccak-256 Merkle trees & proof verification (viem).
 *
 * Two canonical formats are supported:
 *
 * 1. Uniswap Merkle Distributor:
 *    leaf   = keccak256(abi.encodePacked(uint256 index, address account, uint256 amount))
 *    pairs  = keccak256(concat(sorted(a, b))); odd levels duplicate the last node.
 *
 * 2. OpenZeppelin StandardMerkleTree ("standard-v1") double-hash leaf:
 *    leaf   = keccak256(keccak256(abi.encode(address account, uint256 amount)))
 *    pairs  = keccak256(concat(sorted(a, b))); odd levels promote the last node.
 *
 * All tree builders are fully deterministic (sorted leaves, stable
 * indices), so presets and unit tests use 100% real cryptographic
 * roots and proofs — nothing is fabricated.
 */
import { keccak256, encodePacked, encodeAbiParameters, concat } from "viem";
import type { MerkleFormat } from "./types";

export type { MerkleFormat };

export interface UniswapLeaf {
  index: number;
  /** EIP-55 checksummed address. */
  account: string;
  /** Scaled 18-decimal amount. */
  amount: bigint;
}

export interface StandardLeaf {
  /** EIP-55 checksummed address. */
  account: string;
  /** Scaled 18-decimal amount. */
  amount: bigint;
}

export interface BuiltTree {
  format: MerkleFormat;
  root: string;
  /** Leaves in tree order (Uniswap: sorted by index; OZ: sorted by leaf hash). */
  leaves: { account: string; amount: bigint; index: number }[];
  /** Proof sibling hashes per leaf index (in verification order). */
  proofs: string[][];
}

/** keccak256(abi.encodePacked(uint256, address, uint256)) */
export function uniswapLeafHash(leaf: UniswapLeaf): `0x${string}` {
  return keccak256(
    encodePacked(
      ["uint256", "address", "uint256"],
      [BigInt(leaf.index), leaf.account as `0x${string}`, leaf.amount],
    ),
  );
}

/** keccak256(keccak256(abi.encode(address, uint256))) — double-hash leaf. */
export function standardLeafHash(leaf: StandardLeaf): `0x${string}` {
  const encoded = encodeAbiParameters(
    [{ type: "address" }, { type: "uint256" }],
    [leaf.account as `0x${string}`, leaf.amount],
  );
  return keccak256(keccak256(encoded));
}

/** keccak256(concat(a, b)) with the pair sorted lexicographically. */
export function computeHashPair(a: `0x${string}`, b: `0x${string}`): `0x${string}` {
  const [x, y] = a < b ? [a, b] : [b, a];
  return keccak256(concat([x, y]));
}

interface Node {
  hash: `0x${string}`;
  /** Indices of original leaves under this node (empty for duplicates). */
  idxs: number[];
}

function collectProofs(
  leaves: `0x${string}`[],
  oddBehavior: "duplicate" | "promote",
): { root: `0x${string}`; proofs: string[][] } {
  const proofs: string[][] = leaves.map(() => []);
  let level: Node[] = leaves.map((hash, i) => ({ hash, idxs: [i] }));

  while (level.length > 1) {
    const next: Node[] = [];
    let queue = level;
    if (queue.length % 2 === 1) {
      if (oddBehavior === "duplicate") {
        // Uniswap: the last node is paired with itself.
        queue = [...queue, { hash: queue[queue.length - 1].hash, idxs: [] }];
      } else {
        // OpenZeppelin: the unpaired last node is promoted as-is.
        const promoted = queue[queue.length - 1];
        queue = queue.slice(0, -1);
        next.push(promoted);
      }
    }
    for (let i = 0; i < queue.length; i += 2) {
      const a = queue[i];
      const b = queue[i + 1];
      next.push({
        hash: computeHashPair(a.hash, b.hash),
        idxs: [...a.idxs, ...b.idxs],
      });
      for (const idx of a.idxs) proofs[idx].push(b.hash);
      for (const idx of b.idxs) proofs[idx].push(a.hash);
    }
    level = next;
  }
  return { root: level[0].hash, proofs };
}

/**
 * Build a deterministic Uniswap Merkle Distributor tree.
 * Elements are sorted by index (which must be unique); index 0..n-1 is
 * the distributor convention.
 */
export function buildUniswapMerkleTree(elements: UniswapLeaf[]): BuiltTree {
  if (elements.length === 0) throw new Error("Cannot build a tree from zero elements");
  const sorted = [...elements].sort((x, y) => x.index - y.index);
  const leafHashes = sorted.map((e) => uniswapLeafHash(e));
  const { root, proofs } = collectProofs(leafHashes, "duplicate");
  return {
    format: "uniswap",
    root,
    leaves: sorted.map((e) => ({ account: e.account, amount: e.amount, index: e.index })),
    proofs,
  };
}

/**
 * Build a deterministic OpenZeppelin StandardMerkleTree
 * (format "standard-v1"). Leaves are sorted by leaf hash, matching the
 * canonical on-chain/JS library ordering.
 */
export function buildOpenZeppelinMerkleTree(elements: StandardLeaf[]): BuiltTree {
  if (elements.length === 0) throw new Error("Cannot build a tree from zero elements");
  const withHashes = elements.map((e) => ({ e, hash: standardLeafHash(e) }));
  withHashes.sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
  const leafHashes = withHashes.map((x) => x.hash);
  const { root, proofs } = collectProofs(leafHashes, "promote");
  return {
    format: "standard-v1",
    root,
    leaves: withHashes.map((x, i) => ({
      account: x.e.account,
      amount: x.e.amount,
      index: i,
    })),
    proofs,
  };
}

/**
 * Fold a proof over a leaf hash and return the computed root.
 * Returns null when any sibling is not a 32-byte hex hash.
 */
export function computeProofRoot(
  leaf: `0x${string}`,
  proof: string[],
): `0x${string}` | null {
  let node = leaf;
  for (const sibling of proof) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(sibling)) return null;
    node = computeHashPair(node, sibling as `0x${string}`);
  }
  return node;
}

/**
 * Fold a proof over the leaf hash and compare against the root.
 * Standalone helper for the built-in Merkle Proof Verifier drawer.
 */
export function verifySingleMerkleProof(
  root: string,
  leaf: `0x${string}`,
  proof: string[],
): boolean {
  const computed = computeProofRoot(leaf, proof);
  if (computed === null) return false;
  return computed.toLowerCase() === root.trim().toLowerCase();
}

/** Verify a Uniswap distributor proof for (index, account, amount). */
export function verifyUniswapProof(
  root: string,
  index: number,
  account: string,
  amount: bigint,
  proof: string[],
): boolean {
  return verifySingleMerkleProof(
    root,
    uniswapLeafHash({ index, account, amount }),
    proof,
  );
}

/** Verify an OpenZeppelin standard-v1 proof for (account, amount). */
export function verifyStandardProof(
  root: string,
  account: string,
  amount: bigint,
  proof: string[],
): boolean {
  return verifySingleMerkleProof(
    root,
    standardLeafHash({ account, amount }),
    proof,
  );
}

/** Verify a proof for either format, given the claim's Merkle info. */
export function verifyMerkleClaim(
  root: string,
  format: MerkleFormat,
  account: string,
  amount: bigint,
  index: number | undefined,
  proof: string[],
): boolean {
  return format === "uniswap"
    ? verifyUniswapProof(root, index ?? 0, account, amount, proof)
    : verifyStandardProof(root, account, amount, proof);
}
