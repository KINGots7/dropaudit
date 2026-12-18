/**
 * DropAudit — built-in presets.
 *
 * Preset 1 embeds the exact 2022 SAFE airdrop dataset: the 15 real
 * Safes from safe-global/safe-token user-allocations/safes_tokens.csv
 * @ commit 1e8661e4aba206f1b5c152591c177e4e1ad42b22, with real
 * Blockscout Ethereum-mainnet per-contract SAFE transfer totals up to
 * Apr 24, 2024. Numbers are verbatim — no address or amount is altered.
 *
 * Presets 2 & 3 are SYNTHETIC datasets built deterministically with
 * REAL Keccak-256 cryptographic roots and proofs (Uniswap distributor
 * format and OpenZeppelin standard-v1 format respectively).
 */
import { getAddress, keccak256, toHex } from "viem";
import { buildOpenZeppelinMerkleTree, buildUniswapMerkleTree } from "./merkle";
import { parseAmountToScaled } from "./decimals";
import type { PresetConfig } from "./types";

// ---------------------------------------------------------------------------
// Real 2022 SAFE airdrop data (see header). Do not round or alter these.
// ---------------------------------------------------------------------------

const SAFE_TOKEN = "0x5aFE385535FaE5BCD6C1529d7D3A9Ba5AE0d8F29";
const AIRDROP_CONTRACT = "0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6"; // Original User Airdrop
const SEP5_CONTRACT = "0xC0fde70A65C7569Fe919bE57492228DEE8cDb585"; // SEP #5 User Airdrop
// Verified as MAINNET_ECOSYSTEM_AIRDROP_ADDRESS in safe-global/claiming-app-data
// vestings/constants.py.
const OTHER_AIRDROP_CONTRACT = "0x29067F28306419923BCfF96E37F95E0f58ABdBBe"; // Safe Ecosystem Airdrop

const CONTRACT_LABELS: Record<string, string> = {
  [AIRDROP_CONTRACT.toLowerCase()]: "Original User Airdrop",
  [SEP5_CONTRACT.toLowerCase()]: "SEP #5 User Airdrop",
  [OTHER_AIRDROP_CONTRACT.toLowerCase()]: "Safe Ecosystem Airdrop",
};

/** [address, published safes_tokens.csv amount, SEP #5 secondary amount?] */
const SAFE_SAFES: [string, string, string?][] = [
  ["0xa8bcf8cb0faee07016da353a74c733339ecbc483", "1121.6877878344833", "1014.5706761796768"], // Forum example #1 (~159x scare)
  ["0x9756e664512df1e2f9fde65f448aafab8e47eea1", "195.8758811672645", "177.1704456075314"], // Forum example #2 (~183x scare)
  ["0xe42ba45b44c4ece4d2894285e7afd59aa7bebe14", "227.57720552511086", "205.84440857509244"], // Forum example #3 (~771x scare)
  ["0x0000000b71f2d236c38ae51952c46f03b89d0777", "538.3082389988516"],
  ["0x0083ee1912319206106099b52b6d741cb22d21fe", "1065.735803241373"],
  ["0x02bcb9675727ade60243c3d467a3bf152142698b", "752.7878746998394"],
  ["0x06d51314d152ca4f88d691f87b40cf3bf453df7c", "216.2355865707491"],
  ["0x0eb246072d63281f0e25ea68549bd0ddcfd4e789", "2767.851678016702"],
  ["0x1d61e58b411d609cfc93cb036f1782b069840450", "2219.3074727161074"],
  ["0x2e92694f2bf801c31187a96a61401e2ecc73a8d7", "286.24558397867276"],
  ["0x45cb470770443c27349eaed94fab8ca259d1dbe3", "845.9843589548019"],
  ["0x69829bf0be8f39255f1732b8e1d5b877522884ee", "295.75908161756115"],
  ["0x9270f1a44f3d06b64b9ac89e124669b4d250468e", "123.47959356592527"],
  ["0xbc20147ac3795c49299369e06c675b4ec1b27fae", "267.6646099440115"],
  ["0xeaf14d8de69a89632a40577b803c441fe1e8896a", "442.066171891977"],
];

