import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { Header } from "./components/Header";
import { ControlBar } from "./components/ControlBar";
import { KpiStrip } from "./components/KpiStrip";
import { Toolbar, type FilterKey } from "./components/Toolbar";
import { DiffTable } from "./components/DiffTable";
import { CustomFilesPanel, type CustomDataset } from "./components/CustomFilesPanel";
import { MerkleVerifier, type VerifierPrefill } from "./components/MerkleVerifier";
import { PRESETS, getPreset } from "./lib/presets";
import { reconcileAudit, STATUS_LABELS } from "./lib/reconcile";
import { parseAllocations, parseClaims } from "./lib/parsers";
import { formatScaled } from "./lib/decimals";
import {
  buildCsvExport,
  buildJsonExport,
  buildMarkdownSummary,
  sha256Hex,
} from "./lib/export";
import type {
  DecimalMode,
  InputHashes,
  Mode,
  PresetLink,
  ReconciliationRow,
  WalletNote,
} from "./lib/types";

function detectContracts(
  claimsInput: string,
  decimalMode: DecimalMode,
  labels: Record<string, string> = {},
): { contract: string; label?: string }[] {
  const map = new Map<string, string | undefined>();
  try {
    for (const row of parseClaims(claimsInput, decimalMode).rows) {
      if (
        row.contract &&
        /^0x[0-9a-f]{40}$/.test(row.contract) &&
        !map.has(row.contract)
      ) {
        map.set(row.contract, row.contractLabel ?? labels[row.contract]);
      }
    }
  } catch {
    /* unparsable custom input — no contracts detected yet */
  }
  return [...map.entries()].map(([contract, label]) => ({ contract, label }));
}

