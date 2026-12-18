# DropAudit — Contract-Scoped Airdrop & Merkle Reconciliation

**Live demo:** https://kingots7.github.io/dropaudit/ · **Repo:** https://github.com/KINGots7/dropaudit

DropAudit is a deterministic, browser-only audit console that reconciles published airdrop allocations against on-chain claims or Merkle distributor snapshots using exact BigInt 18-decimal math and real Keccak-256 proof verification. It is my solo entry for the **Fireworks Ultra-fast Buildathon (Indie track)**.

All three presets are one click away. **Preset 1 is the default** and opens in **Unscoped** mode so the three dramatic false alarms from the April 2024 Safe forum thread are immediately visible; one click on **Contract-Scoped** resolves all three in place.

---

## 1. What DropAudit Solves

On **April 24, 2024**, a Safe community thread — [“SAFE airdrop possible issues”](https://forum.safe.global/t/safe-airdrop-possible-issues/5135) — compared the published `safes_tokens.csv` allocations against raw on-chain SAFE transfer totals and flagged three wallets as enormous over-claims (~**159×**, ~**183×**, and ~**771×**). The scare had a clean explanation: those wallets had received SAFE from the **Safe Ecosystem Airdrop** contract (`0x29067F28…dBBe`) in addition to the Original User Airdrop contract. Summing every incoming transfer conflated two distinct distributions and produced false alarms.

While verifying the forum's numbers, DropAudit also found that the middle Safe (`0x9756e664512df1e2f9fde65f448aafab8e47eea1`) received a **second claim on April 23, 2024** (`0x829f7549…`, 24,394.13 SAFE) — the day before the forum post — which the post missed. Its cumulative mainnet total by April 24, 2024 is **92,662.87 SAFE**, or **248.4×** the published + SEP #5 allocation. The exact verified data is unchanged; the row carries an inline transparency note explaining the ~183× vs 248.4× difference.

DropAudit fixes that class of error directly:

- **Contract-scoped reconciliation** separates transfers by distributor contract. In Contract-Scoped mode, out-of-scope transfers are cleanly bucketed under the contract's real name (e.g. **Safe Ecosystem Airdrop**), with a generic “Other Contract / Allocation Group” fallback when no label is known. The three forum Safes resolve to **0 true anomalies** in the scoped User Airdrop contracts, and the genuinely clean claimers stay verified.
- **Middle-ratio transparency** — the `0x9756…eea1` row shows a subtle `forum ~183×` badge on the collapsed row and the full breakdown in its expanded inspector, with both transaction hashes linked to Etherscan.
- **Merkle distributor audits** catch the discrepancies that raw total checks miss: over-claims, truncation shortfalls, unlisted claimers, duplicate published rows, and **tampered Merkle proofs** that fail local Keccak-256 verification against the distributor root.
- **Exact arithmetic everywhere.** Every amount, delta, multiple and percentage is computed as a `BigInt` scaled by `10^18`. No floating-point arithmetic ever touches a token amount.
- **Verifiable, reproducible outputs.** Every audit carries SHA-256 fingerprints of the raw inputs plus Excel-safe CSV, clean JSON, and Markdown forum/Discord summaries.

---

## 2. Features & Architecture

### Features

- **Three one-click presets**
  1. **2022 SAFE Airdrop (15-Safe Sample)** — *15-Safe verified mainnet sample from the 43,575-Safe safes_tokens.csv @ 1e8661e4.* 15 verbatim allocations from `safe-global/safe-token` plus real Blockscout mainnet per-contract transfer totals (Apr 24, 2024) and SEP #5 secondary allocations.
  2. **Merkle Audit (Synthetic Fixture)** — *Synthetic Keccak-256 test fixture demonstrating 5 anomaly classes.* The dataset is synthetic; all Keccak-256 roots and proofs are real cryptography. A deterministic Uniswap-format distributor containing all five anomaly types.
  3. **Clean Match (Synthetic Fixture)** — *Synthetic clean allocation fixture — 100% verified.* 12 wallets, 100% green, real OpenZeppelin `standard-v1` double-hash proofs over synthetic allocations.
- **Signature reconciliation mode toggle** — `Unscoped` (all contracts summed) vs `Contract-Scoped` (only selected distributor contracts count). Preset 1 starts Unscoped and reveals the three red over-claims; switching to Contract-Scoped shows the emerald/cyan resolution banner (“These Safes also received from the Safe Ecosystem Airdrop”) with attribution links.
- **KPI summary strip** — Published Total, Scoped/Claimable Total, Out-of-Scope Total (naming the contract when known, e.g. “Safe Ecosystem Airdrop”), False Alarms Resolved, True Anomalies, and Coverage % / Merkle Proofs Verified, followed by a SHA-256 input fingerprint bar (first 12 hex chars; click to copy the full hash).
- **Search, filter pills and exports** — search by address, label or status; filter by Anomalies / Amber / Verified / Resolved / Unclaimed; export **Excel-safe CSV** (formula-injection neutralized), **JSON** (BigInts serialized as exact decimal strings), or **Copy Markdown** with a “Copied!” confirmation. Download filenames use the `dropaudit-` prefix.
- **High-contrast diff table with expandable row inspector** — EIP-55 addresses with copy and Etherscan links, severity-colored left borders, exact 18-decimal amounts, per-contract transfer breakdown (in-scope vs out-of-scope, with real contract names), duplicate/claim row traceability with individual amounts, Merkle proof details (root, computed leaf hash, computed root, index, PASS/FAIL), per-wallet transparency notes, and a plain-English explanation of every verdict.
- **Custom Files drawer** — drag-and-drop or file picker (`.csv`, `.tsv`, `.json`) plus paste textareas for Published Allocation, On-Chain Claims / Merkle Distributor, and optional Secondary Allocation. Includes decimal scaling (`tokens`, `wei18`, `wei6`, `auto`), audit kind (`onchain_claims`, `merkle_snapshot`), and editable scoped-contract checkboxes auto-populated from contracts detected in the claims file.
- **Standalone Merkle Proof Verifier** — verify any Uniswap packed or OpenZeppelin `standard-v1` proof in the browser. Includes **Load Valid Example** and **Tamper Proof** buttons for a live PASS → FAIL demonstration, showing the computed leaf hash, computed root and expected root.
- **Zero network calls at runtime** — all parsing, math and Keccak-256 verification run locally in the browser.

### Architecture

```
src/
├── lib/
│   ├── types.ts        Core domain types (BigInt amounts, statuses, summaries, wallet notes)
│   ├── decimals.ts     Exact BigInt 18-decimal parsing, formatting, multiples, % deltas
│   ├── address.ts      EVM address normalization + EIP-55 checksums via viem
│   ├── parsers.ts      CSV/TSV/JSON allocation & claims parsers (quote-aware, row-numbered)
│   ├── merkle.ts       Real Keccak-256 trees: Uniswap packed + OZ standard-v1, proof fold
│   ├── reconcile.ts    Deterministic reconciliation engine, classification, summaries
│   ├── export.ts       SHA-256 fingerprints, Excel-safe CSV, JSON, Markdown builders
│   ├── presets.ts      Three presets (Preset 1 = verbatim real SAFE data; 2 & 3 = synthetic)
│   └── __tests__/      79 Vitest unit tests across 6 files
├── components/
│   ├── Header.tsx          Brand, preset switcher, active tagline, Custom Files & Verifier toggles
│   ├── ControlBar.tsx      Mode toggle, scoped contract chips, resolution callout
│   ├── KpiStrip.tsx        KPI cards + SHA-256 fingerprint bar
│   ├── Toolbar.tsx         Search, filter pills, CSV/JSON/Markdown export
│   ├── DiffTable.tsx       Diff table + expandable row inspector + wallet notes
│   ├── CustomFilesPanel.tsx Paste/upload panes, scaling, detected contract checkboxes
│   ├── MerkleVerifier.tsx  Standalone Keccak-256 proof verifier modal
│   └── ui.tsx              Shared badges, copy buttons, Etherscan links, address helpers
├── App.tsx             Application state, reconciliation orchestration, exports
├── main.tsx            React 19 entry point
└── index.css           Tailwind layers + dark editorial theme tokens
```

**Data flow:** raw inputs → quote-aware parsers (`parsers.ts`) → BigInt scaling (`decimals.ts`) → reconciliation + Merkle verification (`reconcile.ts` → `merkle.ts`) → `AuditResult` → KPI strip, table/inspector and export builders (`export.ts`). SHA-256 fingerprints are computed with Web Crypto (`crypto.subtle.digest`) and shown in the UI and every export.

**Design:** high-contrast editorial dark-mode palette — `#0A0D12` background, `#11161F` cards, `#1E293B` borders, tabular-nums monospace for every address and amount, and semantic accents Red `#EF4444` / Amber `#F59E0B` / Emerald `#10B981` / Cyan `#06B6D4`.

**Deployment:** `vite.config.ts` sets `base: "./"`, so the static build works both at https://kingots7.github.io/dropaudit/ and under local `vite preview`.

---

## 3. Screenshots

All screenshots were captured at 1280×800 from the running app.

### Preset 1 — Unscoped: the three forum Safes scream RED

![2022 SAFE unscoped view showing 159.9x, 248.4x and 770.7x over-claims](docs/screenshots/01-safe-unscoped.png)

### Preset 1 — Contract-Scoped: one click resolves all three false alarms

![2022 SAFE contract-scoped view with 3 false alarms resolved and attribution links](docs/screenshots/02-safe-scoped.png)

### Expandable row inspector — exact amounts and per-contract breakdown

![Scoped row inspector showing exact 18-decimal amounts and in-scope vs out-of-scope contracts](docs/screenshots/02b-scoped-inspector.png)

### Preset 2 — Merkle distributor audit with a failing Keccak-256 proof

![Merkle distributor audit showing over-claim, shortfall, invalid proof and proof details](docs/screenshots/03-merkle-audit.png)

### Standalone Merkle Proof Verifier — real PASS and tampered FAIL

![Merkle proof verifier showing PASS with computed leaf hash and computed root](docs/screenshots/04-merkle-verifier-pass.png)

![Merkle proof verifier after Tamper Proof showing FAIL](docs/screenshots/04b-merkle-verifier-fail.png)

### Custom Files — detected scoped contracts and live audit

![Custom files audit with auto-detected distributor contract checkboxes](docs/screenshots/05-custom-files.png)

![Custom files paste and upload drawer with three panes and scope checkboxes](docs/screenshots/05b-custom-files-panel.png)

---

## 4. Real 2022 SAFE Dataset Attribution

Preset 1 embeds the exact published data **verbatim** — no address or amount is rounded, scaled or altered.

- **Published allocations:** [`safe-global/safe-token` — `user-allocations/safes_tokens.csv` @ commit `1e8661e4aba206f1b5c152591c177e4e1ad42b22`](https://github.com/safe-global/safe-token/blob/1e8661e4aba206f1b5c152591c177e4e1ad42b22/user-allocations/safes_tokens.csv) (43,575 Safes; Preset 1 is a verified 15-Safe sample)
- **Discussion:** [Safe forum thread #5135 — “SAFE airdrop possible issues”](https://forum.safe.global/t/safe-airdrop-possible-issues/5135) (April 24, 2024)
- **SAFE token:** [`0x5aFE385535FaE5BCD6C1529d7D3A9Ba5AE0d8F29`](https://etherscan.io/token/0x5aFE385535FaE5BCD6C1529d7D3A9Ba5AE0d8F29)
- **Original User Airdrop contract:** [`0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6`](https://etherscan.io/address/0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6)
- **SEP #5 User Airdrop contract:** [`0xC0fde70A65C7569Fe919bE57492228DEE8cDb585`](https://etherscan.io/address/0xC0fde70A65C7569Fe919bE57492228DEE8cDb585)
- **Safe Ecosystem Airdrop contract:** [`0x29067F28306419923BCfF96E37F95E0F58ABdBBe`](https://etherscan.io/address/0x29067F28306419923BCfF96E37F95E0F58ABdBBe) — name verified from the official Safe repo [`safe-global/claiming-app-data` → `vestings/constants.py` (`MAINNET_ECOSYSTEM_AIRDROP_ADDRESS`)](https://github.com/safe-global/claiming-app-data/blob/main/vestings/constants.py)

The per-contract transfer totals in Preset 1 are real Blockscout Ethereum-mainnet SAFE transfer totals to each wallet up to April 24, 2024. SEP #5 secondary allocations for the three forum Safes are embedded as the optional secondary file. Scoping is exactly the Original User Airdrop + SEP #5 contracts; the Safe Ecosystem Airdrop is out of scope.

### Middle-ratio transparency for `0x9756…eea1`

The forum post flagged ~159×, ~183×, and ~771× for the three Safes. For the middle Safe (`0x9756e664512df1e2f9fde65f448aafab8e47eea1`), the post's ~183× was computed from **68,268.74 SAFE** — the Nov 4, 2022 claim (`0x88b1980fbff6f66f485b1fb6470f76b429050297cbe950f83ef02c53de5d6406`). Mainnet shows a second **24,394.13 SAFE** claim on Apr 23, 2024 (`0x829f75499abfe38c2ba64d9ab023909dd2dc41e4f91327fc6f3e8b2bd94c341e`), the day before the post, bringing the cumulative total to **92,662.87 SAFE (248.4×)**. DropAudit keeps the verified cumulative data and surfaces this in the row's `forum ~183×` badge and expanded inspector note.

Presets 2 and 3 are deterministic **synthetic** datasets constructed at build time with **real Keccak-256 cryptographic roots and proofs** (Uniswap Merkle Distributor format and OpenZeppelin `StandardMerkleTree` `standard-v1` format respectively) — the datasets are fixtures, but nothing in the cryptography is fabricated.

---

## 5. Quickstart

**Prerequisites:** Node.js 20+ (built and tested on Node 24) and npm.

```bash
# 1. Install dependencies
npm install

# 2. Start the dev server (http://localhost:5173)
npm run dev

# 3. Run the unit test suite (79 tests, 6 files)
npm run test

# 4. Type-check both TypeScript projects
npm run typecheck

# 5. Production build
npm run build

# 6. Preview the production build
npm run preview
```

**Runtime dependencies:** `react` 19, `react-dom` 19, `viem` 2 (Keccak-256, ABI encoding, EIP-55 addresses), `lucide-react` (icons).

**Dev dependencies:** `vite` 6, `@vitejs/plugin-react`, `typescript` 5.7, `vitest` 3, `tailwindcss` 3.4, `postcss`, `autoprefixer`, `@types/react`, `@types/react-dom`, `@types/node`.

### Testing notes

- `src/lib/__tests__/decimals.test.ts` — exact parsing/formatting, multiples, percentage deltas.
- `src/lib/__tests__/address.test.ts` — EIP-55 normalization and malformed input.
- `src/lib/__tests__/parsers.test.ts` — CSV/TSV/JSON, quoted cells, CRLF, duplicates, Merkle JSON.
- `src/lib/__tests__/merkle.test.ts` — real Keccak-256 roots, proofs, tampering, double-hash encoding.
- `src/lib/__tests__/presets.test.ts` — verbatim real SAFE data, preset labels/taglines, Safe Ecosystem Airdrop naming and source link, the middle-ratio transparency note and Etherscan links, all three presets, unscoped → scoped resolution, exact grand totals, generic fallbacks.
- `src/lib/__tests__/export.test.ts` — SHA-256 vectors, Excel-safe CSV escaping, JSON/Markdown output.

I also verified the built app end to end in headless Chrome at 1280×800: preset switching, the Unscoped → Contract-Scoped reveal, row inspector, search/filter, CSV/JSON downloads, Markdown clipboard copy, custom file ingestion with auto-detected contracts, and both Uniswap and OpenZeppelin proof verification (PASS → FAIL after tampering) — with zero console errors.

---

## 6. Fireworks Nexus Configuration

I built and tested DropAudit with **Claude Code routed through Fireworks Nexus**:

```
✓ Claude Code → Fireworks · auto
```

- **Setup:** `nexus claude on` — **Model:** auto, **Providers:** default — with both **open and closed weights** models available.
- This configuration only works on this computer; cloud and remote agents are not supported.
- **Model picker:** Anthropic model slots → unchanged; the Fireworks catalog → appended in `/model`.
- **Also in my model list:** `deepseek-flash-latest`, `deepseek-v4p1-flash-1214`, `deepseek-v4p1-flash-1214-ultrafast`, `ember-1`, `glm-fast-latest`, `glm-flash-latest`, `glm-latest`, `kimi-fast-latest`, `kimi-k3p1-pro-ultrafast`, `kimi-latest`, `minimax-latest`, `minimax-m4`, `muse-spark-open`.
- **Key handling:** Nexus kept the Fireworks key in Claude Code’s `settings.json`. Because Claude Code is signed in to claude.ai, Nexus’s key lookup would otherwise take over that sign-in and turn off its claude.ai connectors; to use the Fireworks key anyway, run `NEXUS_CLAUDE_KEY_HELPER=always nexus claude on`. Restart Claude Code after changing the configuration.
- **Manage models:**
  - Browse: `nexus model list`
  - Choose: `nexus claude --model <id>`
  - The catalog includes both **open and closed weights** models.

**How I used it:** I drove the entire build/test loop through Claude Code on Fireworks Nexus (auto routing, default providers): fixing the BigInt scaling, quote-aware CSV parsing, Merkle leaf encoding and reconciliation classification; writing the Vitest suite; building the React + Tailwind audit console; and verifying the running UI in headless Chrome. With the Fireworks catalog appended to `/model`, I can switch to any open- or closed-weight model via `/model` or `nexus claude --model <id>` and evaluate it against the same deterministic 79-test suite and browser checks.

---

## 7. License

MIT © 2026 Mohammed Oluwaseyi. See [LICENSE](LICENSE).
