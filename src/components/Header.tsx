import { ShieldCheck, Upload } from "lucide-react";
import { PRESETS } from "../lib/presets";

const PRESET_LABELS: Record<string, string> = {
  "safe-2022": "2022 SAFE Airdrop (15-Safe Sample)",
  "merkle-audit": "Merkle Audit (Synthetic Fixture)",
  "clean-match": "Clean Match (Synthetic Fixture)",
};

function BrandMark() {
  return (
    <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-edge bg-panel shadow-panel">
      <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden>
        <defs>
          <linearGradient id="ad-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="11" height="24" rx="2.5" fill="none" stroke="url(#ad-grad)" strokeWidth="2" />
        <rect x="17" y="4" width="11" height="24" rx="2.5" fill="none" stroke="url(#ad-grad)" strokeWidth="2" opacity="0.55" />
        <path d="M9.5 11h2M9.5 16h2M9.5 21h2" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
        <path d="M21 11h3M21 16h3M21 21h3" stroke="#06B6D4" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      </svg>
    </div>
  );
}

export function Header({
  activePresetId,
  customActive,
  customOpen,
  onSelectPreset,
  onToggleCustom,
  onOpenVerifier,
}: {
  activePresetId: string | null;
  customActive: boolean;
  customOpen: boolean;
  onSelectPreset: (id: string) => void;
  onToggleCustom: () => void;
  onOpenVerifier: () => void;
}) {
  return (
    <header className="border-b border-edge bg-ink/80">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-5 pb-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="text-[21px] font-semibold leading-none tracking-tight text-slate-50">
                  DropAudit
                </h1>
                <span className="rounded border border-edge bg-panel px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Audit Console
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-slate-400">
                Contract-Scoped Airdrop &amp; Merkle Reconciliation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="custom-files-toggle"
              onClick={onToggleCustom}
              aria-expanded={customOpen}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                customOpen || customActive
                  ? "border-info/50 bg-info/10 text-cyan-200"
                  : "border-edge bg-panel text-slate-300 hover:border-edge-2 hover:text-slate-100"
              }`}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden />
              Custom Files
              {customActive && (
                <span className="rounded bg-info/20 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-cyan-200">
                  live
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="verifier-toggle"
              onClick={onOpenVerifier}
              className="inline-flex items-center gap-2 rounded-lg border border-edge bg-panel px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-edge-2 hover:text-slate-100"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden />
              Merkle Proof Verifier
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Presets
          </span>
          {PRESETS.map((p) => {
            const active = activePresetId === p.id && !customActive;
            return (
              <button
                key={p.id}
                type="button"
                data-testid={`preset-${p.id}`}
                onClick={() => onSelectPreset(p.id)}
                title={`${p.tagline}\n\n${p.description}`}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-cyan-400/50 bg-cyan-400/10 text-cyan-100 shadow-[0_0_0_1px_rgba(6,182,212,0.15)]"
                    : "border-edge bg-panel text-slate-400 hover:border-edge-2 hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    active ? "bg-info" : "bg-slate-600"
                  }`}
                  aria-hidden
                />
                {PRESET_LABELS[p.id] ?? p.name}
              </button>
            );
          })}
          {customActive && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-info/40 bg-info/10 px-3 py-1.5 text-xs font-medium text-cyan-200">
              <span className="h-1.5 w-1.5 rounded-full bg-info" aria-hidden />
              Custom dataset
            </span>
          )}
        </div>
        {(() => {
          const active = customActive
            ? null
            : PRESETS.find((p) => p.id === activePresetId);
          if (!active) return null;
          return (
            <p
              data-testid="active-preset-tagline"
              className="text-[11px] leading-snug text-slate-500"
            >
              <span className="font-medium text-slate-400">{active.name}</span> —{" "}
              {active.tagline}
            </p>
          );
        })()}
      </div>
    </header>
  );
}