function downloadFile(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const INITIAL_PRESET = PRESETS[0];

export default function App() {
  const [activePresetId, setActivePresetId] = useState<string>(INITIAL_PRESET.id);
  const [customActive, setCustomActive] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [verifierOpen, setVerifierOpen] = useState(false);
  const [verifierPrefill, setVerifierPrefill] = useState<VerifierPrefill | null>(null);

  // Preset 1 intentionally opens in Unscoped mode so the three forum Safes
  // appear as dramatic RED over-claims; one click on Contract-Scoped resolves them.
  const [mode, setMode] = useState<Mode>("unscoped");
  const [withSecondary, setWithSecondary] = useState(
    INITIAL_PRESET.secondaryLoadedByDefault ?? false,
  );
  const [selectedContracts, setSelectedContracts] = useState<string[]>(
    INITIAL_PRESET.scopedContracts ?? [],
  );

  const [custom, setCustom] = useState<CustomDataset>({
    publishedInput: "",
    claimsInput: "",
    secondaryInput: "",
    secondaryEnabled: true,
    decimalMode: "tokens",
    auditKind: "onchain_claims",
  });

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [hashes, setHashes] = useState<InputHashes | null>(null);
  const [markdownCopied, setMarkdownCopied] = useState(false);

  const activePreset = getPreset(activePresetId) ?? INITIAL_PRESET;

  const dataset = useMemo(() => {
    if (customActive) {
      return {
        publishedInput: custom.publishedInput,
        claimsInput: custom.claimsInput,
        secondaryInput:
          custom.secondaryEnabled && custom.secondaryInput.trim() !== ""
            ? custom.secondaryInput
            : undefined,
        auditKind: custom.auditKind,
        decimalMode: custom.decimalMode,
        contractLabels: {} as Record<string, string>,
        links: undefined as PresetLink[] | undefined,
        walletNotes: {} as Record<string, WalletNote>,
        name: "Custom dataset",
        description:
          "Custom files parsed and reconciled locally in your browser. Exact BigInt 18-decimal math, no data leaves this page.",
      };
    }
    return {
      publishedInput: activePreset.publishedInput,
      claimsInput: activePreset.claimsInput,
      secondaryInput:
        activePreset.secondaryInput && withSecondary
          ? activePreset.secondaryInput
          : undefined,
      auditKind: activePreset.auditKind,
      decimalMode: activePreset.decimalMode,
      contractLabels: activePreset.contractLabels ?? {},
      links: activePreset.links,
      walletNotes: activePreset.walletNotes ?? {},
      name: activePreset.name,
      description: activePreset.description,
    };
  }, [customActive, custom, activePreset, withSecondary]);

  const secondaryAvailable = customActive
    ? custom.secondaryInput.trim() !== ""
    : Boolean(activePreset.secondaryInput);
  const secondaryEnabled = customActive ? custom.secondaryEnabled : withSecondary;

  const activeDetected = useMemo(
    () => detectContracts(dataset.claimsInput, dataset.decimalMode, dataset.contractLabels),
    [dataset],
  );
  const customDetected = useMemo(
    () => detectContracts(custom.claimsInput, custom.decimalMode),
    [custom.claimsInput, custom.decimalMode],
  );

  const activeAvailable = useMemo(() => {
    const seen = new Set<string>();
    const list: { contract: string; label?: string }[] = [];
    for (const contract of selectedContracts) {
      const key = contract.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const found = activeDetected.find((d) => d.contract === key);
      list.push({
        contract,
        label: found?.label ?? dataset.contractLabels[key],
      });
    }
    for (const d of activeDetected) {
      if (seen.has(d.contract)) continue;
      seen.add(d.contract);
      list.push(d);
    }
    return list;
  }, [selectedContracts, activeDetected, dataset.contractLabels]);

  const computed = useMemo(() => {
    try {
      return {
        result: reconcileAudit({
          publishedInput: dataset.publishedInput,
          claimsInput: dataset.claimsInput,
          secondaryInput: dataset.secondaryInput,
          mode,
          scopedContracts: selectedContracts,
          auditKind: dataset.auditKind,
          decimalMode: dataset.decimalMode,
          contractLabels: dataset.contractLabels,
        }),
        error: null as string | null,
      };
    } catch (e) {
      return {
        result: null,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }, [dataset, mode, selectedContracts]);
  const result = computed.result;
  const error = computed.error;

  const publishedParsed = useMemo(() => {
    try {
      return parseAllocations(dataset.publishedInput, dataset.decimalMode);
    } catch {
      return [];
    }
  }, [dataset]);

  const claimsParsed = useMemo(() => {
    try {
      return parseClaims(dataset.claimsInput, dataset.decimalMode).rows;
    } catch {
      return [];
    }
  }, [dataset]);

  useEffect(() => {
    let cancelled = false;
    setHashes(null);
    void (async () => {
      try {
        const published = await sha256Hex(dataset.publishedInput);
        const claims = await sha256Hex(dataset.claimsInput);
        const secondary = dataset.secondaryInput
          ? await sha256Hex(dataset.secondaryInput)
          : null;
        if (!cancelled) setHashes({ published, claims, secondary });
      } catch {
        if (!cancelled) setHashes(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataset]);

  const rows = result?.rows ?? [];
  const counts: Record<FilterKey, number> = useMemo(
    () => ({
      all: rows.length,
      red: rows.filter((r) => r.severity === "red").length,
      amber: rows.filter((r) => r.severity === "amber").length,
      green: rows.filter((r) => r.severity === "green").length,
      info: rows.filter((r) => r.severity === "info" && r.status !== "unclaimed").length,
      unclaimed: rows.filter((r) => r.status === "unclaimed").length,
    }),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "red" && r.severity !== "red") return false;
      if (filter === "amber" && r.severity !== "amber") return false;
      if (filter === "green" && r.severity !== "green") return false;
      if (filter === "info" && !(r.severity === "info" && r.status !== "unclaimed"))
        return false;
      if (filter === "unclaimed" && r.status !== "unclaimed") return false;
      if (!q) return true;
      return (
        r.address.includes(q) ||
        r.checksum.toLowerCase().includes(q) ||
        STATUS_LABELS[r.status].toLowerCase().includes(q) ||
        r.contracts.some(
          (c) => c.label.toLowerCase().includes(q) || c.contract.includes(q),
        )
      );
    });
  }, [rows, search, filter]);

  const selectPreset = useCallback((id: string) => {
    const preset = getPreset(id);
    if (!preset) return;
    setActivePresetId(id);
    setCustomActive(false);
    setMode("unscoped");
    setWithSecondary(preset.secondaryLoadedByDefault ?? false);
    setSelectedContracts(preset.scopedContracts ?? []);
    setFilter("all");
    setSearch("");
  }, []);

  const toggleContract = useCallback((contract: string) => {
    setSelectedContracts((prev) => {
      const key = contract.toLowerCase();
      return prev.some((c) => c.toLowerCase() === key)
        ? prev.filter((c) => c.toLowerCase() !== key)
        : [...prev, contract];
    });
  }, []);

  const selectAllContracts = useCallback(
    (selected: boolean) => {
      if (!selected) {
        setSelectedContracts([]);
        return;
      }
      const source = customDetected.length > 0 ? customDetected : activeAvailable;
      setSelectedContracts(source.map((c) => c.contract));
    },
    [customDetected, activeAvailable],
  );

  const applyCustom = useCallback(() => {
    if (custom.publishedInput.trim() === "" || custom.claimsInput.trim() === "") return;
    const detected = detectContracts(custom.claimsInput, custom.decimalMode);
    setSelectedContracts(detected.map((d) => d.contract));
    if (detected.length === 0) setMode("unscoped");
    setCustomActive(true);
    setCustomOpen(false);
    setFilter("all");
    setSearch("");
  }, [custom]);

  const loadActivePresetIntoCustom = useCallback(() => {
    setCustom({
      publishedInput: activePreset.publishedInput,
      claimsInput: activePreset.claimsInput,
      secondaryInput: activePreset.secondaryInput ?? "",
      secondaryEnabled: Boolean(activePreset.secondaryInput),
      decimalMode: activePreset.decimalMode,
      auditKind: activePreset.auditKind,
    });
    setSelectedContracts(activePreset.scopedContracts ?? []);
  }, [activePreset]);

  const ensureHashes = useCallback(async (): Promise<InputHashes> => {
    if (hashes) return hashes;
    const next: InputHashes = {
      published: await sha256Hex(dataset.publishedInput),
      claims: await sha256Hex(dataset.claimsInput),
      secondary: dataset.secondaryInput
        ? await sha256Hex(dataset.secondaryInput)
        : null,
    };
    setHashes(next);
    return next;
  }, [hashes, dataset]);

  const fileStem = `${customActive ? "custom" : activePresetId}-${mode}`;

  const handleExportCsv = useCallback(() => {
    if (!result) return;
    downloadFile(
      `dropaudit-${fileStem}.csv`,
      buildCsvExport(result, false),
      "text/csv;charset=utf-8",
    );
  }, [result, fileStem]);

  const handleExportJson = useCallback(() => {
    if (!result) return;
    void ensureHashes().then((h) => {
      downloadFile(
        `dropaudit-${fileStem}.json`,
        buildJsonExport(result, h),
        "application/json",
      );
    });
  }, [result, fileStem, ensureHashes]);

  const handleCopyMarkdown = useCallback(() => {
    if (!result) return;
    void ensureHashes().then(async (h) => {
      const md = buildMarkdownSummary(result, h);
      try {
        await navigator.clipboard.writeText(md);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = md;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
        } catch {
          /* clipboard unavailable */
        }
        ta.remove();
      }
      setMarkdownCopied(true);
      window.setTimeout(() => setMarkdownCopied(false), 1800);
    });
  }, [result, ensureHashes]);

  const openVerifierForRow = useCallback((row: ReconciliationRow) => {
    if (!row.merkleRoot || !row.merkleFormat) return;
    setVerifierPrefill({
      format: row.merkleFormat,
      root: row.merkleRoot,
      index: String(row.merkleIndex ?? 0),
      address: row.checksum || row.address,
      amount: formatScaled(row.unscopedClaimed, 18).replace(/,/g, ""),
      proof: JSON.stringify(row.merkleProof ?? [], null, 2),
      nonce: Date.now(),
    });
    setVerifierOpen(true);
  }, []);

  const scopeNoun =
    !customActive && activePresetId === "safe-2022"
      ? "User Airdrop contracts"
      : "distributor contracts";

  const outOfScopeLabel = useMemo(() => {
    const selected = new Set(selectedContracts.map((c) => c.toLowerCase()));
    const labels = new Set<string>();
    for (const c of activeAvailable) {
      if (selected.has(c.contract.toLowerCase())) continue;
      if (c.label && !/^0x[0-9a-f]{40}$/i.test(c.label)) labels.add(c.label);
    }
    return labels.size > 0 ? [...labels].join(" + ") : null;
  }, [activeAvailable, selectedContracts]);

  const isSafePreset = !customActive && activePresetId === "safe-2022";

  return (
    <div className="min-h-screen">
      <Header
        activePresetId={activePresetId}
        customActive={customActive}
        customOpen={customOpen}
        onSelectPreset={selectPreset}
        onToggleCustom={() => setCustomOpen((v) => !v)}
        onOpenVerifier={() => setVerifierOpen(true)}
      />

      <main className="mx-auto max-w-[1400px] space-y-3 px-5 py-4">
        {customOpen && (
          <CustomFilesPanel
            custom={custom}
            onChange={(patch) => setCustom((prev) => ({ ...prev, ...patch }))}
            selectedContracts={selectedContracts}
            detectedContracts={customDetected}
            onToggleContract={toggleContract}
            onSelectAllContracts={selectAllContracts}
            onApply={applyCustom}
            onLoadPreset={loadActivePresetIntoCustom}
            customActive={customActive}
          />
        )}

        <ControlBar
          mode={mode}
          auditKind={dataset.auditKind}
          scopedAvailable={activeAvailable.map((c) => c.contract)}
          selectedContracts={selectedContracts}
          contractLabels={Object.fromEntries(
            activeAvailable
              .filter((c) => c.label)
              .map((c) => [c.contract.toLowerCase(), c.label as string]),
          )}
          secondaryAvailable={secondaryAvailable}
          secondaryEnabled={secondaryEnabled}
          secondaryLabel={
            !customActive && activePresetId === "safe-2022"
              ? "Include SEP #5 secondary"
              : "Include secondary allocation file"
          }
          falseAlarmsResolved={result?.summary.falseAlarmsResolved ?? 0}
          redCount={result?.summary.redCount ?? 0}
          links={dataset.links}
          scopeNoun={scopeNoun}
          outOfScopeLabel={outOfScopeLabel}
          walletNoun={isSafePreset ? "Safes" : "wallets"}
          onModeChange={setMode}
          onSecondaryToggle={(enabled) => {
            if (customActive) setCustom((prev) => ({ ...prev, secondaryEnabled: enabled }));
            else setWithSecondary(enabled);
          }}
        />

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <span className="font-semibold">Could not reconcile these inputs.</span>{" "}
              <span className="text-red-200/80">{error}</span>
            </div>
          </div>
        )}

        {result ? (
          <>
            <KpiStrip
              summary={result.summary}
              mode={mode}
              auditKind={dataset.auditKind}
              hashes={hashes}
              outOfScopeLabel={outOfScopeLabel}
            />
            <Toolbar
              search={search}
              onSearchChange={setSearch}
              filter={filter}
              onFilterChange={setFilter}
              counts={counts}
              showing={filteredRows.length}
              total={rows.length}
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
              onCopyMarkdown={handleCopyMarkdown}
              markdownCopied={markdownCopied}
            />
            <DiffTable
              result={result}
              mode={mode}
              auditKind={dataset.auditKind}
              rows={filteredRows}
              publishedRows={publishedParsed}
              claimRows={claimsParsed}
              walletNotes={dataset.walletNotes}
              onVerifyRow={openVerifierForRow}
            />
          </>
        ) : (
          !error && (
            <div className="panel px-4 py-10 text-center text-[12px] text-slate-500">
              Paste a published allocation and a claims file in Custom Files, then run the audit.
            </div>
          )
        )}

        <footer className="flex flex-wrap items-start justify-between gap-3 border-t border-edge/70 pt-3 text-[11px] leading-relaxed text-slate-500">
          <div className="max-w-3xl">
            <span className="font-semibold text-slate-400">{dataset.name}</span> —{" "}
            {dataset.description}
          </div>
          {dataset.links && dataset.links.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {dataset.links.map((l) => (
                <a
                  key={l.url}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-cyan-300 underline decoration-cyan-500/30 underline-offset-2 hover:text-cyan-200"
                >
                  {l.label}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              ))}
            </div>
          )}
        </footer>
      </main>

      <MerkleVerifier
        open={verifierOpen}
        prefill={verifierPrefill}
        onClose={() => setVerifierOpen(false)}
      />
    </div>
  );
}