/** Real Blockscout mainnet per-contract SAFE transfer totals to Apr 24, 2024. */
const SAFE_TRANSFERS: [string, string, string][] = [
  // [wallet, contract, exact total tokens]
  ["0xa8bcf8cb0faee07016da353a74c733339ecbc483", OTHER_AIRDROP_CONTRACT, "340869.238558799271193338"],
  ["0xa8bcf8cb0faee07016da353a74c733339ecbc483", AIRDROP_CONTRACT, "721.874651720026044788"],
  ["0x9756e664512df1e2f9fde65f448aafab8e47eea1", OTHER_AIRDROP_CONTRACT, "92526.004661500639387291"],
  ["0x9756e664512df1e2f9fde65f448aafab8e47eea1", AIRDROP_CONTRACT, "136.869523064769771774"],
  ["0xe42ba45b44c4ece4d2894285e7afd59aa7bebe14", OTHER_AIRDROP_CONTRACT, "333825.255312319997171691"],
  ["0xe42ba45b44c4ece4d2894285e7afd59aa7bebe14", AIRDROP_CONTRACT, "143.433283376748242422"],
  ["0xe42ba45b44c4ece4d2894285e7afd59aa7bebe14", SEP5_CONTRACT, "56.596352209374976411"],
  ["0x02bcb9675727ade60243c3d467a3bf152142698b", AIRDROP_CONTRACT, "378.06758620041074692"],
  ["0x06d51314d152ca4f88d691f87b40cf3bf453df7c", AIRDROP_CONTRACT, "108.60595820636818175"],
  ["0x9270f1a44f3d06b64b9ac89e124669b4d250468e", AIRDROP_CONTRACT, "78.185420166083523132"],
  ["0x9270f1a44f3d06b64b9ac89e124669b4d250468e", SEP5_CONTRACT, "31.361132980519323248"],
];

const SAFE_PUBLISHED_CSV =
  "safe_address,tokens\n" +
  SAFE_SAFES.map(([addr, tokens]) => `${addr},${tokens}`).join("\n") +
  "\n";

const SAFE_SECONDARY_CSV =
  "safe_address,tokens\n" +
  SAFE_SAFES
    .filter(([, , sep5]) => sep5 !== undefined)
    .map(([addr, , sep5]) => `${addr},${sep5}`)
    .join("\n") +
  "\n";

const SAFE_CLAIMS_CSV =
  "address,amount,contract,contract_label\n" +
  SAFE_TRANSFERS.map(
    ([addr, contract, amount]) =>
      `${addr},${amount},${contract},${CONTRACT_LABELS[contract.toLowerCase()]}`,
  ).join("\n") +
  "\n";

// ---------------------------------------------------------------------------
// Preset 2 — deterministic Uniswap-format Merkle distributor audit (16 wallets)
// ---------------------------------------------------------------------------

const W = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);

interface MerkleWallet {
  account: string;
  /** Claimable leaf amount (tokens). */
  claim: string;
  /** Published primary allocation (tokens); undefined = unlisted. */
  published?: string;
}

const PRESET2_WALLETS: MerkleWallet[] = [
  { account: W(0x01), claim: "100", published: "25" }, // duplicate (2nd row below)
  { account: W(0x02), claim: "100", published: "50" }, // over-claim
  { account: W(0x03), claim: "100.743", published: "100.74418" }, // shortfall / truncation
  { account: W(0x04), claim: "125", published: "125" }, // tampered proof
  { account: W(0x05), claim: "60" }, // unlisted claimer
  { account: W(0x06), claim: "10", published: "10" },
  { account: W(0x07), claim: "20.5", published: "20.5" },
  { account: W(0x08), claim: "30.25", published: "30.25" },
  { account: W(0x09), claim: "40.125", published: "40.125" },
  { account: W(0x0a), claim: "50", published: "50" },
  { account: W(0x0b), claim: "60.75", published: "60.75" },
  { account: W(0x0c), claim: "70.5", published: "70.5" },
  { account: W(0x0d), claim: "80.25", published: "80.25" },
  { account: W(0x0e), claim: "90.125", published: "90.125" },
  { account: W(0x0f), claim: "100", published: "100" },
  { account: W(0x10), claim: "110.5", published: "110.5" },
];

