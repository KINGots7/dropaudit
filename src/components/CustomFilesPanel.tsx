import { useRef, useState, type DragEvent } from "react";
import { FileUp, Play, RotateCcw, Upload, X } from "lucide-react";
import type { AuditKind, DecimalMode } from "../lib/types";
import { truncateAddress } from "./ui";

export interface CustomDataset {
  publishedInput: string;
  claimsInput: string;
  secondaryInput: string;
  secondaryEnabled: boolean;
  decimalMode: DecimalMode;
  auditKind: AuditKind;
}

function FilePane({
  title,
  hint,
  value,
  onChange,
  placeholder,
  textareaTestId,
  paneTestId,
  optional = false,
}: {
  title: string;
  hint: string;
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  textareaTestId: string;
  paneTestId: string;
  optional?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const readFile = (file: File | undefined) => {
    if (!file) return;
    void file.text().then((text) => onChange(text));
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    readFile(e.dataTransfer.files?.[0]);
  };

  return (
    <div
      data-testid={paneTestId}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`flex min-w-0 flex-col rounded-lg border bg-ink/50 p-2.5 transition ${
        dragging ? "border-info/70 bg-info/[0.06]" : "border-edge"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-200">
            {title}
            {optional && (
              <span className="rounded border border-edge px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-slate-500">
                optional
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[10px] leading-snug text-slate-500">{hint}</div>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-edge bg-panel px-2 py-1 text-[10.5px] font-medium text-slate-300 transition hover:border-edge-2 hover:text-slate-100"
        >
          <Upload className="h-3 w-3" aria-hidden />
          Upload
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.json,.txt,text/csv,application/json,text/plain"
          className="hidden"
          onChange={(e) => {
            readFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <div className="relative mt-2">
        <textarea
          data-testid={textareaTestId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          rows={5}
          className="field h-[118px] resize-y !py-2 leading-relaxed"
        />
        {value && (
          <button
            type="button"
            aria-label={`Clear ${title}`}
            onClick={() => onChange("")}
            className="absolute right-1.5 top-1.5 rounded bg-ink/80 p-0.5 text-slate-500 hover:text-slate-200"
          >
            <X className="h-3 w-3" aria-hidden />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-600">
        <FileUp className="h-3 w-3" aria-hidden />
        Drop a .csv / .json file here or paste above
      </div>
    </div>
  );
}

export function CustomFilesPanel({
  custom,
  onChange,
  selectedContracts,
  detectedContracts,
  onToggleContract,
  onSelectAllContracts,
  onApply,
  onLoadPreset,
  customActive,
}: {
  custom: CustomDataset;
  onChange: (patch: Partial<CustomDataset>) => void;
  selectedContracts: string[];
  detectedContracts: { contract: string; label?: string }[];
  onToggleContract: (contract: string) => void;
  onSelectAllContracts: (selected: boolean) => void;
  onApply: () => void;
  onLoadPreset: () => void;
  customActive: boolean;
}) {
  const selectedLower = new Set(selectedContracts.map((c) => c.toLowerCase()));
  const canApply = custom.publishedInput.trim() !== "" && custom.claimsInput.trim() !== "";

  return (
    <section className="panel p-3.5" data-testid="custom-files-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-300">
            Custom Files — Paste or Upload
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Bring your own published allocation and on-chain claims / Merkle distributor files.
            Everything is parsed and verified locally in your browser.
          </p>
        </div>
        {customActive && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/40 bg-ok/10 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />
            Custom audit live
          </span>
        )}
      </div>

      <div className="grid gap-2.5 lg:grid-cols-3">
        <FilePane
          title="1 · Published Allocation"
          hint="CSV/TSV/JSON with address + tokens columns"
          value={custom.publishedInput}
          onChange={(publishedInput) => onChange({ publishedInput })}
          placeholder={"safe_address,tokens\n0xabc…,1121.6877"}
          textareaTestId="custom-published"
          paneTestId="pane-published"
        />
        <FilePane
          title="2 · On-Chain Claims / Merkle Distributor"
          hint="Claims CSV/JSON with optional contract column, or Uniswap / OZ Merkle JSON"
          value={custom.claimsInput}
          onChange={(claimsInput) => onChange({ claimsInput })}
          placeholder={"address,amount,contract,contract_label\n0xabc…,721.87,0xA0b9…,Original User Airdrop"}
          textareaTestId="custom-claims"
          paneTestId="pane-claims"
        />
        <FilePane
          title="3 · Secondary Allocation"
          hint="Optional SEP #5 / Ecosystem / Guardian allocation file"
          value={custom.secondaryInput}
          onChange={(secondaryInput) => onChange({ secondaryInput })}
          placeholder={"safe_address,tokens\n0xabc…,1014.57"}
          textareaTestId="custom-secondary"
          paneTestId="pane-secondary"
          optional
        />
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2.5">
        <label className="block">
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Decimal scaling
          </span>
          <select
            data-testid="custom-decimal-mode"
            value={custom.decimalMode}
            onChange={(e) => onChange({ decimalMode: e.target.value as DecimalMode })}
            className="field !w-auto min-w-[170px] !py-1.5"
          >
            <option value="tokens">Tokens (decimal amounts)</option>
            <option value="wei18">Wei (18-decimal integer)</option>
            <option value="wei6">Wei (6-decimal integer)</option>
            <option value="auto">Auto-detect</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Audit kind
          </span>
          <select
            data-testid="custom-audit-kind"
            value={custom.auditKind}
            onChange={(e) => onChange({ auditKind: e.target.value as AuditKind })}
            className="field !w-auto min-w-[180px] !py-1.5"
          >
            <option value="onchain_claims">On-chain claims (vesting)</option>
            <option value="merkle_snapshot">Merkle snapshot (proofs)</option>
          </select>
        </label>

        <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-lg border border-edge bg-ink/60 px-2.5 text-[11.5px] text-slate-300">
          <input
            type="checkbox"
            data-testid="custom-secondary-enabled"
            checked={custom.secondaryEnabled}
            onChange={(e) => onChange({ secondaryEnabled: e.target.checked })}
            className="h-3.5 w-3.5 accent-emerald-500"
          />
          Include secondary allocation
        </label>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            data-testid="custom-load-preset"
            onClick={onLoadPreset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-ink/60 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-edge-2 hover:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Load active preset
          </button>
          <button
            type="button"
            data-testid="custom-apply"
            disabled={!canApply}
            onClick={onApply}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ok/50 bg-ok/15 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-200 transition hover:bg-ok/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" aria-hidden />
            Apply Custom Data → Run Audit
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-edge bg-ink/40 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            Scoped distributor contracts{" "}
            <span className="font-normal normal-case tracking-normal text-slate-600">
              (auto-detected from the claims file)
            </span>
          </div>
          {detectedContracts.length > 0 && (
            <div className="flex items-center gap-2 text-[10.5px]">
              <button
                type="button"
                onClick={() => onSelectAllContracts(true)}
                className="text-cyan-300 hover:text-cyan-200"
              >
                Select all
              </button>
              <span className="text-slate-700">·</span>
              <button
                type="button"
                onClick={() => onSelectAllContracts(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                Clear
              </button>
            </div>
          )}
        </div>
        {detectedContracts.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-slate-500">
            Paste claims with a <span className="mono text-slate-400">contract</span> column to
            auto-populate scoped contract checkboxes.
          </p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {detectedContracts.map(({ contract, label }) => {
              const key = contract.toLowerCase();
              const checked = selectedLower.has(key);
              return (
                <label
                  key={key}
                  title={contract}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1 text-[11px] transition ${
                    checked
                      ? "border-ok/40 bg-ok/10 text-emerald-200"
                      : "border-edge bg-ink/60 text-slate-400 hover:border-edge-2"
                  }`}
                >
                  <input
                    type="checkbox"
                    data-testid={`scope-contract-${key}`}
                    checked={checked}
                    onChange={() => onToggleContract(contract)}
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                  <span className="font-medium">{label || "Detected contract"}</span>
                  <span className="mono text-[10.5px] opacity-70">
                    {truncateAddress(contract, 6, 4)}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