const PRESET2_PUBLISHED_CSV = (() => {
  const rows: string[] = [];
  for (const w of PRESET2_WALLETS) {
    if (w.published === undefined) continue;
    rows.push(`${w.account},${w.published}`);
  }
  // The duplicate published row (75 tokens, same wallet as the first row)
  // appears at the end of the file to exercise row-number traceability.
  rows.push(`${PRESET2_WALLETS[0].account},75`);
  return "address,tokens\n" + rows.join("\n") + "\n";
})();

const PRESET2_CLAIMS_JSON = (() => {
  const elements = [...PRESET2_WALLETS]
    .sort((a, b) => a.account.localeCompare(b.account))
    .map((w, index) => ({
      index,
      account: w.account,
      amount: parseAmountToScaled(w.claim, "tokens"),
    }));
  const tree = buildUniswapMerkleTree(elements);
  const claims: Record<string, { index: number; amount: string; proof: string[] }> = {};
  for (const leaf of tree.leaves) {
    let proof = tree.proofs[leaf.index];
    if (leaf.account === W(0x04)) {
      // Tampered proof: replace the first sibling hash — local Keccak-256
      // verification against the root must fail.
      proof = [keccak256(toHex("dropaudit-tampered-proof")), ...proof.slice(1)];
    }
    claims[leaf.account] = {
      index: leaf.index,
      amount: leaf.amount.toString(),
      proof,
    };
  }
  return JSON.stringify({ merkleRoot: tree.root, claims }, null, 2);
})();

// ---------------------------------------------------------------------------
// Preset 3 — clean match, OpenZeppelin standard-v1 format (12 wallets)
// ---------------------------------------------------------------------------

const PRESET3_WALLETS: { account: string; amount: string }[] = [
  { account: W(0x2001), amount: "12.5" },
  { account: W(0x2002), amount: "250" },
  { account: W(0x2003), amount: "1000.75" },
  { account: W(0x2004), amount: "3.14159" },
  { account: W(0x2005), amount: "500" },
  { account: W(0x2006), amount: "42" },
  { account: W(0x2007), amount: "77.75" },
  { account: W(0x2008), amount: "8.125" },
  { account: W(0x2009), amount: "999.999" },
  { account: W(0x200a), amount: "1234.5" },
  { account: W(0x200b), amount: "60" },
  { account: W(0x200c), amount: "2500.25" },
];

const PRESET3_PUBLISHED_CSV =
  "address,tokens\n" +
  PRESET3_WALLETS.map((w) => `${w.account},${w.amount}`).join("\n") +
  "\n";

const PRESET3_CLAIMS_JSON = (() => {
  const elements = PRESET3_WALLETS.map((w) => ({
    account: w.account,
    amount: parseAmountToScaled(w.amount, "tokens"),
  }));
  const tree = buildOpenZeppelinMerkleTree(elements);
  return JSON.stringify(
    {
      format: "standard-v1",
      tree: tree.root,
      values: tree.leaves.map((leaf) => ({
        value: [leaf.account, leaf.amount.toString()],
        proof: tree.proofs[leaf.index],
        treeIndex: leaf.index,
      })),
    },
    null,
    2,
  );
})();

// ---------------------------------------------------------------------------
// Preset registry
// ---------------------------------------------------------------------------

export const PRESETS: PresetConfig[] = [
  {
    id: "safe-2022",
    name: "2022 SAFE Airdrop (15-Safe Sample)",
    tagline:
      "15-Safe verified mainnet sample from the 43,575-Safe safes_tokens.csv @ 1e8661e4",
    description:
      "15 of the 43,575 Safes from safe-global/safe-token user-allocations/safes_tokens.csv @ commit 1e8661e4, " +
      "reconciled against real Blockscout Ethereum-mainnet SAFE transfer totals per contract up to Apr 24, 2024. " +
      "The Apr 24, 2024 Safe forum post flagged three Safes at ~159×, ~183× and ~771×; mainnet shows 0x9756…eea1 " +
      "claimed 92,662.87 SAFE (248.4×) by Apr 24, 2024 after a second 24,394.13 SAFE claim on Apr 23, 2024 " +
      "(0x829f7549…), the day before the post. Contract-Scoped mode separates Safe Ecosystem Airdrop " +
      "(0x29067F28…dBBe) transfers and resolves all three as false alarms with zero true anomalies.",
    publishedInput: SAFE_PUBLISHED_CSV,
    secondaryInput: SAFE_SECONDARY_CSV,
    secondaryLoadedByDefault: true,
    claimsInput: SAFE_CLAIMS_CSV,
    auditKind: "onchain_claims",
    mode: "scoped",
    scopedContracts: [AIRDROP_CONTRACT, SEP5_CONTRACT],
    decimalMode: "tokens",
    contractLabels: CONTRACT_LABELS,
    links: [
      {
        label: "safes_tokens.csv @ 1e8661e4 (GitHub)",
        url: "https://github.com/safe-global/safe-token/blob/1e8661e4aba206f1b5c152591c177e4e1ad42b22/user-allocations/safes_tokens.csv",
      },
      {
        label: "Safe forum thread — “SAFE airdrop possible issues”",
        url: "https://forum.safe.global/t/safe-airdrop-possible-issues/5135",
      },
      {
        label: "Safe Ecosystem Airdrop address (Safe claiming-app-data)",
        url: "https://github.com/safe-global/claiming-app-data/blob/main/vestings/constants.py",
      },
      { label: "SAFE token (Etherscan)", url: `https://etherscan.io/token/${SAFE_TOKEN}` },
    ],
    walletNotes: {
      "0x9756e664512df1e2f9fde65f448aafab8e47eea1": {
        badge: "forum ~183×",
        text:
          "Mainnet shows 92,662.87 SAFE (248.4×) claimed by Apr 24, 2024. " +
          "The forum's ~183× used 68,268.74 SAFE — this Safe's Nov 4, 2022 claim (0x88b1980f…) — " +
          "and missed a second 24,394.13 SAFE claim on Apr 23, 2024 (0x829f7549…), the day before the post.",
        links: [
          {
            short: "0x88b1980f…",
            url: "https://etherscan.io/tx/0x88b1980fbff6f66f485b1fb6470f76b429050297cbe950f83ef02c53de5d6406",
          },
          {
            short: "0x829f7549…",
            url: "https://etherscan.io/tx/0x829f75499abfe38c2ba64d9ab023909dd2dc41e4f91327fc6f3e8b2bd94c341e",
          },
        ],
      },
    },
  },
  {
    id: "merkle-audit",
    name: "Merkle Audit (Synthetic Fixture)",
    tagline: "Synthetic Keccak-256 test fixture demonstrating 5 anomaly classes",
    description:
      "A synthetic Uniswap-format Merkle distributor fixture (the dataset is synthetic; all Keccak-256 roots and " +
      "proofs are real cryptography), seeded with one over-claim, one truncation shortfall, one unlisted claimer, " +
      "one duplicate published row, and one tampered proof that fails local Keccak-256 verification against the root.",
    publishedInput: PRESET2_PUBLISHED_CSV,
    claimsInput: PRESET2_CLAIMS_JSON,
    auditKind: "merkle_snapshot",
    mode: "unscoped",
    decimalMode: "tokens",
  },
  {
    id: "clean-match",
    name: "Clean Match (Synthetic Fixture)",
    tagline: "Synthetic clean allocation fixture — 100% verified",
    description:
      "A synthetic OpenZeppelin StandardMerkleTree (format standard-v1) fixture with real Keccak-256 proofs: " +
      "every wallet's published allocation matches its Merkle leaf exactly and every double-hash proof verifies " +
      "against the root.",
    publishedInput: PRESET3_PUBLISHED_CSV,
    claimsInput: PRESET3_CLAIMS_JSON,
    auditKind: "merkle_snapshot",
    mode: "unscoped",
    decimalMode: "tokens",
  },
];

export function getPreset(id: string): PresetConfig | undefined {
  return PRESETS.find((p) => p.id === id);
}
